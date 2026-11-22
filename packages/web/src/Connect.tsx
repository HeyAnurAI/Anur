/** Connect your agent: the one next step for where the connection stands. */
import { useEffect, useRef, useState } from "react";
import type { Link } from "./connection.ts";
import { helperCommand } from "./helper-command.ts";

function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="web-command">
      <code>{text}</code>
      <button
        type="button"
        className="settings-button"
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
          });
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function Step({ link, onCheck }: { link: Link; onCheck: () => void }) {
  if (link.kind === "connecting")
    return <p>Connecting… If Chrome asks to reach apps on this device, choose Allow.</p>;
  if (link.kind === "blocked")
    return (
      <p>
        Chrome is blocking this page from your Mac. Click the icon left of the address, turn on
        local network access, then reload.
      </p>
    );
  if (link.kind === "on" && link.agent === "ready") return <p>Claude Code is connected.</p>;
  if (link.kind === "on")
    return (
      <>
        <p>
          {link.agent === "missing"
            ? "Claude Code isn't on this Mac. Install it, then check again."
            : "Claude Code isn't signed in. Sign in from a terminal, then check again."}
        </p>
        {link.agent === "signed-out" ? <Command text="claude auth login" /> : null}
        <button type="button" className="settings-button" onClick={onCheck}>
          Check again
        </button>
      </>
    );
  return (
    <>
      <p>
        {link.kind === "away"
          ? "The helper on your Mac isn't answering. Start it, and use the page it opens."
          : "Your agent runs on your Mac. Start the helper in Anur's repo, and it opens this page connected."}
      </p>
      <Command text={helperCommand(location.origin)} />
    </>
  );
}

export function Connect({
  link,
  onCheck,
  onClose,
}: {
  link: Link;
  onCheck: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const done = link.kind === "on" && link.agent === "ready";
  return (
    <dialog ref={dialog} className="web-dialog" aria-label="Connect your agent" onClose={onClose}>
      <h2>Connect your agent</h2>
      <Step link={link} onCheck={onCheck} />
      <div className="web-dialog-foot">
        <button
          type="button"
          className={`settings-button${done ? " primary" : ""}`}
          onClick={() => dialog.current?.close()}
        >
          {done ? "Done" : "Close"}
        </button>
      </div>
    </dialog>
  );
}
