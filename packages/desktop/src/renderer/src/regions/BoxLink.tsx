import { LinkIcon } from "./Icons.tsx";

const stop = (e: React.SyntheticEvent) => {
  e.stopPropagation();
};

/**
 * A box's link, right of its name. Hovering it shows each link's description
 * and URL; only a click on one of those opens it, never a click on the mark.
 */
export function LinkMark({
  links,
  onOpen,
}: {
  links: readonly { label: string; url: string }[];
  onOpen: (url: string) => void;
}) {
  return (
    <span className="map-weblink">
      <button
        type="button"
        className="map-mark weblink"
        aria-label="Link"
        onPointerDown={stop}
        onDoubleClick={stop}
        // Only the card opens a link: a click on the mark never does.
        onClick={stop}
      >
        <LinkIcon />
      </button>
      <span className="map-weblink-card" role="menu">
        {links.map((l, i) => (
          <button
            key={`${String(i)}:${l.url}`}
            type="button"
            role="menuitem"
            className="map-weblink-item"
            onPointerDown={stop}
            onDoubleClick={stop}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(l.url);
            }}
          >
            <span className="map-weblink-icon">
              <LinkIcon />
            </span>
            <span className="map-weblink-words">
              <strong>{l.label || l.url}</strong>
              <small>{l.url}</small>
            </span>
          </button>
        ))}
      </span>
    </span>
  );
}
