/**
 * A box's picture on the map (36.4): the first image, drawing or diagram its
 * text holds, as a thumbnail under its name. An image is read as the page reads
 * an embed (`image:read`) and kept once read; a drawing or diagram is drawn as
 * the page draws one, again when it or the theme changes. A click on the
 * picture of a box already picked opens it; the first click picks the box, as on any box.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { anur } from "../bridge.ts";
import { sceneSvg } from "../editor/drawings/drawing-svg.ts";
import { isDark, mermaidSvg, onThemeChange } from "../editor/mermaid/mermaid-svg.ts";
import type { BoxVisual } from "../layout/box-picture.ts";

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

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Diagrams drawn, by theme and source: an unchanged one is never drawn again. */
const diagrams = new Map<string, Promise<string | null>>();
/** Drawings drawn, by doc and embed: the scene drawn, so an unchanged one isn't drawn again. */
const drawings = new Map<string, { scene: string; dark: boolean; url: string }>();

/** What a box shows, drawn: its picture's URL and, for a drawing, the drawing's own path. */
export type Drawn = { url: string | null; path?: string };

export async function visualUrl(v: BoxVisual, from: string): Promise<Drawn> {
  if (v.kind === "image") return { url: await pictureUrl(v.target, from) };
  const dark = isDark();
  if (v.kind === "diagram") {
    const key = `${String(dark)}\u0000${v.source}`;
    let p = diagrams.get(key);
    if (!p) {
      p = mermaidSvg(v.source).then(svgUrl, () => null);
      diagrams.set(key, p);
    }
    return { url: await p };
  }
  const r = await anur.call("drawing:read", { target: v.target, from }).catch(() => null);
  if (r?.kind !== "drawing") return { url: null };
  const key = `${from}\u0000${v.target}`;
  const kept = drawings.get(key);
  if (kept && kept.scene === r.scene && kept.dark === dark) return { url: kept.url, path: r.path };
  const url = await sceneSvg(r.scene, dark).then(
    (svg) => svgUrl(svg.outerHTML),
    () => null,
  );
  if (url) drawings.set(key, { scene: r.scene, dark, url });
  return { url, path: r.path };
}

/** A diagram's or drawing's name where it can't be drawn, or an image's file name. */
const nameOf = (v: BoxVisual) =>
  v.kind === "diagram" ? "Diagram" : (v.target.split("/").pop() ?? v.target).replace(/\.md$/i, "");

export function BoxPicture({
  visual,
  more,
  from,
  picked,
  onOpen,
}: {
  visual: BoxVisual;
  /** How many more pictures its text holds: "+2" on the thumbnail. */
  more: number;
  /** The doc it's embedded in, which finds it as Obsidian would. */
  from: string;
  /** Whether its box is picked now: a click on it then opens it. */
  picked: boolean;
  /** Opened: the picture drawn, and a drawing's own path. */
  onOpen: (drawn: Drawn) => void;
}) {
  const [drawn, setDrawn] = useState<Drawn>({ url: null });
  const key = visual.kind === "diagram" ? `d:${visual.source}` : `${visual.kind}:${visual.target}`;
  useEffect(() => {
    let live = true;
    const draw = () => {
      void visualUrl(visual, from).then((d) => {
        if (live) setDrawn(d);
      });
    };
    draw();
    if (visual.kind === "image")
      return () => {
        live = false;
      };
    // A drawing edited in its tab or in Obsidian, or the theme switched: drawn again.
    const stop = onThemeChange(draw);
    const back = () => {
      if (document.visibilityState === "visible") draw();
    };
    window.addEventListener("focus", draw);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("anur:drawing-saved", draw);
    return () => {
      live = false;
      stop();
      window.removeEventListener("focus", draw);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("anur:drawing-saved", draw);
    };
    // Keyed by its text, not the object: a box laid out again draws nothing new.
  }, [key, from]);
  /** Whether its box was picked as this press began: the press that picks a box doesn't open it. */
  const wasPicked = useRef(false);
  const url = drawn.url;
  const name = nameOf(visual);
  return (
    <div className={`map-box-picture ${visual.kind}`} aria-label={name}>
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
            onOpen(drawn);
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
  url: drawnUrl,
  onMove,
  onClose,
}: {
  targets: readonly string[];
  at: number;
  from: string;
  /** Already drawn, such as a diagram: shown as it is, named by its target. */
  url?: string;
  onMove: (at: number) => void;
  onClose: () => void;
}) {
  const target = targets[at] ?? "";
  const [read, setRead] = useState<string | null>(null);
  useEffect(() => {
    if (drawnUrl) return;
    let live = true;
    setRead(null);
    void pictureUrl(target, from).then((u) => {
      if (live) setRead(u);
    });
    return () => {
      live = false;
    };
  }, [target, from, drawnUrl]);
  const url = drawnUrl ?? read;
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
