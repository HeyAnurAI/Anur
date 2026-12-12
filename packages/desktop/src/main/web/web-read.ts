import { nativeImage, session, webContents, type WebContents } from "electron";
import { WEB_PARTITION } from "./web-tabs.ts";
import { pagesOf, pickPage, readText, type KeptPage } from "./web-pages.ts";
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

/**
 * `anur_web_read` for one chat: one of the pages in its own tab group, as text
 * or a screenshot. A page outside the group, or not a website in this window, is
 * never read; the person hands one over by dragging its tab into the group.
 */
export async function readForChat(
  host: WebContents,
  kept: readonly KeptPage[],
  thread: string,
  args: unknown,
): Promise<ToolAnswer> {
  const a = (args ?? {}) as { page?: unknown; as?: unknown; from?: unknown };
  const mine = pagesOf(kept, thread);
  if (mine.length === 0)
    return {
      error:
        "You have no pages open in Anur. Open one with anur_web_open; you read only your own chat's tab group.",
    };
  const page = pickPage(mine, typeof a.page === "string" ? a.page : null);
  if (!page)
    return {
      error: `None of your pages matches that. Yours: ${mine.map((p) => p.url).join(", ")}.`,
    };
  const wc = pageContents(host, page.contents);
  if (!wc) return { error: "That page isn't open in Anur any more." };
  if (a.as === "screenshot") {
    const image = await pageShot(wc, (on) => {
      if (!host.isDestroyed()) host.send("web:wake", { contents: page.contents, on });
    });
    return { text: `${wc.getTitle() || page.url} (${wc.getURL()})`, image };
  }
  const from = typeof a.from === "number" && a.from > 0 ? Math.floor(a.from) : 0;
  const others = mine.filter((p) => p !== page).map((p) => p.url);
  return { text: readText(await pageText(wc), from, others) };
}
