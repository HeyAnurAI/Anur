import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/source-serif-4/opsz.css";
import { App } from "./App.tsx";
import { installBridge } from "./bridge.ts";
import { openSaved, type Saved } from "./saved.ts";
import { isOneChat, withThreads } from "./upgrade.ts";
import { createSession, type Session } from "./session.ts";
import "./shared-ui.ts";
import { startWebUsage } from "./usage.ts";
import { keepRecentLog } from "./recent-log.ts";

keepRecentLog();
import { sectionCount } from "@anur/services/usage-events";

const usage = startWebUsage();
usage.track("app.opened", { first: usage.first });
import "./web.css";

const host = document.getElementById("root");
if (!host) throw new Error("no #root element");
const root = createRoot(host);

function say(text: string, button: string) {
  root.render(
    <div className="web-elsewhere">
      <p>{text}</p>
      <button
        type="button"
        className="settings-button primary"
        onClick={() => {
          location.reload();
        }}
      >
        {button}
      </button>
    </div>,
  );
}

async function openMap(): Promise<Session> {
  const { saved, write, setAside } = await openSaved();
  let map = saved as Saved | null;
  if (isOneChat(saved)) {
    setAside(saved);
    map = withThreads(saved, new Date().toISOString());
  }
  const session = createSession(map, write);
  installBridge(session, usage);
  usage.track("doc.opened", {
    source: map ? "saved" : "new",
    sections: sectionCount(map?.text ?? ""),
  });
  void navigator.storage.persist().catch(() => false);
  addEventListener("pagehide", () => {
    session.saveNow();
    void usage.flush({ keepalive: true });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    session.saveNow();
    void usage.flush({ keepalive: true });
  });
  root.render(
    <StrictMode>
      <App session={session} />
    </StrictMode>,
  );
  return session;
}

let session: Session | null = null;
// One tab writes the map: the newest, since the helper's link opens a new one.
navigator.locks
  .request("anur-map", { steal: true }, async () => {
    try {
      session = await openMap();
    } catch (e) {
      say(`The map couldn't open: ${e instanceof Error ? e.message : String(e)}`, "Try again");
    }
    await new Promise(() => undefined);
  })
  .catch(() => {
    session?.release();
    say("The map is open in another tab.", "Use it here");
  });
