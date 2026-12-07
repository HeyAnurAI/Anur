/**
 * A box's picture on the map (36.4): the first image its text embeds, as a
 * thumbnail under its name. Read as the page reads an embed (`image:read`), and
 * kept once read, so redrawing the map doesn't read it again. A click on the
 * picture of a box already picked opens it full size; the first click picks the
 * box, as on any box.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { anur } from "../bridge.ts";

const read = new Map<string, Promise<string | null>>();

/** The picture's data URL, read once for each place it's embedded from. */
export function pictureUrl(target: string, from: string): Promise<string | null> {
  const key = `${from}\u0000${target}`;
  let p = read.get(key);
  if (!p) {
    p = anur
      .call("image:read", { target, from })
      .then((r) => (r.kind === "image" ? r.dataUrl : null))
      .catch(() => null);
    read.set(key, p);
    // A picture that wasn't there yet, such as one still being saved, is read again next time.
    void p.then((url) => {
      if (url === null) read.delete(key);
    });
  }
  return p;
}

export function BoxPicture({
  target,
  more,
  from,
  picked,
  onOpen,
}: {
  target: string;
  /** How many more pictures its text embeds: "+2" on the thumbnail. */
  more: number;
  /** The doc it's embedded in, which finds it as Obsidian would. */
  from: string;
  /** Whether its box is picked now: a click on it then opens it. */
  picked: boolean;
  onOpen: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void pictureUrl(target, from).then((u) => {
      if (live) setUrl(u);
    });
    return () => {
      live = false;
    };
  }, [target, from]);
  /** Whether its box was picked as this press began: the press that picks a box doesn't open it. */
  const wasPicked = useRef(false);
  const name = target.split("/").pop() ?? target;
  return (
    <div className="map-box-picture" aria-label={name}>
      {url ? (
        <img
          src={url}
          alt={name}
          draggable={false}
          // On a picked box, the picture opens full size and the box doesn't start a drag
          // (which takes the pointer, so the click would never reach the picture). On a box
          // not picked yet, the press picks it as on any box.
          onPointerDown={(e) => {
            wasPicked.current = picked && e.button === 0;
            if (wasPicked.current) e.stopPropagation();
          }}
          onClick={(e) => {
            if (!wasPicked.current) return;
            e.stopPropagation();
            onOpen();
          }}
        />
      ) : (
        <span className="quiet">{name}</span>
      )}
      {more > 0 ? (
        <span className="map-box-picture-more" aria-label={`${String(more)} more`}>
          +{more}
        </span>
      ) : null}
    </div>
  );
}

/**
 * A box's pictures full size, over everything: the one clicked first, ← and → (or the
 * arrows) to the others its text embeds, Escape or a click outside to close.
 */
export function PictureFull({
  targets,
  at,
  from,
  onMove,
  onClose,
}: {
  targets: readonly string[];
  at: number;
  from: string;
  onMove: (at: number) => void;
  onClose: () => void;
}) {
  const target = targets[at] ?? "";
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    void pictureUrl(target, from).then((u) => {
      if (live) setUrl(u);
    });
    return () => {
      live = false;
    };
  }, [target, from]);
  const name = target.split("/").pop() ?? target;
  const many = targets.length > 1;
  const step = (by: number) => {
    onMove((at + by + targets.length) % targets.length);
  };
  return createPortal(
    <div
      className="map-picture-full"
      role="dialog"
      aria-label={name}
      tabIndex={-1}
      ref={(el) => el?.focus()}
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        else if (many && e.key === "ArrowRight") step(1);
        else if (many && e.key === "ArrowLeft") step(-1);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {url ? (
        <img
          src={url}
          alt={name}
          onClick={(e) => {
            e.stopPropagation();
          }}
        />
      ) : null}
      <span>{many ? `${name} · ${String(at + 1)} of ${String(targets.length)}` : name}</span>
      {many ? (
        <>
          <button
            type="button"
            className="map-picture-step back"
            aria-label="Previous picture"
            onClick={(e) => {
              e.stopPropagation();
              step(-1);
            }}
          >
            ‹
          </button>
          <button
            type="button"
            className="map-picture-step next"
            aria-label="Next picture"
            onClick={(e) => {
              e.stopPropagation();
              step(1);
            }}
          >
            ›
          </button>
        </>
      ) : null}
    </div>,
    document.body,
  );
}
