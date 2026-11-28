import { useState } from "react";
import { anur } from "../bridge.ts";

/**
 * The one line that installs an agent, to paste into PowerShell, with a
 * button that copies it: on Windows, in place of a link to the install page.
 */
export function InstallLine({ command, onCopy }: { command: string; onCopy?: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="install-line">
      <p className="install-line-how">Open PowerShell, paste this line, then press Enter.</p>
      <div className="install-line-box">
        <code>{command}</code>
        <button
          type="button"
          className="install-line-copy"
          onClick={() => {
            void anur.call("clipboard:write", { text: command }).then(({ ok }) => {
              setCopied(ok);
              if (ok) onCopy?.();
            });
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
