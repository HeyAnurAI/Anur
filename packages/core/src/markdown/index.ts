import { GFM, parser as commonmark, type MarkdownExtension } from "@lezer/markdown";
import { ConflictMarkers } from "./conflicts.ts";
import { Frontmatter } from "./frontmatter.ts";
import { ObsidianBlocks } from "./obsidian-blocks.ts";
import { ObsidianInline } from "./obsidian-inline.ts";
import { WikiLinks } from "./wikilink.ts";

/**
 * The one Markdown configuration Anur uses everywhere: GitHub-flavoured
 * Markdown, Obsidian wiki links, frontmatter, and Obsidian's highlights,
 * tags, comments, math and footnotes. The editor passes
 * `markdownExtensions` to CodeMirror's `markdown()`, and everything else
 * parses with `markdownParser`, so the page and the index always agree on
 * sections (Architecture, Stack).
 */
export const markdownExtensions: MarkdownExtension = [
  GFM,
  Frontmatter,
  ConflictMarkers,
  WikiLinks,
  ObsidianInline,
  ObsidianBlocks,
];

export const markdownParser = commonmark.configure(markdownExtensions);

export { readWikiLink, type WikiLink } from "./wikilink.ts";
export { conflictsIn, resolution, type Conflict } from "./conflicts.ts";
