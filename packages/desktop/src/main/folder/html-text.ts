import { replaceTags, withoutComments, withoutElements } from "./html-strip.ts";

/**
 * The words a person reads on an HTML page, for search: its title and body
 * text, a line for each block, with its scripts, styles, comments and tags
 * left out. Not a parser: enough to find a page by what it says.
 */

const NAMED: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  rarr: "→",
  larr: "←",
  middot: "·",
  times: "×",
  copy: "©",
};

/** Tags that end a line of text; any other tag sits inside one. */
const BLOCK =
  /<\/?(?:address|article|aside|blockquote|br|dd|details|div|dl|dt|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|option|p|pre|section|summary|table|td|th|title|tr|ul)\b[^>]*>/gi;

const UNSAID = ["script", "style", "template", "noscript", "svg"];

export function htmlText(html: string): string {
  // What a page runs or styles itself with is not what it says.
  const shown = withoutElements(withoutComments(html), UNSAID);
  const said = replaceTags(replaceTags(shown, BLOCK, "\n"), /<[^>]*>/g, "").replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (whole, name: string) => {
      if (name.startsWith("#")) {
        const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
        return Number.isInteger(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : whole;
      }
      return NAMED[name.toLowerCase()] ?? whole;
    },
  );
  return said
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}
