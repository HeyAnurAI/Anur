import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/source-serif-4/opsz.css";
import { App } from "./App.tsx";
import mark from "../../../brand/favicon.svg";
import { installBridge } from "./bridge.ts";
import { openSaved, type Saved } from "./saved.ts";
import { createHistory } from "./history-store.ts";
import { readHistory } from "./map-history.ts";
import { isOneChat, isOwnChat, sharedChat, withThreads } from "./upgrade.ts";
import { createSession, type Session } from "./session.ts";
import { docSync } from "./doc-sync.ts";
import "./shared-ui.ts";
import { startWebUsage } from "./usage.ts";
import { reportErrors } from "../../desktop/src/renderer/src/error-reports.ts";
import { keepRecentLog } from "./recent-log.ts";
import { checkGate, inviteIn, keptInBrowser } from "./gate.ts";
import { Waitlist } from "./Waitlist.tsx";
import { SIGN_IN_CONFIG, signInAddress, signedIn, storeIn } from "./sign-in.ts";
import { SignIn } from "./SignIn.tsx";
import { createWaitlistService, WAITLIST_CONFIG } from "@anur/services";

keepRecentLog();
import { sectionCount } from "@anur/services/usage-events";

const usage = startWebUsage();
reportErrors("web");
import "./web.css";

// Anur's mark on the browser's tab, as the build and the dev server both serve it.
const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
if (icon) {
  icon.type = "image/svg+xml";
  icon.href = mark;
}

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
  const {
    saved,
    write,
    setAside,
    history: kept,
    writeHistory,
    writeNow,
    readDoc,
    writeDoc,
  } = await openSaved();
  let map = saved as Saved | null;
  if (isOneChat(saved)) {
    setAside(saved);
    map = withThreads(saved, new Date().toISOString());
  } else if (isOwnChat(saved)) map = sharedChat(saved);
  /** The map as last saved, which history keeps when it's replaced. */
  let current = map;
  const session = createSession(map, (m, failed) => {
    current = m;
    write(m, failed);
  });
  const history = createHistory(readHistory(kept), {
    current: () => {
      session.saveNow();
      return current;
    },
    writeHistory,
    writeNow,
    readDoc,
    writeDoc,
    release: () => {
      session.release();
    },
  });
  installBridge(session, usage);
  if (session.doc()) followDoc(session);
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
      <App session={session} history={history} />
    </StrictMode>,
  );
  return session;
}

/**
 * A doc in a folder on the Mac, open as the map: read from its file once Anur Connect
 * answers folders, and saved back there (doc-sync.ts). Again after each reconnect.
 */
function followDoc(s: Session) {
  const sync = docSync({
    call: (channel, request) => s.call(channel as never, request),
    onEvent: (listen) => s.onSpaceEvent(listen),
    text: () => s.get().text,
    replace: (text) => {
      s.replaceText(text);
    },
    doc: () => s.doc(),
    setDoc: (d) => {
      s.setDoc(d);
    },
    onText: (listen) => s.subscribe(listen),
    tell: (text) => {
      window.dispatchEvent(new CustomEvent("anur:notice", { detail: text }));
    },
  });
  let on = false;
  s.subscribe(() => {
    const { link } = s.get();
    const now = link.kind === "on" && link.calls.includes("doc:open");
    if (now === on) return;
    on = now;
    if (now) void sync.connected();
    else sync.disconnected();
  });
}

let session: Session | null = null;
function start() {
  usage.track("app.opened", { first: usage.first });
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
}

// The map opens for someone signed in with Google. VITE_SIGN_IN=off skips it, for trying the
// page locally. The waitlist is off for now: VITE_WAITLIST=on puts it after sign-in, and then
// only someone holding an approved link gets the map. VITE_WAITLIST_API points a build at
// another copy of the waitlist API.
const enter = () => {
  if (import.meta.env.VITE_WAITLIST === "on") gated();
  else start();
};
if (import.meta.env.VITE_SIGN_IN === "off") enter();
else void signInFirst(enter);

async function signInFirst(then: () => void) {
  const pending = storeIn(() => sessionStorage);
  const now = await signedIn({
    config: SIGN_IN_CONFIG,
    url: new URL(location.href),
    store: storeIn(() => localStorage),
    pending,
    now: Date.now(),
    fetch: (...a) => fetch(...a),
    clearAddress: () => {
      history.replaceState(null, "", location.pathname);
    },
  });
  if (now.kind === "in") {
    then();
    return;
  }
  if (now.kind === "unreachable") {
    say("Signing in couldn't finish. Check your connection.", "Try again");
    return;
  }
  root.render(
    <StrictMode>
      <SignIn
        failed={now.failed}
        begin={async () => {
          location.assign(await signInAddress(SIGN_IN_CONFIG, location.origin, pending));
        }}
      />
    </StrictMode>,
  );
}

function gated() {
  const waitlistApi = import.meta.env.VITE_WAITLIST_API as string | undefined;
  const waitlist = createWaitlistService(waitlistApi ? { apiUrl: waitlistApi } : WAITLIST_CONFIG);
  void checkGate({
    hostname: location.hostname,
    hash: location.hash,
    store: keptInBrowser,
    waitlist,
    clearAddress: () => {
      history.replaceState(null, "", location.pathname);
    },
  }).then((gate) => {
    if (gate.kind === "open") {
      start();
      return;
    }
    // A link pasted into this tab changes only the address: load again so it is read.
    addEventListener("hashchange", () => {
      if (inviteIn(location.hash)) location.reload();
    });
    if (gate.kind === "unreachable") say("Your link couldn't be checked.", "Try again");
    else
      root.render(
        <StrictMode>
          <Waitlist waitlist={waitlist} ended={gate.ended} />
        </StrictMode>,
      );
  });
}
