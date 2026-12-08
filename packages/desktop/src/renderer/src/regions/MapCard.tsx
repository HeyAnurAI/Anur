import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** How long a card's own text may take to show before its place is kept. */
const SETTLE_MS = 150;

/**
 * Every hover card on the map: its name, New chat where the thing can have one,
 * then what the kind shows (Design - Smart Map, Gestures and placement). Where it
 * sits is worked out by the map (cardAt) as it opens, from the card's own height.
 * From then on it stays beside its box and only grows away from it: typing in it
 * or dragging its corner never moves it.
 */
export function MapCard({
  place,
  box,
  name,
  label,
  onNewChat,
  kind,
  small = false,
  children,
}: {
  /** Where it sits, for a card this tall. */
  place: (height: number) => { x: number; y: number };
  /** Its box's corner on screen now: the card follows it as the map moves. */
  box: { left: number; top: number };
  name: ReactNode;
  label: string;
  /** A box, an option or a task: a chat on it. A fold of options set aside has none. */
  onNewChat?: (() => void) | undefined;
  /** A look of its own, as "map-peek-fold". */
  kind?: string;
  /** A section's card: its name is on its box, so only New chat and its text. */
  small?: boolean;
  children?: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  // From its box's corner. `up`: above the box, held by its bottom edge, so it grows upward.
  const [at, setAt] = useState<{ dx: number; dy: number; up: boolean; host: number } | null>(null);
  const placeNow = useRef(place);
  const boxNow = useRef(box);
  useLayoutEffect(() => {
    placeNow.current = place;
    boxNow.current = box;
  });
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    let kept = false;
    const put = () => {
      if (kept) return;
      const h = el.offsetHeight;
      const p = placeNow.current(h);
      const b = boxNow.current;
      const up = p.y + h <= b.top;
      const host = (el.offsetParent as HTMLElement | null)?.clientHeight ?? 0;
      setAt({ dx: p.x - b.left, dy: (up ? p.y + h : p.y) - b.top, up, host });
    };
    put();
    const seen = new ResizeObserver(put);
    seen.observe(el);
    const keep = () => {
      kept = true;
    };
    // Its text shows a moment after it opens; a press or the caret in it keeps it sooner.
    const timer = window.setTimeout(keep, SETTLE_MS);
    el.addEventListener("pointerdown", keep, true);
    el.addEventListener("focusin", keep);
    return () => {
      seen.disconnect();
      window.clearTimeout(timer);
      el.removeEventListener("pointerdown", keep, true);
      el.removeEventListener("focusin", keep);
    };
  }, []);
  const newChat = onNewChat ? (
    <button
      type="button"
      className="map-peek-new"
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onNewChat();
      }}
    >
      New chat
    </button>
  ) : null;
  return (
    <div
      ref={card}
      className={["map-peek", small ? "map-peek-small" : "", kind ?? ""].filter(Boolean).join(" ")}
      style={
        !at
          ? { left: 0, top: 0, visibility: "hidden" }
          : at.up
            ? { left: box.left + at.dx, bottom: at.host - (box.top + at.dy) }
            : { left: box.left + at.dx, top: box.top + at.dy }
      }
      role="note"
      aria-label={label}
    >
      {small ? (
        newChat
      ) : (
        <div className="map-peek-name">
          <span>{name}</span>
          {newChat}
        </div>
      )}
      {children}
    </div>
  );
}
