import { defaultKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { Annotation, EditorState, type Extension, Prec } from "@codemirror/state";
import { EditorView, type KeyBinding, keymap } from "@codemirror/view";
import { markdownExtensions } from "@anur/core";
import { pagePath } from "../bases/base-widget.ts";
import { insertLink, toggleMark } from "../commands.ts";
import { cellFormatBar, formatBarOn } from "../format-bar.ts";
import { linkClicks, linkOpener } from "../link-click.ts";
import { editLink, linkEditor } from "../link-editor.ts";
import { knownDocs, livePreview } from "../live-preview/live-preview.ts";
import { richPasteFor } from "../paste/rich-paste.ts";
import { pageHighlight } from "../theme.ts";

/**
 * A table cell being typed in: a small editor of its own, set up as the page
 * is, so bold stays bold and a link stays a link while it is edited, and ⌘B,
 * ⌘I and ⌘K work as they do on the page. Its text is one line of inline
 * Markdown; the table writes each change into the doc.
 */

/** Marks an edit that came from the table (an undo on the page), so it isn't written back. */
const fromTable = Annotation.define<boolean>();

/** A cell holds a line of text: "# " or "- " at its start is those characters, never a heading or a list. */
const BLOCKS = [
  "ATXHeading",
  "SetextHeading",
  "Blockquote",
  "BulletList",
  "OrderedList",
  "FencedCode",
  "IndentedCode",
  "HorizontalRule",
  "HTMLBlock",
  "LinkReference",
];

/** A cell is one line in the file: a pasted line break becomes a space. */
const oneLine = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.newDoc.lines === 1) return tr;
  const changes = [];
  for (let n = 1; n < tr.newDoc.lines; n++) {
    const at = tr.newDoc.line(n).to;
    changes.push({ from: at, to: at + 1, insert: " " });
  }
  return [tr, { changes, sequential: true }];
});

/**
 * Formatting from a doc editor pastes into a cell when it fits on its one
 * line; several lines go in as their words, with a space where each line ended.
 */
const cellPaste = EditorView.domEventHandlers({
  paste(e, view) {
    const data = e.clipboardData;
    if (!data) return false;
    const plain = data.getData("text/plain");
    const markdown = richPasteFor(view.state, {
      html: data.getData("text/html"),
      plain,
      files: data.files.length,
    });
    const text = markdown !== null && !markdown.includes("\n") ? markdown : plain;
    if (markdown === null && !/[\r\n]/.test(plain)) return false;
    e.preventDefault();
    view.dispatch(view.state.replaceSelection(text.replace(/\s*[\r\n]+\s*/g, " ")), {
      userEvent: "input.paste",
    });
    return true;
  },
});

const cellTheme = EditorView.theme({
  "&": { backgroundColor: "transparent", color: "inherit" },
  "&.cm-focused": { outline: "none" },
});

export function cellEditor(o: {
  parent: HTMLElement;
  text: string;
  /** The page the table is on: its path, its docs and how it opens a link. */
  page: EditorView;
  /** The table's own keys (Tab, Enter, the arrows at an edge), ahead of the editor's. */
  keys: readonly KeyBinding[];
  onChange: (text: string) => void;
  onBlur: (e: FocusEvent, editor: EditorView) => void;
}): EditorView {
  const page = o.page.state;
  const open = page.facet(linkOpener);
  const known = page.facet(knownDocs);
  const extensions: Extension[] = [
    // First, so it runs after the edit guard has reshaped a paste.
    Prec.highest(oneLine),
    Prec.highest(keymap.of([...o.keys])),
    keymap.of([
      { key: "Mod-k", run: editLink },
      { key: "Mod-b", run: toggleMark("**") },
      { key: "Mod-i", run: toggleMark("*") },
      { key: "Mod-Shift-x", run: toggleMark("~~") },
      { key: "Mod-k", run: insertLink },
      ...defaultKeymap,
    ]),
    markdown({ extensions: [markdownExtensions, { remove: BLOCKS }], addKeymap: false }),
    pageHighlight,
    livePreview,
    linkEditor,
    cellPaste,
    ...(page.facet(formatBarOn) ? [cellFormatBar] : []),
    ...(open ? [linkClicks(open)] : []),
    ...(known ? [knownDocs.of(known)] : []),
    pagePath.of(page.facet(pagePath)),
    EditorView.lineWrapping,
    cellTheme,
    EditorView.contentAttributes.of({ spellcheck: "true" }),
    EditorView.domEventHandlers({
      blur(e, editor) {
        o.onBlur(e, editor);
      },
    }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged && !u.transactions.some((tr) => tr.annotation(fromTable)))
        o.onChange(u.state.doc.toString());
    }),
  ];
  return new EditorView({
    parent: o.parent,
    state: EditorState.create({ doc: o.text, extensions }),
  });
}

/** Show the cell's text as the doc now has it, as after an undo on the page. */
export function setCellEditorText(editor: EditorView, text: string) {
  editor.dispatch({
    changes: { from: 0, to: editor.state.doc.length, insert: text },
    selection: { anchor: text.length },
    annotations: fromTable.of(true),
  });
}

/** Whether the caret is on the cell's first (or last) line as drawn, so Up (or Down) leaves the cell. */
export function onEdgeLine(editor: EditorView, last: boolean): boolean {
  const here = editor.coordsAtPos(editor.state.selection.main.head);
  const edge = editor.coordsAtPos(last ? editor.state.doc.length : 0);
  return !here || !edge || Math.abs(here.top - edge.top) < 2;
}
