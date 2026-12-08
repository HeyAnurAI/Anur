import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A button that opens a small menu in the right panel: an open chat's ••• and
 * the message box's picker. It closes on Escape or a click elsewhere, and the
 * arrow keys move through its items, as in a menu on the Mac.
 */
export function PanelMenu({
  label,
  title,
  className,
  button,
  up = false,
  disabled = false,
  children,
}: {
  /** What the menu is, for a screen reader. */
  label: string;
  title?: string | undefined;
  className?: string;
  /** What the button shows. */
  button: ReactNode;
  /** Opens above its button, as from the foot of the panel. */
  up?: boolean;
  disabled?: boolean;
  /** Its items, given a way to close it. */
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const items = () => [
      ...(host.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? []),
    ];
    // The one picked first, as a menu on the Mac opens on it.
    (items().find((i) => i.getAttribute("aria-checked") === "true") ?? items()[0])?.focus();
    const away = (e: PointerEvent) => {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Only the menu goes: Escape isn't passed on to stop a chat.
        e.stopPropagation();
        e.preventDefault();
        setOpen(false);
        host.current?.querySelector<HTMLElement>("button")?.focus();
        return;
      }
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      const all = items();
      const at = all.indexOf(document.activeElement as HTMLElement);
      const to =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? all.length - 1
            : (at + (step ?? 0) + all.length) % all.length;
      all[to]?.focus();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);
  return (
    <span className={`panel-menu-host${className ? ` ${className}` : ""}`} ref={host}>
      <button
        type="button"
        className={`panel-menu-button${open ? " open" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={title}
        disabled={disabled}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        {button}
      </button>
      {open ? (
        <span className={`panel-menu${up ? " up" : ""}`} role="menu" aria-label={label}>
          {children(() => {
            setOpen(false);
          })}
        </span>
      ) : null}
    </span>
  );
}
