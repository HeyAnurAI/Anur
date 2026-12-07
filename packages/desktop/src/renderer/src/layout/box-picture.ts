/**
 * A box's picture on the map (36.4): the first image its own text embeds, as
 * Obsidian writes one (`![[launch-ad.png]]`) or as Markdown does
 * (`![ad](images/launch-ad.png)`). It shows as a thumbnail inside the box.
 */

const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

/** Every image a section's own text embeds, in order, as their targets. */
export function picturesIn(text: string): string[] {
  const embed =
    /!\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]|!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
  const out: string[] = [];
  for (const m of text.matchAll(embed)) {
    const target = (m[1] ?? m[2] ?? "").trim();
    if (IMAGE.test(target.split("?")[0] ?? "")) out.push(target);
  }
  return out;
}

/** The first image a section's own text embeds, the one its box shows; null when there's none. */
export const pictureIn = (text: string): string | null => picturesIn(text)[0] ?? null;

/** The thumbnail's size in a box, in the map's units. */
export const PICTURE = { w: 168, h: 96 } as const;
/** Room the thumbnail adds under a box's name: its height and the gap above it. */
export const PICTURE_ROOM = PICTURE.h + 8;

/** The embed written into a section for a picture kept under `name`. */
export const pictureEmbed = (name: string) => `![[${name}]]`;
