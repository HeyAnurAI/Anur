/**
 * On the web, the map works before any agent does (Harshit, 2026-12-16): until an agent
 * is ready through Anur Connect, the status bar and the right panel say how to get one,
 * where the Mac app says its agent isn't connected. What to say is the Connect screen's
 * own step for each state (Connect.tsx's stepFor).
 */
import { useSyncExternalStore, type ReactNode } from "react";
import type { WebConnect } from "../../desktop/src/renderer/src/web-host.ts";
import { track } from "../../desktop/src/renderer/src/usage.ts";
import { BROWSER_SPACE } from "./browser-space.ts";
import { DOWNLOAD_URL, OPEN_URL, stepFor } from "./Connect.tsx";
import type { Link } from "./connection.ts";
import type { Session } from "./session.ts";

export function webConnect(session: Session): WebConnect {
  let downloaded = false;
  let version = 0;
  const changed = new Set<() => void>();
  const bump = () => {
    version++;
    for (const f of changed) f();
  };
  const acts = {
    download: () => {
      downloaded = true;
      track("helper.download_clicked", {});
      bump();
    },
    signIn: () => {
      session.signIn();
    },
    update: () => {
      track("helper.update_clicked", {});
      session.updateConnect();
    },
    macApp: () => {
      track("web.mac_app_clicked", { where: "step" });
    },
  };
  const subscribe = (f: () => void) => {
    changed.add(f);
    const off = session.subscribe(f);
    return () => {
      changed.delete(f);
      off();
    };
  };
  const step = () => stepFor(session.get().link, downloaded, acts);
  /** Redraws with the link and with Download clicked. */
  const useStep = () => {
    useSyncExternalStore(
      subscribe,
      () => `${String(version)}:${JSON.stringify(session.get().link)}`,
    );
    return step();
  };

  function Panel() {
    const s = useStep();
    if (!s) return null;
    return (
      <>
        <p>{s.why}</p>
        {s.steps ? (
          <ol className="web-steps">
            {s.steps.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
        ) : null}
        {s.act ? (
          s.act.href ? (
            <a className="think-button primary" href={s.act.href} onClick={s.act.run}>
              {s.act.label}
            </a>
          ) : (
            <button type="button" className="think-button primary" onClick={s.act.run}>
              {s.act.label}
            </button>
          )
        ) : null}
        {s.under ? <p className="web-under">{s.under}</p> : null}
      </>
    );
  }

  function Status() {
    useStep();
    return <>{statusLine(session.get().link, downloaded, acts)}</>;
  }

  /**
   * Open a space's choice on the web (Mock - Web Without Connect First Screen, A): map here,
   * kept in this browser, or the agent through Connect. The second choice is Connect's own
   * step for its state (Download, Open, Update), drawn as the first is; what it says, quietly under.
   */
  function Start() {
    const s = useStep();
    const link = session.get().link;
    const fresh = link.kind === "none" && !downloaded;
    const act = fresh
      ? { label: "Download Anur Connect", href: DOWNLOAD_URL, run: acts.download }
      : s?.act;
    const lines = (label: string) => (
      <span className="web-start-lines">
        {label}
        <small>Your agent plans with you, in folders on your Mac.</small>
      </span>
    );
    return (
      <>
        <div className="page-empty-buttons web-start">
          <button
            // Connect's step is the dark one when there is one: the agent is what Anur is for (Harshit, 2026-12-16).
            className={act ? "secondary-button" : "primary-button"}
            type="button"
            onClick={() => {
              void window.anur.call("spaces:open", { path: BROWSER_SPACE });
            }}
          >
            <span className="web-start-lines">
              Map it here
              <small>Kept in this browser. No install.</small>
            </span>
          </button>
          {act?.href ? (
            <a className="primary-button" href={act.href} onClick={act.run}>
              {lines(act.label)}
            </a>
          ) : act ? (
            <button className="primary-button" type="button" onClick={act.run}>
              {lines(act.label)}
            </button>
          ) : null}
        </div>
        {s && !fresh ? (
          <div className="web-start-note">
            {/* Away, the button says it all; otherwise what's happening, as Connect's screen says it. */}
            {link.kind === "away" ? null : <p>{s.why}</p>}
            {s.steps ? (
              <ol>
                {s.steps.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
            ) : null}
            {s.under ? <p>{s.under}</p> : null}
          </div>
        ) : fresh ? (
          <p className="web-start-note">
            Already have it?{" "}
            <a className="web-quiet-link" href={OPEN_URL}>
              Open Anur Connect
            </a>
          </p>
        ) : null}
      </>
    );
  }

  return { subscribe, needed: () => step() !== null, Panel, Status, Start };
}

/** The status bar's one line for each state, its way forward as a link or a button. */
export function statusLine(
  link: Link,
  downloaded: boolean,
  on: { download: () => void; signIn: () => void; update: () => void },
): ReactNode {
  const button = (label: string, run: () => void) => (
    <button type="button" className="status-connect" onClick={run}>
      {label}
    </button>
  );
  const anchor = (label: string, href: string, run?: () => void) => (
    <a className="status-connect" href={href} onClick={run}>
      {label}
    </a>
  );
  switch (link.kind) {
    case "none":
      return downloaded ? (
        "Open the download, then Anur Connect"
      ) : (
        <>{anchor("Download Anur Connect", DOWNLOAD_URL, on.download)} to connect your agent</>
      );
    case "away":
      return <>{anchor("Open Anur Connect", OPEN_URL)} to connect your agent</>;
    case "connecting":
      return link.asking ? "Click Allow to connect your agent" : "Connecting your agent…";
    case "blocked":
      return "Chrome is blocking your agent: allow apps on this device, then reload";
    case "expired":
      return <>{anchor("Open Anur Connect", OPEN_URL)} again to connect your agent</>;
    case "old":
      return (
        <>
          Anur Connect needs an update ·{" "}
          {link.updates && !link.failed
            ? button("Update", on.update)
            : anchor("Download", DOWNLOAD_URL, on.download)}
        </>
      );
    case "updating":
      return "Updating Anur Connect…";
    case "unsupported":
      return "Your agent connects in Chrome on a Mac";
    case "on":
      if (link.agent.state === "missing")
        return (
          <>
            {link.agent.name} not found on this Mac ·{" "}
            {anchor(`Get ${link.agent.name}`, link.agent.install)}
          </>
        );
      if (link.agent.state === "signed-out")
        return (
          <>
            {link.agent.name} isn&apos;t signed in · {button("Sign in", on.signIn)}
          </>
        );
      return null;
  }
}
