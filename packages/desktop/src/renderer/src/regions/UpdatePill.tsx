import { useEffect, useState } from "react";
import type { UpdateState } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { devLabel, type DevVersion } from "./dev-label.ts";

/** What the button says while it works. */
function stepOf(state: UpdateState): string | null {
  switch (state.kind) {
    case "confirming":
      return "Checking…";
    case "downloading":
      return `Downloading… ${String(state.percent)}%`;
    case "setting-up":
      return "Setting up…";
    case "restarting":
      return "Restarting…";
    default:
      return null;
  }
}

/**
 * A new version, in the status bar as in VS Code: one click gets the newest
 * and restarts into it, each step shown in the button. Its notes on hover.
 */
export function UpdatePill() {
  const [state, setState] = useState<UpdateState | null>(null);
  useEffect(() => {
    void anur.call("update:status", {}).then((s) => {
      setState(s.state);
    });
    return anur.on("app:update-state", setState);
  }, []);
  if (!state || !("version" in state)) return null;
  const notes = state.notes?.length
    ? `Anur ${state.version}\n${state.notes.map((n) => `• ${n}`).join("\n")}`
    : `Anur ${state.version}`;
  const step = stepOf(state);
  if (step)
    return (
      <span className="status-item update-pill busy" role="status" title={notes}>
        {step}
      </span>
    );
  return (
    <button
      type="button"
      className="status-item update-pill"
      title={notes}
      onClick={() => {
        void anur.call("update:restart", {});
      }}
    >
      {state.kind === "ready" ? "Restart to update" : "Update"}
    </button>
  );
}

/**
 * The version in the status bar; after an update, what's new in it on hover.
 * Anur Dev, always 0.0.0, shows its commit count and what its branch is working on instead.
 */
export function VersionItem({ version }: { version: string }) {
  const [notes, setNotes] = useState<string[]>([]);
  const [dev, setDev] = useState<DevVersion | null>(null);
  useEffect(() => {
    void anur.call("app:whats-new", { seen: false }).then((r) => {
      setNotes(r?.notes ?? []);
    });
    void anur.call("app:dev-version", {}).then(setDev);
  }, [version]);
  const label = dev ? devLabel(dev) : null;
  const lines = [
    ...(label?.detail ?? []),
    ...(notes.length ? ["What's new", ...notes.map((n) => `• ${n}`)] : []),
  ];
  return (
    <span className="status-item quiet" title={lines.length ? lines.join("\n") : undefined}>
      {label ? label.text : `Anur ${version}`}
    </span>
  );
}
