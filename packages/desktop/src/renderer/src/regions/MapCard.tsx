import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Every hover card on the map: its name, New chat where the thing can have one,
 * then what the kind shows (Design - Smart Map, Gestures and placement). Where it
 * sits is worked out once, by the map (cardAt), for all of them, from the card's
 * own height: a short card fits above a line where a tall one wouldn't.
 */
export function MapCard({
  place,
  name,
  label,
  onNewChat,
  kind,
  children,
}: {
  /** Where it sits, for a card this tall. */
  place: (height: number) => { x: number; y: number };
  name: ReactNode;
  label: string;
  /** A box, an option or a task: a chat on it. A fold of options set aside has none. */
  onNewChat?: (() => void) | undefined;
  /** A look of its own, as "map-peek-fold". */
  kind?: string;
  children?: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  // Until it's measured, the tallest a card is likely to be (260).
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const measure = () => {
      setHeight(el.offsetHeight);
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => {
      seen.disconnect();
    };
  }, []);
  const at = place(height ?? 260);
  return (
    <div
      ref={card}
      className={kind ? `map-peek ${kind}` : "map-peek"}
      style={{ left: at.x, top: at.y }}
      role="note"
      aria-label={label}
    >
      <div className="map-peek-name">
        <span>{name}</span>
        {onNewChat ? (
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
        ) : null}
      </div>
      {children}
    </div>
  );
}
