import { nativeImage, session, webContents, type WebContents } from "electron";
import { WEB_PARTITION } from "./web-tabs.ts";
import { pagesOf, pickPage, readText, type KeptPage } from "./web-pages.ts";
import {
  ACTIONS,
  ELEMENTS_JS,
  KEYS,
  elementAt,
  elementLines,
  focusAt,
  focusedFieldJs,
  pointAt,
  pointOf,
  type AtPoint,
  isAction,
  quietJs,
  settledJs,
  type FocusFound,
  keyOf,
  type Key,
  type PageElement,
} from "./web-elements.ts";
import { webUrlOf } from "../../agent/tool-list.ts";
import type { ToolAnswer } from "../threads/anur-socket.ts";

/**
 * A page's WebContents, only when it is a website in this window's tabs: a
 * webview the window hosts, in the web session. Anything else is refused.
 */
export function pageContents(host: WebContents, contents: number): WebContents | null {
  const wc = webContents.fromId(contents);
  if (!wc || wc.isDestroyed() || wc.getType() !== "webview") return null;
  if (wc.hostWebContents?.id !== host.id) return null;
  if (wc.session !== session.fromPartition(WEB_PARTITION)) return null;
  return wc;
}

/** Waits up to `ms` for a page still loading, so the agent reads it whole. */
async function loaded(wc: WebContents, ms = 10_000): Promise<void> {
  if (!wc.isLoading()) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      wc.off("did-stop-loading", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    wc.on("did-stop-loading", done);
  });
}

/** Read in a world of Anur's own, so the page's scripts can't change what's read. */
const ISOLATED_WORLD = 1001;

export async function pageText(
  wc: WebContents,
): Promise<{ title: string; url: string; text: string }> {
  await loaded(wc);
  const text = (await wc.executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [
    { code: "document.body ? document.body.innerText : ''" },
  ])) as unknown;
  return { title: wc.getTitle(), url: wc.getURL(), text: typeof text === "string" ? text : "" };
}

/**
 * The page as a JPEG, as it shows when its tab is in front, though it may be
 * behind: a hidden page isn't drawn, so the window draws it for the capture
 * where it is, off screen or under the tab in front, out of the person's sight.
 */
export async function pageShot(
  wc: WebContents,
  wake: (on: boolean) => void,
): Promise<{ data: string; mimeType: string }> {
  await loaded(wc);
  wake(true);
  try {
    let image = await capture(wc);
    // The first frames after waking can still be empty.
    for (let i = 0; i < 4 && image.isEmpty(); i++) image = await capture(wc);
    if (image.isEmpty()) throw new Error("the page drew nothing");
    // At the page's own size, not the screen's: a point on it is where anur_web_act clicks.
    const view = (await wc
      .executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [{ code: "[innerWidth, innerHeight]" }])
      .catch(() => null)) as [number, number] | null;
    const size = image.getSize();
    if (view && view[0] > 0 && view[1] > 0 && (size.width !== view[0] || size.height !== view[1]))
      image = image.resize({ width: view[0], height: view[1], quality: "good" });
    return { data: image.toJPEG(80).toString("base64"), mimeType: "image/jpeg" };
  } finally {
    wake(false);
  }
}

const capture = async (wc: WebContents) => {
  await new Promise((r) => setTimeout(r, 120));
  // A page that won't draw never answers: give up on a frame after 2 seconds.
  const late = new Promise<Electron.NativeImage>((r) =>
    setTimeout(() => {
      r(nativeImage.createEmpty());
    }, 2000),
  );
  return Promise.race([wc.capturePage().catch(() => nativeImage.createEmpty()), late]);
};

/** One of a chat's own pages, found for a tool, with how to wake it for drawing. */
type ChatPage = {
  wc: WebContents;
  page: KeptPage;
  mine: KeptPage[];
  wake: (on: boolean, focus?: boolean) => void;
};

async function chatPage(
  host: WebContents,
  kept: readonly KeptPage[],
  thread: string,
  pick: unknown,
): Promise<ChatPage | { error: string }> {
  // Where each page is now, not where it was opened: the agent may have moved it on.
  const mine = pagesOf(kept, thread).map((p) => {
    const now = pageContents(host, p.contents);
    return now ? { ...p, url: now.getURL() || p.url } : p;
  });
  if (mine.length === 0)
    return {
      error:
        "You have no pages open in Anur. Open one with anur_web_open; you work only in your own chat's tab group.",
    };
  const page = pickPage(mine, typeof pick === "string" ? pick : null);
  if (!page)
    return {
      error: `None of your pages matches that. Yours: ${mine.map((p) => p.url).join(", ")}.`,
    };
  const wc = pageContents(host, page.contents);
  if (!wc) return { error: "That page isn't open in Anur any more." };
  await loaded(wc);
  /** Draw the page out of sight; `focus` true lends it the person's focus, false gives it back. */
  const wake = (on: boolean, focus?: boolean) => {
    if (!host.isDestroyed()) host.send("web:wake", { contents: page.contents, on, focus });
  };
  return { wc, page, mine, wake };
}

/** The page's elements, numbered for anur_web_act, as the agent reads them. */
async function elementsOf(wc: WebContents): Promise<string> {
  const list = (await wc.executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [
    { code: ELEMENTS_JS },
  ])) as PageElement[] | null;
  return elementLines(Array.isArray(list) ? list : []);
}

const here = (wc: WebContents, fallback: string) => `${wc.getTitle() || fallback} (${wc.getURL()})`;

/**
 * `anur_web_read` for one chat: one of the pages in its own tab group, as text,
 * its elements or a screenshot. A page outside the group, or not a website in
 * this window, is never read; the person hands one over by dragging its tab in.
 */
export async function readForChat(
  host: WebContents,
  kept: readonly KeptPage[],
  thread: string,
  args: unknown,
): Promise<ToolAnswer> {
  const a = (args ?? {}) as { page?: unknown; as?: unknown; from?: unknown };
  const found = await chatPage(host, kept, thread, a.page);
  if ("error" in found) return found;
  const { wc, page, mine, wake } = found;
  // A page just opened may still be drawing what it fetched: drawn for the wait, as for an action.
  wake(true);
  try {
    await wc
      .executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [{ code: settledJs() }])
      .catch(() => undefined);
  } finally {
    wake(false);
  }
  if (a.as === "screenshot") {
    const image = await pageShot(wc, wake);
    return {
      text: `${here(wc, page.url)}\nIts pixels are the page's: click or type at one with anur_web_act's x and y.`,
      image,
    };
  }
  if (a.as === "elements")
    return {
      text: `${here(wc, page.url)}\nAct on one with anur_web_act and its number.\n\n${await elementsOf(wc)}`,
    };
  const from = typeof a.from === "number" && a.from > 0 ? Math.floor(a.from) : 0;
  const others = mine.filter((p) => p !== page).map((p) => p.url);
  return { text: readText(await pageText(wc), from, others) };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Input as a person's, through Chromium's DevTools protocol: Electron's own input
 * events are dropped by a page that isn't in front and focused, and an agent's
 * page is behind. Attached for the action only; a page whose DevTools the person
 * has open refuses it, and is told so.
 */
async function withInput<T>(wc: WebContents, use: (send: Send) => Promise<T>): Promise<T> {
  const dbg = wc.debugger;
  const mine = !dbg.isAttached();
  if (mine) dbg.attach("1.3");
  try {
    const send: Send = (method, params) => dbg.sendCommand(method, params) as Promise<unknown>;
    // A page behind has no focus, and keys go only to a focused page: it acts as if focused.
    await send("Emulation.setFocusEmulationEnabled", { enabled: true });
    return await use(send);
  } finally {
    if (mine && dbg.isAttached()) dbg.detach();
  }
}
type Send = (method: string, params: object) => Promise<unknown>;

const click = (send: Send, x: number, y: number) =>
  ["mouseMoved", "mousePressed", "mouseReleased"].reduce<Promise<unknown>>(
    (prev, type) =>
      prev.then(() =>
        send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button: type === "mouseMoved" ? "none" : "left",
          clickCount: type === "mouseMoved" ? 0 : 1,
        }),
      ),
    Promise.resolve(),
  );

async function press(send: Send, k: Key) {
  const base = {
    key: k.key,
    code: k.code,
    windowsVirtualKeyCode: k.vk,
    nativeVirtualKeyCode: k.vk,
  };
  await send("Input.dispatchKeyEvent", {
    type: k.text ? "keyDown" : "rawKeyDown",
    ...base,
    ...(k.text ? { text: k.text, unmodifiedText: k.text } : {}),
  });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

type ActArgs = {
  page?: unknown;
  action?: unknown;
  ref?: unknown;
  x?: unknown;
  y?: unknown;
  text?: unknown;
  replace?: unknown;
  submit?: unknown;
  key?: unknown;
  direction?: unknown;
  url?: unknown;
};

const STALE =
  "That number isn't on the page any more: read its elements again with anur_web_read, as: elements.";
const OFF_PAGE =
  "That point isn't on the page: x and y are pixels on your last screenshot, from its top left.";
const NO_PASSWORDS =
  "Anur doesn't type into password fields for an agent: ask the person to sign in on the page.";

/**
 * `anur_web_act` for one chat, on one of its own pages: a click or a key goes in
 * as a person's would, so the page's own code answers it. The answer is where the
 * page is now and its elements, so the next action needs no read first.
 */
export async function actForChat(
  host: WebContents,
  kept: readonly KeptPage[],
  thread: string,
  args: unknown,
): Promise<ToolAnswer> {
  const a = (args ?? {}) as ActArgs;
  if (!isAction(a.action)) return { error: `Say which action: ${ACTIONS.join(", ")}.` };
  const found = await chatPage(host, kept, thread, a.page);
  if ("error" in found) return found;
  const { wc, page, wake } = found;
  const ref = typeof a.ref === "number" && a.ref >= 1 ? Math.floor(a.ref) : null;
  const point = pointOf(a);
  const run = <T>(code: string) =>
    wc.executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [{ code }]) as Promise<T>;
  type At = { x: number; y: number; password: boolean; file: boolean; disabled: boolean } | null;
  let did: string;
  // Keys go only to a page with focus: for one, the page takes it for the action.
  const keys = a.action === "press" || (a.action === "type" && a.submit === true);
  wake(true, keys || undefined);
  if (keys) await pause(100);
  try {
    switch (a.action) {
      case "click": {
        if (ref === null && point) {
          const there = await run<AtPoint>(pointAt(point.x, point.y));
          if (!there) return { error: OFF_PAGE };
          if (there.disabled) return { error: `The ${there.what} there is disabled.` };
          if (there.file)
            return { error: "Anur doesn't pick files for an agent: ask the person to choose it." };
          await withInput(wc, (send) => click(send, point.x, point.y));
          did = `Clicked at ${String(point.x)}, ${String(point.y)} (${there.what})`;
          break;
        }
        if (ref === null)
          return {
            error: "Say what to click: an element's number, or x and y on your last screenshot.",
          };
        const at = await run<At>(elementAt(ref));
        if (!at) return { error: STALE };
        if (at.disabled) return { error: `[${String(ref)}] is disabled.` };
        if (at.file)
          return { error: "Anur doesn't pick files for an agent: ask the person to choose it." };
        await pause(150);
        await withInput(wc, (send) => click(send, Math.round(at.x), Math.round(at.y)));
        did = `Clicked [${String(ref)}]`;
        break;
      }
      case "type": {
        if (typeof a.text !== "string") return { error: "Give the text to type." };
        if (ref === null && point) {
          const there = await run<AtPoint>(pointAt(point.x, point.y));
          if (!there) return { error: OFF_PAGE };
          if (there.password) return { error: NO_PASSWORDS };
          // Clicked as a person would, the field there takes the focus; then the text goes in.
          await withInput(wc, (send) => click(send, point.x, point.y));
          const field = await run<FocusFound>(focusedFieldJs(a.replace !== false));
          if (field === "password") return { error: NO_PASSWORDS };
          if (field !== "field")
            return {
              error: `Clicked at ${String(point.x)}, ${String(point.y)} (${there.what}), but nothing there takes text, so nothing was typed.`,
            };
          await wc.insertText(a.text);
          if (a.submit === true) await withInput(wc, (send) => press(send, KEYS.enter as Key));
          did = `Typed at ${String(point.x)}, ${String(point.y)}${a.submit === true ? " and pressed Enter" : ""}`;
          break;
        }
        if (ref === null)
          return {
            error: "Say where to type: a field's number, or x and y on your last screenshot.",
          };
        const at = await run<At>(elementAt(ref));
        if (!at) return { error: STALE };
        if (at.password) return { error: NO_PASSWORDS };
        const found = await run<FocusFound>(focusAt(ref, a.replace !== false));
        if (found === "gone") return { error: STALE };
        if (found === "password") return { error: NO_PASSWORDS };
        if (found === "not-field")
          return {
            error: `[${String(ref)}] doesn't take text, and nothing was typed. Type into a textbox; if the field isn't listed, click where it shows and read the elements again.`,
          };
        await wc.insertText(a.text);
        if (a.submit === true) await withInput(wc, (send) => press(send, KEYS.enter as Key));
        did = `Typed into [${String(ref)}]${a.submit === true ? " and pressed Enter" : ""}`;
        break;
      }
      case "press": {
        const key = keyOf(a.key);
        if (!key)
          return {
            error: `Say a key: ${Object.values(KEYS)
              .map((k) => k.code)
              .join(", ")}.`,
          };
        if (ref !== null && (await run<FocusFound>(focusAt(ref, false, false))) === "gone")
          return { error: STALE };
        await withInput(wc, (send) => press(send, key));
        did = `Pressed ${key.code}`;
        break;
      }
      case "scroll": {
        if (ref !== null) {
          if (!(await run<At>(elementAt(ref)))) return { error: STALE };
          did = `Scrolled to [${String(ref)}]`;
        } else {
          const up = a.direction === "up";
          await run(`scrollBy(0, ${up ? "-" : ""}Math.round(innerHeight * 0.8))`);
          did = `Scrolled ${up ? "up" : "down"}`;
        }
        break;
      }
      case "navigate": {
        const url = webUrlOf(a.url);
        if (!url) return { error: "Give the page's full http or https address." };
        // A load that's cut short (a redirect, another load) still lands somewhere.
        await wc.loadURL(url).catch(() => undefined);
        did = `Went to ${url}`;
        break;
      }
      case "back":
      case "forward": {
        const nav = wc.navigationHistory;
        const can = a.action === "back" ? nav.canGoBack() : nav.canGoForward();
        if (!can) return { error: `There's no page to go ${a.action} to.` };
        if (a.action === "back") nav.goBack();
        else nav.goForward();
        did = `Went ${a.action}`;
        break;
      }
      case "reload":
        wc.reload();
        did = "Reloaded";
        break;
    }
    // Its keys sent, the page gives the person's focus back and stays drawn.
    if (keys) wake(true, false);
    // Let what the action set off land, a load or the page's own update, while the page is
    // still drawn: an app like GitHub's draws its update on a frame, and a page behind gets none.
    await pause(300);
    await loaded(wc);
    await run(quietJs(800, 4000)).catch(() => undefined);
    return { text: `${did}. Now: ${here(wc, page.url)}\n\n${await elementsOf(wc)}` };
  } finally {
    wake(false);
  }
}
