/**
 * The Mac app's own interface, for a folder on this Mac opened through Anur Connect
 * (Design - Web Spaces). Started as the Mac app's window starts (renderer main.tsx),
 * with the web map's bridge in place of Electron's preload: what the web answers,
 * and the Mac app's folder requests through Connect.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installBridge } from "./bridge.ts";
import { createSession } from "./session.ts";
import { startWebUsage } from "./usage.ts";
import "@fontsource-variable/source-serif-4/opsz.css";
import "@fontsource-variable/source-serif-4/opsz-italic.css";
import "../../desktop/src/renderer/src/app.css";
import { App } from "../../desktop/src/renderer/src/App.tsx";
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

// No map kept in this browser: the folder's docs are the maps here.
const session = createSession(null, () => undefined);
installBridge(session, startWebUsage());
const web = window.anur;
/**
 * Requests that belong to one doc on the Mac, which the web map's bridge answers from its
 * one browser map. Until Connect serves them per doc, they answer as the Mac app does for a
 * folder with no section IDs: no layout, no marks, no previews; chats say when they come.
 */
const CHATS_LATER = "Chats in a folder on the web come in the next step.";
const PER_DOC: Record<string, () => unknown> = {
  "map:read": () => ({ ids: [], positions: {} }),
  "map:save": () => ({ ok: false }),
  "map:mark": () => ({ ok: false }),
  "map:ink": () => ({ strokes: [] }),
  "map:ink-change": () => ({ ok: false }),
  "people:list": () => ({ people: [] }),
  "people:set": () => ({ ok: false }),
  "preview:list": () => ({ previews: [] }),
  "thread:list": () => ({ threads: [] }),
  "thread:recent": () => ({ threads: [] }),
  "thread:start": () => ({ kind: "refused", reason: CHATS_LATER }),
  "thread:send": () => ({ kind: "refused", reason: CHATS_LATER }),
};
/** What the Mac interface asked that the web doesn't answer yet, once each, for the console. */
const unserved = new Set<string>();
window.anur = {
  ...web,
  on: web.on.bind(web),
  pathOf: web.pathOf.bind(web),
  call: ((channel: string, request: unknown) => {
    if (channel === "app:info")
      return Promise.resolve({ name: "Anur", version: "web", formatVersion: 1, platform: "web" });
    const perDoc = PER_DOC[channel];
    if (perDoc) return Promise.resolve(perDoc());
    if (channel.startsWith("thread:")) return Promise.reject(new Error(CHATS_LATER));
    return web.call(channel as never, request as never).catch((e: unknown) => {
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

const root = document.getElementById("root");
if (!root) throw new Error("no #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
