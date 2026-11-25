import { ensureSyntaxTree } from "@codemirror/language";
import { EditorSelection, type EditorState, type TransactionSpec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

/**
 * "-" typed on the line under a line of text starts a bullet, as the person
 * means, never a heading. In Markdown a line of text with "-" under it is a
 * heading (setext), so the text above would turn into one as the "-" or the
 * space after it is typed, on the page and in the outline, the map's boxes
 * included. A blank line goes in first: the text stays a paragraph and the
 * bullet starts under it.
 *
 * Returns the edit for `typed` ("-" or " ") at `at`, or null when it is plain typing.
 */
export function bulletUnderText(
  state: EditorState,
  at: number,
  typed: string,
): TransactionSpec | null {
  const line = state.doc.lineAt(at);
  if (line.number === 1 || at !== line.to) return null;
  // The "-" on an empty line, or the space right after a lone "-".
  const ok =
    typed === "-" ? /^ {0,3}$/.test(line.text) : typed === " " && /^ {0,3}-$/.test(line.text);
  if (!ok) return null;
  const after = state.update({ changes: { from: at, insert: typed } }).state;
  const tree = ensureSyntaxTree(after, line.to + 1, 200);
  if (!tree) return null;
  const dash = line.from + (line.text + typed).indexOf("-") + 1;
  for (
    let n: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(dash, -1);
    n;
    n = n.parent
  )
    if (n.name === "SetextHeading2")
      return {
        changes: [
          { from: line.from, insert: "\n" },
          { from: at, insert: typed },
        ],
        selection: EditorSelection.cursor(at + 1 + typed.length),
        userEvent: "input.type",
        scrollIntoView: true,
      };
  return null;
}

/** The editor's side: "-" typed under a line of text makes a bullet, not a heading. */
export const bulletUnderTextInput = EditorView.inputHandler.of((view, from, to, text) => {
  if ((text !== "-" && text !== " ") || from !== to) return false;
  const spec = bulletUnderText(view.state, from, text);
  if (!spec) return false;
  view.dispatch(spec);
  return true;
});
