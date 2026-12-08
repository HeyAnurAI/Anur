import { useState } from "react";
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

/**
 * ⌥⌘K on a box: its link's description and URL. Yes writes it into the box's
 * text, Remove (on a box that has one) takes it out; Cancel, Escape or a click
 * outside leaves the box as it was.
 */
export function LinkDialog({
  label,
  url,
  onYes,
  onRemove,
  onCancel,
}: {
  label: string;
  url: string;
  onYes: (label: string, url: string) => void;
  /** A box that has a link: Remove takes it out. */
  onRemove: (() => void) | null;
  onCancel: () => void;
}) {
  const [words, setWords] = useState(label);
  const [address, setAddress] = useState(url);
  const ready = address.trim() !== "";
  const yes = () => {
    if (ready) onYes(words.trim(), address.trim());
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      yes();
    }
  };
  return (
    <div
      className="link-scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="link-dialog"
        role="dialog"
        aria-label="Link"
        onKeyDown={(e) => {
          // The map's own keys stay out while it's open.
          e.stopPropagation();
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      >
        <label className="link-field">
          <span>Description</span>
          <input
            autoComplete="off"
            value={words}
            spellCheck={false}
            // Its name picked whole, so typing replaces Hyperlink 1.
            onFocus={(e) => {
              e.currentTarget.select();
            }}
            onChange={(e) => {
              setWords(e.target.value);
            }}
            onKeyDown={keys}
          />
        </label>
        <label className="link-field">
          <span>URL</span>
          <input
            autoComplete="off"
            value={address}
            autoFocus
            spellCheck={false}
            onFocus={(e) => {
              e.currentTarget.select();
            }}
            onChange={(e) => {
              setAddress(e.target.value);
            }}
            onKeyDown={keys}
          />
        </label>
        <div className="link-foot">
          {onRemove ? (
            <button type="button" className="link-btn remove" onClick={onRemove}>
              Remove
            </button>
          ) : null}
          <button type="button" className="link-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="link-btn primary" disabled={!ready} onClick={yes}>
            Yes
          </button>
        </div>
      </div>
    </div>
  );
}
