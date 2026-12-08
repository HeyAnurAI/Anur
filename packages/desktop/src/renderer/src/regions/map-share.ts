/**
 * Sharing a map with people who don't use Anur (35.3): the map as a picture,
 * cropped to its boxes at twice the screen's size; the doc as rich text that
 * pastes into Docs, Notion, Slack or an email; and both as a PDF. One module
 * for the Mac app and the web map, which differ only in how a file is saved.
 */
import { splitMarks } from "@anur/core";
import { toPng } from "html-to-image";
import { marked } from "marked";

/** Room around the boxes in the picture, in map pixels. */
const PAD = 40;
/** The picture's pixels per map pixel: sharp on a slide or a Retina screen. */
const RATIO = 2;

/**
 * Everything drawn on the map that isn't the map: menus, bars, cursors, the marquee.
 * One list for the picture and for print (print.tsx), so neither shows what the other leaves out.
 */
export const NOT_THE_MAP = [
  "map-marquee",
  "map-run-offer",
  "map-hover-bar",
  "map-peek",
  "map-landing",
  "map-box-bar",
  "map-handle",
  "map-fold",
  "map-branch-fold",
  "map-acts",
  "map-note",
  "ghost",
  "carried",
];

/** The map's background as a colour a canvas can paint: the theme's `--canvas`, resolved. */
function canvasColour(host: HTMLElement): string {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;background:var(--canvas)";
  host.append(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour && colour !== "rgba(0, 0, 0, 0)" ? colour : "#faf9f6";
}

/** The bounds of what's on the map, in map pixels: its boxes, from where they're drawn now. */
export function boxBounds(
  boxes: readonly { left: number; top: number; right: number; bottom: number }[],
  world: { left: number; top: number },
  zoom: number,
): { x: number; y: number; width: number; height: number } | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.left));
  const y = Math.min(...boxes.map((b) => b.top));
  const right = Math.max(...boxes.map((b) => b.right));
  const bottom = Math.max(...boxes.map((b) => b.bottom));
  return {
    x: (x - world.left) / zoom - PAD,
    y: (y - world.top) / zoom - PAD,
    width: (right - x) / zoom + PAD * 2,
    height: (bottom - y) / zoom + PAD * 2,
  };
}

/** The map's world in `host` and the bounds of all that's drawn on it, in map pixels. */
export function mapDrawn(
  host: HTMLElement,
): { world: HTMLElement; at: { x: number; y: number; width: number; height: number } } | null {
  const world = host.querySelector<HTMLElement>(".map-world");
  if (!world) return null;
  // The world is a point the boxes hang from, scaled by the view's zoom.
  const zoom = Number(/scale\(([\d.]+)\)/.exec(world.style.transform)?.[1] ?? 1) || 1;
  const w = world.getBoundingClientRect();
  // Everything drawn on the map, not only its boxes: tasks, questions and lines too.
  const boxes = [...world.querySelectorAll<HTMLElement>(":scope > :not(svg)")]
    .filter((el) => !NOT_THE_MAP.some((c) => el.classList.contains(c)))
    .flatMap((el) => [el, ...el.querySelectorAll<HTMLElement>("*")])
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
  const at = boxBounds(boxes, w, zoom);
  return at ? { world, at } : null;
}

/** The map in `host` as a PNG data URL, cropped to its boxes; null when it has none. */
export async function mapPicture(host: HTMLElement): Promise<string | null> {
  const drawn = mapDrawn(host);
  if (!drawn) return null;
  const { world, at } = drawn;
  const background = canvasColour(host);
  const restore = inlineSvgStyles(world);
  try {
    return await capture(world, at, background);
  } finally {
    restore();
  }
}

/** SVG drawing styles the copy keeps only as attributes: written on for the picture, then taken off. */
const SVG_STYLES = [
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linecap",
  "fill",
  "opacity",
];

function inlineSvgStyles(world: HTMLElement): () => void {
  const was: [Element, string, string | null][] = [];
  for (const el of world.querySelectorAll("svg *")) {
    const cs = getComputedStyle(el);
    for (const name of SVG_STYLES) {
      was.push([el, name, el.getAttribute(name)]);
      el.setAttribute(name, cs.getPropertyValue(name));
    }
  }
  return () => {
    for (const [el, name, value] of was) {
      if (value === null) el.removeAttribute(name);
      else el.setAttribute(name, value);
    }
  };
}

function capture(
  world: HTMLElement,
  at: { x: number; y: number; width: number; height: number },
  background: string,
): Promise<string> {
  return toPng(world, {
    width: Math.ceil(at.width),
    height: Math.ceil(at.height),
    pixelRatio: RATIO,
    backgroundColor: background,
    cacheBust: false,
    style: {
      transform: `translate(${String(-at.x)}px, ${String(-at.y)}px)`,
      transition: "none",
      visibility: "visible",
      width: `${String(Math.ceil(at.width))}px`,
      height: `${String(Math.ceil(at.height))}px`,
    },
    filter: (n) => !(n instanceof Element) || !NOT_THE_MAP.some((c) => n.classList.contains(c)),
  });
}

/** The doc without what's only Anur's: its properties block and the marks at the end of headings. */
export function shareableMarkdown(markdown: string): string {
  return markdown
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .split("\n")
    .map((l) => {
      const h = /^(#{1,6}\s+)(.*)$/.exec(l);
      return h ? `${h[1] ?? ""}${splitMarks(h[2] ?? "").words}` : l;
    })
    .join("\n")
    .trim();
}

/** The doc's title: its first top heading, else the file's name. */
export function docTitle(markdown: string, fallback: string): string {
  return /^#\s+(.+)$/m.exec(shareableMarkdown(markdown))?.[1]?.trim() ?? fallback;
}

/** The doc as HTML, as a paste into Docs or Notion keeps it: headings, lists, links. */
export function docHtml(markdown: string): string {
  return marked.parse(shareableMarkdown(markdown), { async: false, gfm: true });
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A PDF's page: the map on the first page when there's a picture, then the doc's text. */
export function printable(title: string, markdown: string, picture: string | null): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { size: A4; margin: 18mm 16mm; }
@page map { size: A4 landscape; margin: 10mm; }
body { margin: 0; color: #1c1c1a; font: 11pt/1.6 Charter, "Iowan Old Style", Georgia, serif; }
.map { page: map; display: flex; align-items: center; justify-content: center; height: 188mm; break-after: page; }
.map img { width: 100%; height: 100%; object-fit: contain; }
.map img { max-width: 100%; max-height: 100%; }
h1, h2, h3 { line-height: 1.25; break-after: avoid; } h1 { font-size: 20pt; } h2 { font-size: 14pt; margin-top: 18pt; }
a { color: #2a5bd7; } ul, ol { padding-left: 18pt; } img { max-width: 100%; }
</style></head><body>${picture ? `<div class="map"><img src="${picture}" alt="${esc(title)}, the map"></div>` : ""}${docHtml(markdown)}</body></html>`;
}
