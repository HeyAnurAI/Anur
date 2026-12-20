import { useEffect, useRef, useState } from "react";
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

/** In Anur Dev only: the build's commit count and what its branch is working on, said on hover. */
export function DevVersionItem() {
  const [dev, setDev] = useState<DevVersion | null>(null);
  useEffect(() => {
    anur
      .call("app:dev-version", {})
      .then(setDev)
      .catch(() => undefined);
  }, []);
  const label = dev ? devLabel(dev) : null;
  if (!label) return null;
  return (
    <span className="status-item quiet" title={label.detail.join("\n") || undefined}>
      {label.text}
    </span>
  );
}

/**
 * After an update, "What's new": a click opens its notes above the status, as Plans running's
 * list does. Closed (a click outside, Escape or again), it's seen and goes for this version.
 */
export function WhatsNewItem() {
  const [notes, setNotes] = useState<{ version: string; notes: string[] } | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    anur
      .call("app:whats-new", { seen: false })
      .then(setNotes)
      .catch(() => undefined);
  }, []);
  const close = () => {
    setOpen(false);
    setNotes(null);
    void anur.call("app:whats-new", { seen: true });
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);
  if (!notes) return null;
  return (
    <span className="status-plans" ref={box}>
      <button
        type="button"
        className="status-item status-plans-button"
        aria-expanded={open}
        onClick={() => {
          if (open) close();
          else setOpen(true);
        }}
      >
        What's new
      </button>
      {open ? (
        <div className="status-plans-list status-whats-new" role="dialog" aria-label="What's new">
          <div className="status-plans-head">{`What's new in Anur ${notes.version}`}</div>
          <ul>
            {notes.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </span>
  );
}
