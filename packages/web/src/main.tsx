/**
 * The Mac app's own interface (Design - Web Spaces), started as the Mac app's window starts
 * (renderer main.tsx), with the web's bridge in place of Electron's preload. Folders on this
 * Mac open through Anur Connect; without it, the first screen offers a space kept in this
 * browser, so the map works before any agent does (Harshit, 2026-12-16).
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installBridge, WEB_OWN } from "./bridge.ts";
import { webConnect } from "./agent-prompt.tsx";
import { BROWSER_SPACE, BROWSER_SPACE_NAME, browserSpace, indexedKeep } from "./browser-space.ts";
import { openSaved, type Saved } from "./saved.ts";
import mark from "../../../brand/favicon.svg";
import { createSession } from "./session.ts";
import { webSettingsOf } from "./web-settings.tsx";
import { setWebHost } from "../../desktop/src/renderer/src/web-host.ts";
import { startWebUsage } from "./usage.ts";
import "@fontsource-variable/source-serif-4/opsz.css";
import "@fontsource-variable/source-serif-4/opsz-italic.css";
import "../../desktop/src/renderer/src/app.css";
// The web's own parts it borrows (menus, notices, agents): their styles are all `web-` classes.
import "./web.css";
import { App } from "../../desktop/src/renderer/src/App.tsx";
import { SPACE_CALLS as SPACE_CALL_LIST } from "../../desktop/src/shared/space-calls.ts";
import { planKey } from "./plan-store.ts";
import {
  applyTheme,
  followTheme,
  loadTheme,
} from "../../desktop/src/renderer/src/regions/theme-pref.ts";
import {
  applyPageFont,
  followPageFont,
  loadPageFont,
} from "../../desktop/src/renderer/src/regions/font-pref.ts";

// No one map kept by the session: a folder's docs, or the browser space's, are the maps here.
const session = createSession(null, () => undefined);
const { emit } = installBridge(session, startWebUsage());
// Where the interface differs on the web (web-host.ts): Settings shows only what means
// something here, read afresh each time it draws, and every chat is private.
setWebHost({
  get settings() {
    return webSettingsOf(session, session.get().link);
  },
  connect: webConnect(session),
});
/**
 * The space kept in this browser: its docs and maps, and the old web map's, brought in once.
 * A browser that won't keep it (private browsing) still opens, with an empty space for the tab.
 */
const space = await browserSpace(indexedKeep()).catch(() =>
  browserSpace({
    load: () => Promise.resolve({ docs: {}, maps: {}, folders: [] }),
    put: () => undefined,
    drop: () => undefined,
    setFolders: () => undefined,
  }),
);
space.seed(
  await openSaved()
    .then(({ saved }) => {
      // The old web map, kept as it last was (saved.ts); only its text, boxes and places come.
      const old = saved as Partial<Saved> | null;
      return old?.text
        ? { text: old.text, boxes: old.boxes ?? [], positions: old.positions ?? {} }
        : null;
    })
    .catch(() => null),
);
// Once per browser, as a new space on the Mac: a person who deletes it doesn't get it back.
try {
  if (!localStorage.getItem("anur.browserWelcome")) {
    space.welcome();
    localStorage.setItem("anur.browserWelcome", "done");
  }
} catch {
  // Storage blocked: no welcome, rather than one every visit.
}
const connected = () => session.get().link.kind === "on";
/** Every request that belongs to the space in front, and Connect's panels for a folder. */
const SPACE_CALLS: ReadonlySet<string> = new Set([
  ...SPACE_CALL_LIST,
  "map:read",
  "map:mark",
  "map:save",
]);
/** A link still being made: wait for it, at most ten seconds, before choosing a space. */
const settled = () =>
  new Promise<void>((resolve) => {
    if (session.get().link.kind !== "connecting") {
      resolve();
      return;
    }
    const off = session.subscribe(() => {
      if (session.get().link.kind === "connecting") return;
      off();
      resolve();
    });
    setTimeout(resolve, 10_000);
  });
/**
 * The space in front: the browser's, a folder on the Mac through Connect, or none yet,
 * when the first screen offers both (Mock - Web Without Connect First Screen, A).
 */
let front: "browser" | "mac" | "none" | null = null;
const NEEDS_CONNECT = "Download Anur Connect to open folders on your Mac.";
const CHATS_NEED_CONNECT = "Your agent runs on your Mac, through Anur Connect.";
/**
 * What a folder on the Mac answers that the browser space doesn't keep: as the Mac app
 * answers with nothing kept. A chat says it needs Connect.
 */
const BROWSER_NONE: Record<string, () => unknown> = {
  "thread:list": () => ({ threads: [] }),
  "thread:recent": () => ({ threads: [] }),
  "thread:lands": () => ({ lands: [] }),
  "agent:tools": () => ({ tools: [] }),
  "runs:free": () => ({ free: 1 }),
  "thread:start": () => ({ kind: "refused", reason: CHATS_NEED_CONNECT }),
  "thread:send": () => ({ kind: "refused", reason: CHATS_NEED_CONNECT }),
  "preview:list": () => ({ previews: [] }),
  "findings:list": () => ({ findings: [] }),
  "decisions:all": () => ({ decisions: [] }),
  "tasks:mine": () => ({ tasks: [], closed: [] }),
  "plugin:statuses": () => ({ items: [] }),
  "plugin:panels": () => ({ items: [] }),
  "plugins:list": () => ({ folder: null, plugins: [] }),
  "tracker:view": () => ({ trackers: [], links: [] }),
  "map:ink": () => ({ strokes: [] }),
  "map:ink-change": () => ({ ok: false }),
  "table:widths": () => ({ tables: {} }),
  "table:set-widths": () => ({ ok: false }),
  "journal:list": () => ({ entries: [] }),
  "recovery:read": () => ({ entry: null }),
  "recovery:write": () => ({ ok: false }),
  "recovery:clear": () => ({ ok: true }),
  "templates:read": () => ({ docs: [] }),
  "folder:search": () => ({ matches: [], truncated: false, skipped: 0 }),
  "links:plan": () => ({ docs: 0, links: 0 }),
  "links:update": () => ({ docs: 0, links: 0, skipped: 0 }),
  "history:restored": () => ({}),
  "anur:publicRepo": () => ({ folder: null, repo: null }),
  "storage:read": () => ({
    kinds: [],
    cleanable: { count: 0, bytes: 0 },
    blockedBy: [],
    attachments: [],
  }),
};
const browserEntry = () => ({
  path: BROWSER_SPACE,
  name: BROWSER_SPACE_NAME,
  github: false,
  open: front === "browser",
  stays: true,
});
/**
 * The space this browser last had open, reopened on load as the Mac app reopens its last
 * (Harshit, 2026-12-16): Connect keeps a folder only for the page that opened it.
 */
const LAST_SPACE = "anur.web.lastSpace";
const lastSpace = {
  get: () => window.localStorage.getItem(LAST_SPACE),
  set: (path: string) => {
    window.localStorage.setItem(LAST_SPACE, path);
  },
};
let deciding: Promise<void> | null = null;
/** What the page says it's opening until the space in front is known: the last one's name, or "" for none. */
const openingName = () => {
  const last = lastSpace.get();
  return last === BROWSER_SPACE ? BROWSER_SPACE_NAME : (last?.split("/").pop() ?? "");
};
/** Which space is in front on load: the last one, if it still opens, or none. */
const decide = () =>
  (deciding ??= (async () => {
    await settled();
    if (front !== null) return;
    const last = lastSpace.get();
    if (last === BROWSER_SPACE) {
      front = "browser";
      return;
    }
    if (!connected()) {
      front = "none";
      return;
    }
    front = "mac";
    if (last) await web.call("spaces:open", { path: last }).catch(() => undefined);
  })().finally(() => {
    // The loading map goes once the space in front, or the first screen, is known.
    emit("folder:opening", { name: null });
  }));
/**
 * Connect knows each connection as a new page with nothing open, so when the link comes
 * back (the Mac slept, Connect restarted or updated) the space in front opens again;
 * without it the map stays drawn while every request about its folder gets nothing.
 */
let wasOn = connected();
session.subscribe(() => {
  const on = connected();
  const back = on && !wasOn;
  wasOn = on;
  const last = lastSpace.get();
  if (back && front === "mac" && last && last !== BROWSER_SPACE)
    void web.call("spaces:open", { path: last }).catch(() => undefined);
});
/** A request, by the space in front: the browser's, or the folder's through Connect. */
async function bySpace(channel: string, request: never, ask: () => Promise<unknown>) {
  if (front === null) await decide();
  if (channel === "spaces:list") {
    const mac = connected()
      ? ((await ask().catch(() => ({ spaces: [] }))) as { spaces: unknown[] }).spaces
      : [];
    return { spaces: [...mac, browserEntry()] };
  }
  if (channel === "spaces:peek")
    return (request as { path: string }).path === BROWSER_SPACE
      ? { docs: space.peek() }
      : connected()
        ? ask()
        : { docs: null };
  if (channel === "spaces:open" && (request as { path: string }).path === BROWSER_SPACE) {
    front = "browser";
    lastSpace.set(BROWSER_SPACE);
    emit("folder:changed", space.state());
    return { error: null };
  }
  if (channel === "spaces:open" || channel === "folder:choose" || channel === "folder:new") {
    if (!connected())
      return channel === "spaces:open"
        ? { error: NEEDS_CONNECT }
        : { kind: "refused", reason: NEEDS_CONNECT };
    const r = (await ask()) as {
      error?: string | null;
      kind?: string;
      folder?: { path: string };
    };
    if (r.error === null || r.kind === "opened") {
      front = "mac";
      const at = r.folder?.path ?? (request as { path?: string }).path;
      if (at) lastSpace.set(at);
    }
    return r;
  }
  if (front === "mac") return ask();
  if (channel === "folder:current" && front === "none") return null;
  const own = space.handlers[channel];
  if (own) return own(request);
  const none = BROWSER_NONE[channel];
  if (none) return none();
  return ask();
}
const web = window.anur;
/**
 * Requests that belong to one doc on the Mac, which the web map's bridge answers from its
 * one browser map. Until Connect serves them per doc, they answer as the Mac app does with
 * nothing kept: no people.
 */
const PER_DOC: Record<string, () => unknown> = {
  "people:list": () => ({ people: [] }),
  "people:set": () => ({ ok: false }),
};
/** What the Mac interface asked that the web doesn't answer yet, once each, for the console. */
const unserved = new Set<string>();
window.anur = {
  ...web,
  on: web.on.bind(web),
  pathOf: web.pathOf.bind(web),
  call: ((channel: string, request: unknown) => {
    if (channel === "folder:opening")
      return Promise.resolve({ name: front === null ? openingName() : null });
    if (channel === "app:info")
      return Promise.resolve({ name: "Anur", version: "web", formatVersion: 1, platform: "web" });
    // The doc's map IDs, layout and marks, from the folder through Connect, as on the Mac.
    if (WEB_OWN.has(channel))
      return bySpace(channel, request as never, () =>
        session.call(channel as never, request as Record<string, unknown>),
      );
    const perDoc = PER_DOC[channel];
    if (perDoc) return Promise.resolve(perDoc());
    // A doc's plan is kept by its space and its path there, as the Mac keeps it by folder.
    if (channel === "plan:load" || channel === "plan:save")
      return window.anur.call("folder:current", {}).then((folder) => {
        const r = request as { path: string };
        return web.call(channel, { ...r, path: planKey(folder?.path ?? "", r.path) });
      });
    const ask = () => web.call(channel as never, request as never);
    if (SPACE_CALLS.has(channel)) return bySpace(channel, request as never, ask);
    return ask().catch((e: unknown) => {
      if (String(e).includes("has no ") && !unserved.has(channel)) {
        unserved.add(channel);
        console.info(`[web] not on the web yet: ${channel}`);
      }
      throw e;
    });
  }) as typeof web.call,
};
Object.assign(window, { anurUnserved: () => [...unserved] });
applyTheme(loadTheme(window.localStorage));
followTheme();
applyPageFont(loadPageFont(window.localStorage));
followPageFont();

// Anur's mark on the browser's tab, as the build and the dev server both serve it.
const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
if (icon) {
  icon.type = "image/svg+xml";
  icon.href = mark;
}

const root = document.getElementById("root");
if (!root) throw new Error("no #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
