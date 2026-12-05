import type { BlockContext, BlockParser, Line, MarkdownConfig } from "@lezer/markdown";
import { styleTags, tags } from "@lezer/highlight";
import { inputOf } from "./frontmatter.ts";

/**
 * Obsidian's blocks beyond GitHub's, read by the parser:
 *
 * - `$$` math: from a line starting `$$` to the line ending `$$`, or `$$x$$` on one line;
 * - `%%` comments the same way, hidden when read;
 * - `[^1]: text`, a footnote's text.
 *
 * An opening `$$` or `%%` with no closing line is plain text, so it never swallows the doc.
 */

/** A block from a line opening with `fence` to the line closing it. */
function fenced(node: string, mark: string, fence: string): BlockParser {
  return {
    name: node,
    before: "FencedCode",
    parse(cx: BlockContext, line: Line) {
      const own = line.text.slice(line.pos).trimEnd();
      if (!own.startsWith(fence)) return false;
      const start = cx.lineStart + line.pos;
      const n = fence.length;
      // "$$x$$" on its own line.
      if (own.length > 2 * n && own.endsWith(fence) && own.indexOf(fence, n) === own.length - n) {
        const end = start + own.length;
        cx.nextLine();
        cx.addElement(
          cx.elt(node, start, end, [cx.elt(mark, start, start + n), cx.elt(mark, end - n, end)]),
        );
        return true;
      }
      if (own !== fence) return false;
      // Look ahead for the closing line before consuming anything.
      const input = inputOf(cx);
      const text = input.read(cx.lineStart, input.length);
      let at = text.indexOf("\n") + 1;
      let closeFrom = -1;
      let closeTo = -1;
      while (at > 0 && at < text.length) {
        const nl = text.indexOf("\n", at);
        const ln = text.slice(at, nl < 0 ? text.length : nl).trimEnd();
        if (ln.endsWith(fence)) {
          closeFrom = cx.lineStart + at + ln.length - n;
          closeTo = cx.lineStart + at + ln.length;
          break;
        }
        if (nl < 0) break;
        at = nl + 1;
      }
      if (closeFrom < 0) return false;
      while (cx.lineStart + line.text.length < closeTo) if (!cx.nextLine()) break;
      cx.nextLine();
      cx.addElement(
        cx.elt(node, start, closeTo, [
          cx.elt(mark, start, start + n),
          cx.elt(mark, closeFrom, closeTo),
        ]),
      );
      return true;
    },
  };
}

const FOOTNOTE = /^\[\^([^\]\s]+)\]:[ \t]?/;

export const ObsidianBlocks: MarkdownConfig = {
  defineNodes: [
    { name: "MathBlock", block: true },
    { name: "HiddenCommentBlock", block: true },
    { name: "FootnoteDefinition", block: true },
    "FootnoteDefinitionMark",
  ],
  props: [
    styleTags({
      MathBlock: tags.special(tags.string),
      HiddenCommentBlock: tags.comment,
      FootnoteDefinitionMark: tags.labelName,
    }),
  ],
  parseBlock: [
    fenced("MathBlock", "MathMark", "$$"),
    fenced("HiddenCommentBlock", "HiddenCommentMark", "%%"),
    {
      name: "FootnoteDefinition",
      before: "LinkReference",
      parse(cx, line) {
        const own = line.text.slice(line.pos);
        const m = FOOTNOTE.exec(own);
        if (!m) return false;
        const start = cx.lineStart + line.pos;
        const end = cx.lineStart + line.text.length;
        cx.nextLine();
        cx.addElement(
          cx.elt("FootnoteDefinition", start, end, [
            cx.elt("FootnoteDefinitionMark", start, start + m[0].length),
          ]),
        );
        return true;
      },
    },
  ],
};
