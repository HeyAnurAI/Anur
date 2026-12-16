/**
 * The Mac app's own interface, for a folder on this Mac opened through Anur Connect
 * (Design - Web Spaces). Started as the Mac app's window starts (renderer main.tsx),
 * with the web map's bridge in place of Electron's preload: what the web answers,
 * and the Mac app's folder requests through Connect.
 */
import { StrictMode, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { installBridge, WEB_OWN } from "./bridge.ts";
import { ConnectScreen, useConnect } from "./Connect.tsx";
import { useConnectRelease } from "./connect-release.ts";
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
// Where the interface differs on the web (web-host.ts): Settings shows only what means
// something here, read afresh each time it draws, and every chat is private.
setWebHost({
  get settings() {
    return webSettingsOf(session, session.get().link);
  },
});
const web = window.anur;
/**
 * Requests that belong to one doc on the Mac, which the web map's bridge answers from its
 * one browser map. Until Connect serves them per doc, they answer as the Mac app does with
 * nothing kept: no people, no previews; chats say when they come.
 */
const CHATS_LATER = "Chats in a folder on the web come in the next step.";
const PER_DOC: Record<string, () => unknown> = {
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
    // The doc's map IDs, layout and marks, from the folder through Connect, as on the Mac.
    if (WEB_OWN.has(channel))
      return session.call(channel as never, request as Record<string, unknown>);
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

// Anur's mark on the browser's tab, as the build and the dev server both serve it.
const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
if (icon) {
  icon.type = "image/svg+xml";
  icon.href = mark;
}

const root = document.getElementById("root");
if (!root) throw new Error("no #root element");
/**
 * The web's own Connect screen (pairing, download, update) until Anur Connect has
 * answered once; then the Mac app's interface, kept through a short drop, such as
 * Connect restarting into its update, so open docs and typing stay.
 */
function SpaceGate() {
  const shown = useSyncExternalStore(session.subscribe, session.get);
  const link = useConnectRelease(shown.link);
  const step = useConnect(link, {
    signIn: () => {
      session.signIn();
    },
    update: () => {
      session.updateConnect();
    },
  });
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (link.kind === "on") setConnected(true);
  }, [link.kind]);
  if (!connected && step)
    return (
      <div className="web-shell">
        <ConnectScreen
          step={step}
          // Mapping without Connect is the web map's: back to it.
          byHand={() => {
            location.href = "./?map";
          }}
        />
      </div>
    );
  return <App />;
}

createRoot(root).render(
  <StrictMode>
    <SpaceGate />
  </StrictMode>,
);
