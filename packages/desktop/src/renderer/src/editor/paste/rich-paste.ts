import { syntaxTree } from "@codemirror/language";
import { type EditorState, Prec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { markdownFromClipboard } from "./html-to-markdown.ts";

/**
 * A paste from a doc editor or a web page keeps its formatting: the
 * clipboard's HTML goes in as Markdown (html-to-markdown.ts), through the
 * same paste guard as any pasted Markdown. Paste and Match Style (⇧⌘V) gives
 * the page only the plain text, so it pastes plain, as everywhere on a Mac.
 */

const CODE = new Set(["FencedCode", "CodeBlock", "InlineCode"]);

/** Inside code, a paste is the characters copied, never Markdown for them. */
function inCode(state: EditorState, pos: number): boolean {
  for (let n = syntaxTree(state).resolveInner(pos, -1); n.parent; n = n.parent) {
    if (CODE.has(n.name)) return true;
  }
  return false;
}

const onlyPictures = (markdown: string) =>
  markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trim() === "";

/**
 * The Markdown to paste at the cursor for this clipboard, or null to leave
 * the paste to the plain text or to a copied picture's own file.
 */
export function richPasteFor(
  state: EditorState,
  clip: { html: string; plain: string; files: number },
): string | null {
  if (state.readOnly || clip.html === "") return null;
  if (inCode(state, state.selection.main.head)) return null;
  const markdown = markdownFromClipboard(clip.html, clip.plain);
  if (markdown === null) return null;
  // A picture copied in a browser comes as its file and as HTML naming it: the file is kept (2.27).
  if (clip.files > 0 && onlyPictures(markdown)) return null;
  return markdown;
}

export const richPaste = Prec.high(
  EditorView.domEventHandlers({
    paste(e, view) {
      const data = e.clipboardData;
      if (!data) return false;
      const markdown = richPasteFor(view.state, {
        html: data.getData("text/html"),
        plain: data.getData("text/plain"),
        files: data.files.length,
      });
      if (markdown === null) return false;
      e.preventDefault();
      view.dispatch(view.state.replaceSelection(markdown), {
        userEvent: "input.paste",
        scrollIntoView: true,
      });
      return true;
    },
  }),
);
