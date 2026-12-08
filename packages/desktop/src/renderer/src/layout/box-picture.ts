/**
 * A box's picture on the map (36.4): the first image, drawing or diagram its
 * own text holds. An image or drawing as Obsidian embeds one (`![[launch-ad.png]]`,
 * `![[Flow.excalidraw.md]]`) or as Markdown does (`![ad](images/launch-ad.png)`);
 * a diagram as a ```mermaid block. It shows as a thumbnail inside the box.
 */

const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const DRAWING = /\.excalidraw(\.md)?$/i;
const EMBED =
  /!\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]|!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const MERMAID = /^ {0,3}(`{3,}|~{3,})\s*mermaid[^\n]*\n([\s\S]*?)^ {0,3}\1\s*$/gm;

/** What a box can show: an image or drawing it embeds, or a diagram written in it. */
export type BoxVisual =
  | { kind: "image"; target: string }
  | { kind: "drawing"; target: string }
  | { kind: "diagram"; source: string };

/** Every image, drawing and diagram a section's own text holds, in the order they come. */
export function visualsIn(text: string): BoxVisual[] {
  const found: { at: number; v: BoxVisual }[] = [];
  const blocks: [number, number][] = [];
  for (const m of text.matchAll(MERMAID)) {
    blocks.push([m.index, m.index + m[0].length]);
    const source = m[2]?.trim();
    if (source) found.push({ at: m.index, v: { kind: "diagram", source } });
  }
  for (const m of text.matchAll(EMBED)) {
    const target = (m[1] ?? m[2] ?? "").trim();
    const bare = target.split("?")[0] ?? "";
    // Written inside a diagram's source, it's the diagram's text, not a picture.
    if (blocks.some(([from, to]) => m.index > from && m.index < to)) continue;
    if (IMAGE.test(bare)) found.push({ at: m.index, v: { kind: "image", target } });
    else if (DRAWING.test(bare)) found.push({ at: m.index, v: { kind: "drawing", target } });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.v);
}

/** Every image a section's own text embeds, in order, as their targets. */
export const picturesIn = (text: string): string[] =>
  visualsIn(text).flatMap((v) => (v.kind === "image" ? [v.target] : []));

/** The first image a section's own text embeds, the one its box shows; null when there's none. */
export const pictureIn = (text: string): string | null => picturesIn(text)[0] ?? null;

/** The thumbnail's size in a box, in the map's units. */
export const PICTURE = { w: 168, h: 96 } as const;
/** Room the thumbnail adds under a box's name: its height and the gap above it. */
export const PICTURE_ROOM = PICTURE.h + 8;

/** The embed written into a section for a picture kept under `name`. */
export const pictureEmbed = (name: string) => `![[${name}]]`;
