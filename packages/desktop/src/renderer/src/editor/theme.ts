import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

/**
 * A selection's colour, see-through so it shows on a callout, a code block or
 * a table header as on plain text: a wash there is the selection's own colour.
 */
export const selection = {
  backgroundColor: "color-mix(in srgb, var(--accent) 24%, transparent) !important",
};

/**
 * The page's look, from brand/tokens.css: Charter for decided text, the
 * Markdown marks quiet so the words lead, one readable column.
 */
export const pageTheme = EditorView.theme({
  "&": { height: "100%", backgroundColor: "var(--sheet)", color: "var(--ink)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-doc)", fontSize: "16px", lineHeight: "1.6" },
  ".cm-content": {
    maxWidth: "var(--page-width)",
    margin: "0 auto",
    padding: "40px 32px 120px",
    caretColor: "var(--accent)",
  },
  ".cm-line": { padding: "0" },
  ".cm-cursor": { borderLeftColor: "var(--accent)" },
  // The insert menu ("/") and "[[" links: a quiet list in the UI face.
  ".cm-tooltip.cm-tooltip-autocomplete": {
    border: "1px solid var(--rule)",
    borderRadius: "8px",
    backgroundColor: "var(--sheet)",
    boxShadow: "var(--shadow)",
    padding: "4px",
    overflow: "hidden",
  },
  // As specific as CodeMirror's own rule, which sets a monospace face.
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    fontFamily: "var(--font-ui)",
    fontSize: "13px",
    maxHeight: "18em",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    display: "flex",
    alignItems: "baseline",
    gap: "12px",
    padding: "5px 10px !important",
    borderRadius: "5px",
    color: "var(--ink)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--accent-wash)",
    color: "var(--ink)",
  },
  ".cm-completionDetail": {
    marginLeft: "auto",
    fontStyle: "normal",
    color: "var(--graphite)",
  },
  ".cm-completionMatchedText": { textDecoration: "none", fontWeight: "650" },
  // A link's address, in a pop-up under the link (2.11).
  ".cm-tooltip.cm-lp-link-editor": {
    border: "1px solid var(--rule)",
    borderRadius: "8px",
    backgroundColor: "var(--sheet)",
    boxShadow: "var(--shadow)",
    padding: "6px",
  },
  ".cm-lp-link-editor input": {
    width: "320px",
    font: "13px var(--font-ui)",
    color: "var(--ink)",
    background: "var(--paper)",
    border: "1px solid var(--rule)",
    borderRadius: "5px",
    padding: "5px 8px",
    outline: "none",
  },
  ".cm-lp-link-editor input:focus": { borderColor: "var(--accent)" },
  // The bar over a selection (format-bar.ts), also in a table cell's own editor.
  ".cm-tooltip.cm-lp-format-bar": {
    display: "flex",
    alignItems: "center",
    gap: "1px",
    padding: "3px",
    border: "1px solid var(--rule)",
    borderRadius: "8px",
    backgroundColor: "var(--sheet)",
    boxShadow: "0 6px 18px var(--shadow)",
    fontFamily: "var(--font-ui)",
    lineHeight: "1",
  },
  // The selection is still being made: the bar comes when the mouse is let go.
  "&.cm-lp-selecting .cm-lp-format-bar, .cm-lp-selecting .cm-lp-format-bar": {
    visibility: "hidden",
  },
  ".cm-lp-format-button": {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "28px",
    height: "26px",
    padding: "0",
    border: "none",
    borderRadius: "5px",
    background: "transparent",
    color: "var(--ink2)",
    font: "600 13px var(--font-ui)",
    cursor: "pointer",
  },
  ".cm-lp-format-button:hover": { backgroundColor: "var(--hover)", color: "var(--ink)" },
  ".cm-lp-format-button[aria-pressed=true]": {
    backgroundColor: "var(--accent-wash)",
    color: "var(--ink)",
  },
  ".cm-lp-format-sep": {
    width: "1px",
    height: "16px",
    margin: "0 3px",
    backgroundColor: "var(--rule)",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": selection,
});

export const pageHighlight = syntaxHighlighting(
  HighlightStyle.define([
    // Levels 1–3 by size, wide apart as in Notion and Quip; 4–6 at text size, told
    // apart by weight, grey and italic as in Google Docs and Word (decisions.md).
    { tag: t.heading1, fontSize: "1.9em", fontWeight: "700", lineHeight: "1.2" },
    { tag: t.heading2, fontSize: "1.5em", fontWeight: "700", lineHeight: "1.25" },
    { tag: t.heading3, fontSize: "1.25em", fontWeight: "650", lineHeight: "1.3" },
    { tag: t.heading4, fontSize: "1em", fontWeight: "700" },
    { tag: t.heading5, fontSize: "1em", fontWeight: "650", color: "var(--graphite)" },
    {
      tag: t.heading6,
      fontSize: "1em",
      fontWeight: "500",
      fontStyle: "italic",
      color: "var(--graphite)",
    },
    { tag: t.processingInstruction, color: "var(--pencil)" },
    { tag: t.meta, color: "var(--graphite)" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strong, fontWeight: "700" },
    { tag: t.strikethrough, textDecoration: "line-through", color: "var(--graphite)" },
    { tag: [t.link, t.url], color: "var(--accent)" },
    { tag: t.labelName, color: "var(--accent)" },
    { tag: t.quote, color: "var(--ink2)" },
    {
      tag: t.monospace,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: "14.5px",
    },
    { tag: t.contentSeparator, color: "var(--pencil)" },
  ]),
);
