import type { ReactNode } from "react";

/**
 * Every hover card on the map: its name, New chat where the thing can have one,
 * then what the kind shows (Design - Smart Map, Gestures and placement). Where it
 * sits is worked out once, by the map (cardAt), for all of them.
 */
export function MapCard({
  at,
  name,
  label,
  onNewChat,
  kind,
  children,
}: {
  at: { x: number; y: number };
  name: ReactNode;
  label: string;
  /** A box, an option or a task: a chat on it. A fold of options set aside has none. */
  onNewChat?: (() => void) | undefined;
  /** A look of its own, as "map-peek-fold". */
  kind?: string;
  children?: ReactNode;
}) {
  return (
    <div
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
