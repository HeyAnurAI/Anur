import type { InlineContext, MarkdownConfig } from "@lezer/markdown";
import { styleTags, tags } from "@lezer/highlight";

/**
 * Obsidian's inline Markdown beyond GitHub's, read by the parser like any
 * other syntax, so the page, the map and every reader of a doc agree on it:
 *
 * - `==highlight==`, as GitHub's `~~strike~~` is read;
 * - `#tag`, after a space or at the line's start, not only digits;
 * - `%%comment%%` in a line (a block of them is in obsidian-blocks.ts);
 * - `$math$`, with no space just inside either `$` and no digit after the
 *   closing one, so "$5 and $10" stays text, as Obsidian has it;
 * - `[^1]`, a footnote's mark in the text.
 */

const EQ = 61; // =
const HASH = 35; // #
const PERCENT = 37; // %
const DOLLAR = 36; // $
const OPEN = 91; // [
const CARET = 94; // ^

const space = (c: number) => c === -1 || c === 32 || c === 9 || c === 10;
const HighlightDelim = { resolve: "Highlight", mark: "HighlightMark" };
const TAG = /^#(?![\d/]+(?![\p{L}\p{N}_/-]))[\p{L}\p{N}_/-]+/u;

/** The `$` that closes math opened at `open`, or -1. */
function mathClose(cx: InlineContext, open: number): number {
  for (let i = open + 1; i < cx.end; i++) {
    const c = cx.char(i);
    if (c === 92)
      i++; // \ escapes the next
    // A line break, or code starting, ends the search: code is read first.
    else if (c === 10 || c === 96) return -1;
    else if (c === DOLLAR) {
      if (space(cx.char(i - 1)) || i === open + 1) return -1;
      const after = cx.char(i + 1);
      return after >= 48 && after <= 57 ? -1 : i;
    }
  }
  return -1;
}

export const ObsidianInline: MarkdownConfig = {
  defineNodes: [
    "Highlight",
    "HighlightMark",
    "Hashtag",
    "HiddenComment",
    "HiddenCommentMark",
    "InlineMath",
    "MathMark",
    "FootnoteRef",
    "FootnoteMark",
    "FootnoteLabel",
  ],
  props: [
    styleTags({
      Highlight: tags.special(tags.content),
      "HighlightMark HiddenCommentMark MathMark FootnoteMark": tags.processingInstruction,
      Hashtag: tags.labelName,
      HiddenComment: tags.comment,
      InlineMath: tags.special(tags.string),
      FootnoteLabel: tags.labelName,
    }),
  ],
  parseInline: [
    {
      name: "HiddenComment",
      before: "Emphasis",
      parse(cx, next, pos) {
        if (next !== PERCENT || cx.char(pos + 1) !== PERCENT) return -1;
        const close = cx.slice(pos + 2, cx.end).indexOf("%%");
        if (close < 0) return -1;
        const end = pos + 2 + close + 2;
        return cx.addElement(
          cx.elt("HiddenComment", pos, end, [
            cx.elt("HiddenCommentMark", pos, pos + 2),
            cx.elt("HiddenCommentMark", end - 2, end),
          ]),
        );
      },
    },
    {
      name: "Highlight",
      before: "Emphasis",
      parse(cx, next, pos) {
        if (next !== EQ || cx.char(pos + 1) !== EQ) return -1;
        if (cx.char(pos - 1) === EQ || cx.char(pos + 2) === EQ) return -1;
        return cx.addDelimiter(
          HighlightDelim,
          pos,
          pos + 2,
          !space(cx.char(pos + 2)),
          !space(cx.char(pos - 1)),
        );
      },
    },
    {
      name: "Hashtag",
      before: "Emphasis",
      parse(cx, next, pos) {
        if (next !== HASH || !space(cx.char(pos - 1))) return -1;
        const m = TAG.exec(cx.slice(pos, cx.end));
        return m ? cx.addElement(cx.elt("Hashtag", pos, pos + m[0].length)) : -1;
      },
    },
    {
      name: "InlineMath",
      before: "Emphasis",
      parse(cx, next, pos) {
        if (next !== DOLLAR || cx.char(pos + 1) === DOLLAR || cx.char(pos - 1) === DOLLAR)
          return -1;
        if (space(cx.char(pos + 1))) return -1;
        const close = mathClose(cx, pos);
        if (close < 0) return -1;
        return cx.addElement(
          cx.elt("InlineMath", pos, close + 1, [
            cx.elt("MathMark", pos, pos + 1),
            cx.elt("MathMark", close, close + 1),
          ]),
        );
      },
    },
    {
      name: "FootnoteRef",
      before: "Link",
      parse(cx, next, pos) {
        if (next !== OPEN || cx.char(pos + 1) !== CARET) return -1;
        const m = /^\[\^([^\]\s]+)\]/.exec(cx.slice(pos, cx.end));
        if (!m) return -1;
        const end = pos + m[0].length;
        return cx.addElement(
          cx.elt("FootnoteRef", pos, end, [
            cx.elt("FootnoteMark", pos, pos + 2),
            cx.elt("FootnoteLabel", pos + 2, end - 1),
            cx.elt("FootnoteMark", end - 1, end),
          ]),
        );
      },
    },
  ],
};
