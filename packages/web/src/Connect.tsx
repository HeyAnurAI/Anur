/**
 * Connecting your agent, where the person already is: the first screen, or
 * the panel beside a map. One next step for each way it can stand.
 */
import { useState, type ReactNode } from "react";
import { readyAgent, type Link } from "./connection.ts";
import { helperCommand } from "./helper-command.ts";
import { track } from "../../desktop/src/renderer/src/usage.ts";
import type { MapTemplate } from "../../desktop/src/renderer/src/layout/first-question.ts";
import { ALL_TEMPLATES } from "../../desktop/src/renderer/src/layout/template-catalog.ts";
import { NewTabBackdrop } from "../../desktop/src/renderer/src/regions/NewTabBackdrop.tsx";
import { NewTabSteps } from "../../desktop/src/renderer/src/regions/NewTabSteps.tsx";
import { TemplateChips } from "../../desktop/src/renderer/src/regions/TemplateChips.tsx";

export const DOWNLOAD_URL = "https://apps.heyanur.ai/apps/Anur-Connect.dmg";
/** Anur for Mac, offered in one line where it helps (34.7). */
export const MAC_APP_URL = "https://apps.heyanur.ai/apps/Anur.dmg";
/** Opens Anur Connect; Chrome asks first, and a Mac without it does nothing. */
export const OPEN_URL = "anur-connect://open";

type Step = {
  why: ReactNode;
  act?: { label: string; href?: string; run?: () => void };
  under?: ReactNode;
  /** One quieter line below, as the Mac app's offer (34.7). */
  also?: ReactNode;
  steps?: string[];
};

/** A page served from this Mac, for developing: the helper starts from the repo. */
const local = () =>
  typeof location !== "undefined" &&
  (location.hostname === "localhost" || location.hostname === "127.0.0.1");

export function stepFor(
  link: Link,
  downloaded: boolean,
  on: { download: () => void; signIn: () => void; update: () => void; macApp?: () => void },
): Step | null {
  // Anur for Mac, for someone who'd rather have their own folders and every agent (34.7).
  const macApp = (
    <>
      Want your own folders and every agent, without Chrome?{" "}
      <a className="web-quiet-link" href={MAC_APP_URL} onClick={on.macApp}>
        Get Anur for Mac
      </a>
    </>
  );
  const open = { label: "Open Anur Connect", href: OPEN_URL };
  const downloadIt = (
    <>
      Not on this Mac?{" "}
      <a className="web-quiet-link" href={DOWNLOAD_URL} onClick={on.download}>
        Download it
      </a>
    </>
  );
  switch (link.kind) {
    case "on":
      if (link.agent.state === "missing")
        return {
          why: (
            <>
              No agent found on this Mac.
              <br />
              {link.agent.name} is supported right now. Install it and this page connects by itself.
            </>
          ),
          act: { label: `Get ${link.agent.name}`, href: link.agent.install },
        };
      if (link.agent.state === "signed-out")
        return {
          why: (
            <>
              Your agent isn&apos;t signed in.
              <br />
              You sign in with it, not with Anur.
            </>
          ),
          act: { label: `Sign in to ${link.agent.name}`, run: on.signIn },
        };
      return null;
    case "connecting":
      return link.asking
        ? {
            why: (
              <>
                <strong>Click Allow to connect your agent</strong>
                <br />
                Chrome asks because your agent runs on this Mac.
                <br />
                Anur uses this only to talk to it.
              </>
            ),
          }
        : { why: "Connecting your agent…" };
    case "blocked":
      return {
        why: (
          <>
            <strong>Chrome is blocking your agent</strong>
            <br />
            Click the icon left of the address, turn on access to apps on this device, then reload.
          </>
        ),
        act: {
          label: "Reload",
          run: () => {
            location.reload();
          },
        },
      };
    case "expired":
      return {
        why: (
          <>
            <strong>That link expired</strong>
            <br />
            Open Anur Connect again for a new one.
          </>
        ),
        act: open,
      };
    case "old": {
      const need =
        link.need && link.have ? (
          <>
            This page needs Anur Connect {link.need} or newer.
            <br />
            You have {link.have}.
          </>
        ) : (
          "Anur Connect needs an update to work with this page."
        );
      const download = { label: "Update Anur Connect", href: DOWNLOAD_URL, run: on.download };
      // It updates itself when asked (34.2); the disk image stays as the way that always works.
      if (link.updates && !link.failed)
        return {
          why: need,
          act: { label: "Update Anur Connect", run: on.update },
          under: (
            <>
              Or{" "}
              <a className="web-quiet-link" href={DOWNLOAD_URL} onClick={on.download}>
                download it
              </a>
            </>
          ),
        };
      const failed =
        link.failed === "latest"
          ? "No newer Anur Connect is out yet."
          : link.failed === "unsupported"
            ? "This copy can't update itself."
            : link.failed === "failed"
              ? "It couldn't update itself."
              : null;
      return {
        why: failed ? (
          <>
            {need}
            <br />
            {failed}
          </>
        ) : (
          need
        ),
        act: download,
      };
    }
    case "updating":
      return {
        why: (
          <>
            <strong>Updating Anur Connect{link.version ? ` to ${link.version}` : ""}</strong>
            <br />
            {link.phase === "checking"
              ? "Looking for the newest one."
              : link.phase === "downloading"
                ? "Downloading it."
                : link.phase === "waiting"
                  ? "It goes in once the chat running now finishes."
                  : "It restarts, and this page reconnects by itself."}
          </>
        ),
      };
    case "unsupported":
      return {
        why: (
          <>
            Your agent connects in Chrome on a Mac for now.
            <br />
            You can still map it yourself here.
          </>
        ),
      };
    case "away":
      return {
        why: "Open Anur Connect to use your agent here.",
        act: open,
        under: local() ? <code>{helperCommand(location.origin)}</code> : downloadIt,
        also: macApp,
      };
    case "none":
      if (downloaded)
        return {
          why: "Almost there. Your map connects by itself.",
          steps: ["Open the download", "Drag Anur Connect to Applications", "Open it"],
          under: (
            <>
              Didn&apos;t download?{" "}
              <a className="web-quiet-link" href={DOWNLOAD_URL}>
                Download again
              </a>
            </>
          ),
        };
      return {
        why: (
          <>
            Connect your agent to turn what&apos;s on your mind into a map.
            <br />
            It runs on your Mac, so it needs Anur Connect.
          </>
        ),
        act: { label: "Download for Mac", href: DOWNLOAD_URL, run: on.download },
        under: local() ? (
          <code>{helperCommand(location.origin)}</code>
        ) : (
          <>
            Already have it?{" "}
            <a className="web-quiet-link" href={OPEN_URL}>
              Open Anur Connect
            </a>
          </>
        ),
        also: macApp,
      };
  }
}

/** What Download was clicked for stays across states, as the page waits for the helper. */
export function useConnect(link: Link, acts: { signIn: () => void; update: () => void }) {
  const [downloaded, setDownloaded] = useState(false);
  return stepFor(link, downloaded, {
    download: () => {
      setDownloaded(true);
      track("helper.download_clicked", {});
    },
    signIn: acts.signIn,
    update: () => {
      track("helper.update_clicked", {});
      acts.update();
    },
    macApp: () => {
      track("web.mac_app_clicked", { where: "step" });
    },
  });
}

function Act({ act, className }: { act: NonNullable<Step["act"]>; className: string }) {
  return act.href ? (
    <a className={className} href={act.href} onClick={act.run}>
      {act.label}
    </a>
  ) : (
    <button type="button" className={className} onClick={act.run}>
      {act.label}
    </button>
  );
}

/** On the first screen, under its question. */
export function ConnectScreen({
  step,
  byHand,
}: {
  step: Step;
  /** Map it myself: empty, or from a template picked here, with no agent. */
  byHand: (template: MapTemplate | null) => void;
}) {
  return (
    <div className="map first-question">
      <NewTabBackdrop />
      <div className="first-question-in">
        <h1>A mind map that executes</h1>
        <p className="first-question-why" role="status">
          {step.why}
        </p>
        {step.steps ? (
          <ol className="web-steps">
            {step.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        ) : null}
        <div className="first-question-actions">
          {step.act ? <Act act={step.act} className="primary-button" /> : null}
          <button
            type="button"
            className="first-question-hand"
            onClick={() => {
              byHand(null);
            }}
          >
            Map it myself
          </button>
        </div>
        <NewTabSteps />
        {/* With no agent yet, a template starts the map by hand. */}
        <TemplateChips
          builtIn={ALL_TEMPLATES}
          team={[]}
          chosen={null}
          disabled={false}
          moves={false}
          onChoose={byHand}
        />
        {step.under ? <p className="web-under">{step.under}</p> : null}
        {step.also ? <p className="web-under web-also">{step.also}</p> : null}
      </div>
    </div>
  );
}

/** In the panel beside a map, where the message box goes once connected. */
export function ConnectPanel({ step }: { step: Step }) {
  return (
    <div className="web-connect" role="status">
      <p>{step.why}</p>
      {step.act ? <Act act={step.act} className="settings-button primary" /> : null}
      {step.under ? <p className="web-under">{step.under}</p> : null}
      {step.also ? <p className="web-under web-also">{step.also}</p> : null}
    </div>
  );
}

export const connected = (link: Link) => readyAgent(link) !== null;
