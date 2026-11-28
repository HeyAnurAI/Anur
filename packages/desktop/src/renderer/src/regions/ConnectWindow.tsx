import { useEffect, useState } from "react";
import type { AgentRow, AgentSignIn } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { AgentMark } from "./AgentMark.tsx";
import { CloseIcon } from "./Icons.tsx";
import { InstallLine } from "./InstallLine.tsx";

/** How often Anur looks for Claude Code again while this window is open. */
const LOOK_MS = 3000;

/** Open the Connect window, from any place that says Claude Code isn't connected. */
export const openConnect = () => {
  window.dispatchEvent(new CustomEvent("anur:open-connect"));
};

/**
 * Connecting Claude Code, in one place: install it, sign in, start asking.
 * The step to do now is open, done ones show a tick, later ones wait. Anur
 * ticks each step itself: it looks for Claude Code every few seconds while
 * the window is open, and its sign-in reports when it's done.
 */
export function ConnectWindow({ onClose }: { onClose: () => void }) {
  const [row, setRow] = useState<AgentRow | null>(null);
  const [signIn, setSignIn] = useState<AgentSignIn | null>(null);
  /** The install line was copied: say Anur is looking, not how to open PowerShell. */
  const [copied, setCopied] = useState(false);
  const installed = row?.ready === true;

  // Look for Claude Code now and every few seconds, so an install shows by itself.
  useEffect(() => {
    let live = true;
    const look = () => {
      void anur.call("agents:list", {}).then((a) => {
        if (live) setRow(a.agents.find((r) => r.id === "claude-code") ?? null);
      });
    };
    look();
    const every = window.setInterval(look, LOOK_MS);
    const off = anur.on("agents:changed", look);
    return () => {
      live = false;
      window.clearInterval(every);
      off();
    };
  }, []);

  // Once it's installed: switched on, so Anur is put into it, and its sign-in read.
  useEffect(() => {
    if (!installed) return;
    if (!row.on)
      void anur.call("agents:set", { id: "claude-code", on: true }).then(() => {
        window.dispatchEvent(new CustomEvent("anur:settings-changed"));
      });
    void anur.call("agent:auth", { agent: "claude-code" }).then((e) => {
      setSignIn((now) => (now && now.auth.state !== "unknown" ? now : e));
    });
    return anur.on("agent:auth", (e) => {
      if (e.agent === "claude-code") setSignIn(e);
    });
  }, [installed, row?.on]);

  // Still checking the sign-in: ask again on the next look.
  useEffect(() => {
    if (!installed || (signIn && signIn.auth.state !== "unknown")) return;
    const again = window.setInterval(() => {
      void anur.call("agent:auth", { agent: "claude-code" }).then(setSignIn);
    }, LOOK_MS);
    return () => {
      window.clearInterval(again);
    };
  }, [installed, signIn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const signedIn = installed && signIn?.auth.state === "authenticated";
  const step1 = installed ? "done" : "now";
  const step2 = !installed ? "later" : signedIn ? "done" : "now";
  const step3 = signedIn ? "now" : "later";

  const install = (
    <>
      {row?.fix && row.fix !== "You don't have Claude Code installed." ? <p>{row.fix}</p> : null}
      {row?.command ? (
        <InstallLine
          command={row.command}
          onCopy={() => {
            setCopied(true);
          }}
        />
      ) : (
        <button
          type="button"
          className="think-button primary"
          onClick={() => {
            if (row?.install) void anur.call("link:open-external", { url: row.install });
            setCopied(true);
          }}
        >
          Open the install page
        </button>
      )}
      {copied ? (
        <p className="connect-wait">
          <span className="connect-spin" aria-hidden="true" />
          Looking for Claude Code. This step ticks itself when Anur finds it.
        </p>
      ) : (
        <p className="connect-note">
          {row?.command
            ? "To open PowerShell, press the Windows key, type PowerShell and press Enter. "
            : ""}
          Anur ticks this step by itself.
        </p>
      )}
    </>
  );

  const waiting = signIn?.signIn?.phase === "waiting";
  const failed = signIn?.signIn?.phase === "failed";
  const method = signIn?.auth.methods[0];
  const signInBody =
    !signIn || signIn.auth.state === "unknown" ? (
      <p className="connect-wait">
        <span className="connect-spin" aria-hidden="true" />
        Checking whether Claude Code is signed in.
      </p>
    ) : waiting ? (
      <>
        <p className="connect-wait">
          <span className="connect-spin" aria-hidden="true" />
          Finish signing in in your browser.
        </p>
        <button
          type="button"
          className="connect-link"
          onClick={() => {
            void anur.call("agent:sign-in-cancel", { agent: "claude-code" });
          }}
        >
          Cancel
        </button>
      </>
    ) : method ? (
      <>
        {failed ? (
          <p className="connect-error">
            {signIn.signIn?.message ?? "Sign-in didn't finish."} Try again.
          </p>
        ) : (
          <p>Your browser opens on claude.ai. Approve Claude Code there.</p>
        )}
        <button
          type="button"
          className="think-button primary"
          onClick={() => {
            void anur.call("agent:sign-in", { agent: "claude-code", method: method.id });
          }}
        >
          {failed ? "Try again" : "Sign in"}
        </button>
      </>
    ) : (
      <p>
        Sign in from a terminal with <code>claude</code>, then come back.
      </p>
    );

  return (
    <div
      className="palette-backdrop connect-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="connect" role="dialog" aria-modal="true" aria-label="Connect Claude Code">
        <button
          type="button"
          className="icon-button connect-close"
          aria-label="Close"
          onClick={onClose}
        >
          <CloseIcon />
        </button>
        <div className="connect-head">
          <AgentMark agent="claude-code" />
          <div>
            <h2>Connect Claude Code</h2>
            <p>Anur asks Claude about your boxes through your own Claude Code account.</p>
          </div>
        </div>
        <ol className="connect-steps">
          <Step
            n={1}
            title="Install Claude Code"
            state={step1}
            note={installed ? (row.version ? `Version ${row.version} found` : "Found") : null}
          >
            {install}
          </Step>
          <Step n={2} title="Sign in to Claude" state={step2} note={signedIn ? "Signed in" : null}>
            {signInBody}
          </Step>
          <Step n={3} title="Ask about a box" state={step3} note={null}>
            <p>Claude Code is connected. Ask about any box in your map.</p>
            <button type="button" className="think-button primary" onClick={onClose}>
              Start asking
            </button>
          </Step>
        </ol>
      </div>
    </div>
  );
}

/** One step: its number, or a tick once done; only the step to do now shows its body. */
function Step({
  n,
  title,
  state,
  note,
  children,
}: {
  n: number;
  title: string;
  state: "done" | "now" | "later";
  note: string | null;
  children: React.ReactNode;
}) {
  return (
    <li className={`connect-step ${state}`} aria-current={state === "now" ? "step" : undefined}>
      <span className="connect-num" aria-hidden="true">
        {state === "done" ? (
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        ) : (
          n
        )}
      </span>
      <div className="connect-title">
        <span>{title}</span>
        {note ? <small>{note}</small> : null}
      </div>
      {state === "now" ? <div className="connect-body">{children}</div> : null}
    </li>
  );
}
