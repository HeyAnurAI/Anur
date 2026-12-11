import { changeMap, mapStep, redoStep as redo, undoStep as undo } from "../map-history.ts";
import { MAX_COLUMN, MIN_COLUMN, carryWidths, tableKey } from "@anur/core";
import { pagePath } from "../bases/base-widget.ts";
import { NEW_COLUMN, widthsOf } from "./table-widths.ts";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { type EditorView, type KeyBinding, WidgetType } from "@codemirror/view";
import { followLinkIn } from "../link-click.ts";
import { cellEditor, onEdgeLine, setCellEditorText } from "./cell-editor.ts";
import { renderInline } from "../live-preview/inline.ts";
import {
  type Align,
  type Table,
  cellRaw,
  cellText,
  columnsMoved,
  columnsWithOneAt,
  columnsWithout,
  deleteColumn,
  deleteRow,
  gapAt,
  insertColumn,
  insertRow,
  moveColumn,
  moveRow,
  placeFor,
  serializeTable,
  setAlign,
  setCell,
  width,
} from "./table-model.ts";
import { anur } from "../../bridge.ts";
import {
  type Cells,
  cellsBetween,
  cleared,
  columnCells,
  copyOf,
  holds,
  rowCells,
  wholeColumns,
  wholeRows,
  withoutColumns,
  withoutRows,
} from "./table-cells.ts";

/**
 * A table edited in place (task 2.9). Each cell is typed into directly, and
 * every edit rewrites only that table's Markdown as an editor transaction, so
 * Undo, autosave and the file all stay as they are for any other edit. A cell
 * never shows its Markdown: typed in, it is a small editor set up as the page
 * is (cell-editor.ts). A row or a column is moved by dragging its grip, and a
 * column is made wider or narrower by dragging its right edge: the widths are
 * kept beside the doc, never in its Markdown (table-widths.ts).
 */

/** Where a table sits in the doc, found from the editor's own parse. */
export function tableRange(state: EditorState, from: number): { from: number; to: number } | null {
  const tree = ensureSyntaxTree(state, from + 1, 200) ?? syntaxTree(state);
  for (let node = tree.resolveInner(from, 1); node.parent; node = node.parent) {
    if (node.name === "Table") return node.from === from ? { from, to: node.to } : null;
  }
  return null;
}

/** The cell being typed in, and its editor. */
type Editing = { cell: HTMLElement; editor: EditorView };
/** The table handlers edit, and the shape the DOM was drawn with, which can lag it. */
type Live = {
  table: Table;
  view: EditorView;
  drawn: { rows: number; cols: number };
  editing: Editing | null;
  /** The columns' widths as someone dragged them, or null: as wide as the text makes them. */
  widths: readonly number[] | null;
};
/** The table each widget's DOM shows now; handlers read it at event time. */
const live = new WeakMap<HTMLElement, Live>();

/** The cell to focus once a rebuilt table is drawn, after a row or column is added. */
let pendingFocus: { from: number; row: number; col: number } | null = null;

/** Focus a cell of the table that starts at `from` once it is drawn, as after inserting one. */
export function focusTableWhenDrawn(from: number, row = 0, col = 0) {
  pendingFocus = { from, row, col };
}

const cellsOf = (wrap: HTMLElement) => [...wrap.querySelectorAll<HTMLElement>("[data-row]")];

const cellAt = (wrap: HTMLElement, row: number, col: number) =>
  wrap.querySelector<HTMLElement>(`[data-row="${String(row)}"][data-col="${String(col)}"]`);

const position = (cell: HTMLElement) => ({
  row: Number(cell.dataset.row),
  col: Number(cell.dataset.col),
});

const headerOf = (t: Table) => t.rows[0]?.cells ?? [];

/** Draw the table at these widths, or as wide as its text makes it. */
function sizeTable(wrap: HTMLElement, widths: readonly number[] | null) {
  const table = wrap.querySelector("table");
  if (!table) return;
  const cols = [...table.querySelectorAll("col")];
  const sized = widths !== null && widths.length === cols.length;
  table.classList.toggle("cm-lp-sized", sized);
  table.style.width = sized ? `${String(widths.reduce((a, b) => a + b, 0))}px` : "";
  cols.forEach((col, i) => {
    col.style.width = sized ? `${String(widths[i] ?? NEW_COLUMN)}px` : "";
  });
}

/** Stop typing in the table's cell, which goes back to its text as drawn. */
function stopEdit(wrap: HTMLElement) {
  const state = live.get(wrap);
  const editing = state?.editing;
  if (!state || !editing) return;
  state.editing = null;
  const { row, col } = position(editing.cell);
  editing.editor.destroy();
  editing.cell.classList.remove("cm-lp-editing");
  showRendered(editing.cell, state.table.rows[row]?.cells[col] ?? "");
}

/**
 * Start typing in a cell, the caret at its end (or its start, or with all of
 * it selected); "press" leaves the caret to the mouse press that follows.
 */
function startEdit(
  wrap: HTMLElement,
  cell: HTMLElement,
  at: "start" | "end" | "all" | "press" = "end",
): EditorView | null {
  const state = live.get(wrap);
  if (!state || state.view.state.readOnly) return null;
  let editor = state.editing?.cell === cell ? state.editing.editor : null;
  if (!editor) {
    stopEdit(wrap);
    const { row, col } = position(cell);
    cell.replaceChildren();
    cell.classList.add("cm-lp-editing");
    editor = cellEditor({
      parent: cell,
      text: cellText(state.table.rows[row]?.cells[col] ?? ""),
      page: state.view,
      keys: cellKeys(wrap, cell),
      onChange: (text) => {
        const now = live.get(wrap)?.table;
        if (!now) return;
        const raw = cellRaw(text);
        cell.dataset.raw = raw;
        commit(wrap, setCell(now, row, col, raw), "input.type");
      },
      onBlur: (e, mine) => {
        // Another window in front: the caret is still here when this one is back.
        if (!document.hasFocus()) return;
        // The link's address pop-up belongs to the cell.
        if (e.relatedTarget instanceof Node && mine.dom.contains(e.relatedTarget)) return;
        if (live.get(wrap)?.editing?.editor === mine) stopEdit(wrap);
      },
    });
    state.editing = { cell, editor };
  }
  if (at === "press") return editor;
  const end = editor.state.doc.length;
  editor.focus();
  editor.dispatch({
    selection: at === "all" ? { anchor: 0, head: end } : { anchor: at === "start" ? 0 : end },
  });
  return editor;
}

/** The table's own keys in a cell: on to the next cell, a new row, out of the table. */
function cellKeys(wrap: HTMLElement, cell: HTMLElement): KeyBinding[] {
  const { row, col } = position(cell);
  const table = () => live.get(wrap)?.table;
  const go = (r: number, c: number) => {
    const target = cellAt(wrap, r, c);
    if (target) startEdit(wrap, target);
    return true;
  };
  const rowBelow = (t: Table, at: number, c: number) => {
    commit(wrap, insertRow(t, at), "input.table", { row: at, col: c });
    return true;
  };
  const page = () => live.get(wrap)?.view;
  const next = () => {
    const t = table();
    if (!t) return false;
    if (col < width(t) - 1) return go(row, col + 1);
    if (row < t.rows.length - 1) return go(row + 1, 0);
    return rowBelow(t, t.rows.length, 0);
  };
  const back = () => {
    const t = table();
    if (!t) return false;
    if (col > 0) return go(row, col - 1);
    if (row > 0) return go(row - 1, width(t) - 1);
    return true;
  };
  return [
    { key: "Tab", run: next, shift: back },
    {
      key: "Mod-Enter",
      run: () => {
        const t = table();
        return t ? rowBelow(t, row + 1, col) : false;
      },
    },
    {
      key: "Enter",
      run: () => {
        const t = table();
        if (!t) return false;
        return row < t.rows.length - 1 ? go(row + 1, col) : rowBelow(t, t.rows.length, col);
      },
    },
    {
      key: "ArrowUp",
      run: (editor) => {
        // Inside a cell of several lines, Up and Down move the caret first.
        if (!onEdgeLine(editor, false)) return false;
        if (row > 0) return go(row - 1, col);
        leave(wrap, "before");
        return true;
      },
    },
    {
      key: "ArrowDown",
      run: (editor) => {
        const t = table();
        if (!t || !onEdgeLine(editor, true)) return false;
        if (row < t.rows.length - 1) return go(row + 1, col);
        leave(wrap, "after");
        return true;
      },
    },
    {
      key: "Escape",
      run: () => {
        leave(wrap, "after");
        return true;
      },
    },
    {
      key: "Mod-z",
      run: () => {
        const v = page();
        if (v) undo(v);
        return true;
      },
    },
    {
      key: "Mod-y",
      mac: "Mod-Shift-z",
      run: () => {
        const v = page();
        if (v) redo(v);
        return true;
      },
    },
  ];
}

/** Draw a cell's Markdown rendered, as it reads when not being typed in. */
function showRendered(cell: HTMLElement, raw: string) {
  cell.dataset.raw = raw;
  cell.replaceChildren(renderInline(raw));
}

export class TableWidget extends WidgetType {
  constructor(
    readonly table: Table,
    /** Its columns' widths as dragged, or null. */
    readonly widths: readonly number[] | null = null,
    /** Whether its columns can be dragged wider: on a page, which keeps the widths. */
    readonly resizable = false,
  ) {
    super();
  }

  override eq(other: TableWidget) {
    return (
      serializeTable(other.table) === serializeTable(this.table) &&
      (other.widths?.join() ?? "") === (this.widths?.join() ?? "") &&
      other.resizable === this.resizable
    );
  }

  get header() {
    return this.table.rows[0]?.cells ?? [];
  }

  get rows() {
    return this.table.rows.slice(1).map((r) => r.cells);
  }

  get align() {
    return this.table.align;
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-lp-table-wrap";
    wrap.contentEditable = "false";
    const table = document.createElement("table");
    table.className = "cm-lp-table";
    const group = document.createElement("colgroup");
    for (let c = 0; c < width(this.table); c++) group.append(document.createElement("col"));
    table.append(group);
    this.table.rows.forEach((row, r) => {
      const tr = document.createElement("tr");
      row.cells.forEach((raw, c) => {
        const cell = document.createElement(r === 0 ? "th" : "td");
        cell.dataset.row = String(r);
        cell.dataset.col = String(c);
        const a = this.table.align[c];
        if (a) cell.style.textAlign = a;
        showRendered(cell, raw);
        tr.append(cell);
      });
      (r === 0 ? table.createTHead() : (table.tBodies[0] ?? table.createTBody())).append(tr);
    });
    const grip = (axis: "row" | "col") => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `cm-lp-grip cm-lp-grip-${axis}`;
      button.title = axis === "row" ? "Drag to move the row" : "Drag to move the column";
      button.setAttribute("aria-label", axis === "row" ? "Move row" : "Move column");
      button.hidden = true;
      return button;
    };
    const rowGrip = grip("row");
    const colGrip = grip("col");
    // Where a dragged row or column will land.
    const drop = document.createElement("div");
    drop.className = "cm-lp-drop";
    drop.hidden = true;
    // The right edge of the column under the pointer, to drag it wider or narrower.
    const resizer = document.createElement("div");
    resizer.className = "cm-lp-col-resize";
    resizer.title = "Drag to resize the column";
    resizer.hidden = true;
    wrap.append(table, rowGrip, colGrip, drop, resizer);
    live.set(wrap, {
      table: this.table,
      view,
      drawn: { rows: this.table.rows.length, cols: width(this.table) },
      editing: null,
      widths: this.widths,
    });
    sizeTable(wrap, this.widths);
    if (!view.state.readOnly)
      wire(wrap, view, { rowGrip, colGrip, drop, resizer: this.resizable ? resizer : null });

    const pending = pendingFocus;
    if (pending) {
      requestAnimationFrame(() => {
        if (pendingFocus !== pending || !wrap.isConnected) return;
        if (view.posAtDOM(wrap) !== pending.from) return;
        pendingFocus = null;
        const cell = cellAt(wrap, pending.row, pending.col);
        if (cell) startEdit(wrap, cell);
      });
    }
    return wrap;
  }

  /** The cell being typed in goes with its table. */
  override destroy(dom: HTMLElement) {
    const state = live.get(dom);
    if (!state?.editing) return;
    state.editing.editor.destroy();
    state.editing = null;
  }

  /** Same rows and columns: patch the cells in place, so the cell being typed in keeps its caret. */
  override updateDOM(dom: HTMLElement, view: EditorView) {
    const state = live.get(dom);
    if (!state) return false;
    const sameShape =
      state.drawn.rows === this.table.rows.length && state.drawn.cols === width(this.table);
    if (!sameShape) return false;
    state.table = this.table;
    state.view = view;
    state.widths = this.widths;
    sizeTable(dom, this.widths);
    for (const cell of cellsOf(dom)) {
      const { row, col } = position(cell);
      const raw = this.table.rows[row]?.cells[col] ?? "";
      const a = this.table.align[col];
      cell.style.textAlign = a ?? "";
      if (cell === state.editing?.cell) {
        // The file trims a cell's edges, so a space just typed at the end
        // isn't a difference: rewrite only when the words themselves differ.
        const editor = state.editing.editor;
        if (cellRaw(editor.state.doc.toString()).trim() !== raw) {
          cell.dataset.raw = raw;
          setCellEditorText(editor, cellText(raw));
        }
      } else if (cell.dataset.raw !== raw) showRendered(cell, raw);
    }
    return true;
  }

  override ignoreEvent() {
    return true;
  }
}

/**
 * Write a changed table into the doc as one transaction. `from` says which
 * column each column was, when columns were added, deleted or moved.
 */
function commit(
  wrap: HTMLElement,
  next: Table,
  userEvent: string,
  focus?: { row: number; col: number },
  from?: readonly (number | null)[],
) {
  const state = live.get(wrap);
  if (!state) return;
  const { view } = state;
  const range = tableRange(view.state, view.posAtDOM(wrap));
  if (!range) return;
  const before = state.table;
  state.table = next;
  if (focus) pendingFocus = { from: range.from, ...focus };
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: serializeTable(next) },
    effects: widthsCarried(view, before, next, from),
    userEvent,
  });
  // Same shape: the DOM was patched in place, so focus the cell now.
  if (focus && wrap.isConnected) {
    const cell = cellAt(wrap, focus.row, focus.col);
    if (cell) {
      pendingFocus = null;
      startEdit(wrap, cell);
    }
  }
}

/**
 * A sized table is known by its header row, so a change to that row (a header
 * retyped, a column added, deleted or moved) takes the widths along to the
 * table's new name, in the same step as the edit: ⌘Z takes both back.
 */
function widthsCarried(
  view: EditorView,
  before: Table,
  next: Table,
  from?: readonly (number | null)[],
) {
  const [was, now] = [tableKey(headerOf(before)), tableKey(headerOf(next))];
  const had = widthsOf(view.state, was);
  if (!had || had.length !== width(before) || was === now) return [];
  const columns = from ?? (width(next) === width(before) ? before.align.map((_, i) => i) : null);
  if (!columns) return [];
  const there = widthsOf(view.state, now);
  return [
    mapStep.of({
      kind: "widths",
      path: view.state.facet(pagePath),
      before: { [was]: had, [now]: there },
      after: { [was]: null, [now]: carryWidths(had, columns, NEW_COLUMN) },
    }),
  ];
}

/** Put the page's cursor just before or after the table, and give it focus. */
function leave(wrap: HTMLElement, where: "before" | "after") {
  const state = live.get(wrap);
  if (!state) return;
  const { view } = state;
  const range = tableRange(view.state, view.posAtDOM(wrap));
  if (!range) return;
  const doc = view.state.doc;
  const anchor =
    where === "before" ? Math.max(0, range.from - 1) : Math.min(doc.length, range.to + 1);
  view.focus();
  view.dispatch({ selection: { anchor }, scrollIntoView: true });
}

type Action =
  | "row-above"
  | "row-below"
  | "col-left"
  | "col-right"
  | "align-left"
  | "align-center"
  | "align-right"
  | "row-up"
  | "row-down"
  | "col-to-left"
  | "col-to-right"
  | "delete-row"
  | "delete-col"
  | "delete-table";

function apply(wrap: HTMLElement, action: Action, row: number, col: number) {
  const state = live.get(wrap);
  if (!state) return;
  const t = state.table;
  const aligned = (a: Align) => {
    commit(wrap, setAlign(t, col, a), "input.table");
  };
  switch (action) {
    case "row-above":
      commit(wrap, insertRow(t, row), "input.table", { row: Math.max(row, 1), col });
      return;
    case "row-below":
      commit(wrap, insertRow(t, row + 1), "input.table", { row: row + 1, col });
      return;
    case "col-left":
      commit(
        wrap,
        insertColumn(t, col),
        "input.table",
        { row, col },
        columnsWithOneAt(width(t), col),
      );
      return;
    case "col-right":
      commit(
        wrap,
        insertColumn(t, col + 1),
        "input.table",
        { row, col: col + 1 },
        columnsWithOneAt(width(t), col + 1),
      );
      return;
    case "align-left":
      aligned("left");
      return;
    case "align-center":
      aligned("center");
      return;
    case "align-right":
      aligned("right");
      return;
    case "row-up":
      commit(wrap, moveRow(t, row, row - 1), "move.table", { row: row - 1, col });
      return;
    case "row-down":
      commit(wrap, moveRow(t, row, row + 1), "move.table", { row: row + 1, col });
      return;
    case "col-to-left":
      commit(
        wrap,
        moveColumn(t, col, col - 1),
        "move.table",
        { row, col: col - 1 },
        columnsMoved(width(t), col, col - 1),
      );
      return;
    case "col-to-right":
      commit(
        wrap,
        moveColumn(t, col, col + 1),
        "move.table",
        { row, col: col + 1 },
        columnsMoved(width(t), col, col + 1),
      );
      return;
    case "delete-row":
      commit(wrap, deleteRow(t, row), "delete.table", {
        row: Math.min(row, t.rows.length - 2),
        col,
      });
      return;
    case "delete-col":
      commit(
        wrap,
        deleteColumn(t, col),
        "delete.table",
        { row, col: Math.max(0, Math.min(col, width(t) - 2)) },
        columnsWithout(width(t), col),
      );
      return;
    case "delete-table": {
      const { view } = state;
      const range = tableRange(view.state, view.posAtDOM(wrap));
      if (!range) return;
      view.focus();
      view.dispatch({
        changes: { from: range.from, to: range.to, insert: "" },
        selection: { anchor: range.from },
        userEvent: "delete.table",
      });
      return;
    }
  }
}

type Parts = {
  /** Null where widths aren't kept, so there is nothing to drag. */
  resizer: HTMLElement | null;
  rowGrip: HTMLElement;
  colGrip: HTMLElement;
  drop: HTMLElement;
};

/** A row or column being dragged by its grip, and the gap it is over. */
type Drag = {
  axis: "row" | "col";
  from: number;
  gap: number | null;
  x: number;
  y: number;
  moved: boolean;
};

function wire(wrap: HTMLElement, view: EditorView, parts: Parts) {
  const { rowGrip, colGrip, drop, resizer } = parts;
  const current = () => live.get(wrap)?.table;
  const editingCell = () => live.get(wrap)?.editing?.cell ?? null;

  // Cells picked by dragging across them, or by Select row or column: the
  // table, not a cell, has focus, so keys act on the block.
  let picked: Cells | null = null;
  wrap.tabIndex = -1;
  const paint = () => {
    wrap.classList.toggle("picking", picked !== null);
    for (const cell of cellsOf(wrap)) {
      const { row, col } = position(cell);
      cell.classList.toggle("cm-lp-picked", picked !== null && holds(picked, row, col));
    }
  };
  const pick = (cells: Cells | null) => {
    picked = cells;
    if (cells) {
      stopEdit(wrap);
      window.getSelection()?.removeAllRanges();
      if (document.activeElement !== wrap) wrap.focus({ preventScroll: true });
    }
    paint();
  };
  const copyPicked = () => {
    const t = current();
    if (!picked || !t) return;
    void anur.call("clipboard:write", copyOf(t, picked));
  };
  const clearPicked = () => {
    const t = current();
    if (!picked || !t) return;
    commit(wrap, cleared(t, picked), "delete.table");
    paint();
  };

  // A link in a cell that isn't being typed in is followed. A press anywhere
  // else in a cell starts typing there; a drag into another cell picks the
  // cells between.
  let from: { row: number; col: number } | null = null;
  let replaying = false;
  wrap.addEventListener("mousedown", (e) => {
    if (replaying) return;
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-row]");
    const editing = editingCell();
    if (cell && cell !== editing && followLinkIn(view, e, null)) return;
    if (e.button !== 0 || !cell) return;
    if (picked) pick(null);
    from = position(cell);
    // The cell being typed in takes the press itself.
    if (cell === editing) return;
    e.preventDefault();
    const editor = startEdit(wrap, cell, "press");
    if (!editor) return;
    // The cell's editor is made by this press, so it is given the same press: the
    // caret lands under the pointer, and a drag or a second click selects as on the page.
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const into = under && editor.contentDOM.contains(under) ? under : editor.contentDOM;
    replaying = true;
    try {
      into.dispatchEvent(
        new MouseEvent("mousedown", {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX: e.clientX,
          clientY: e.clientY,
          button: 0,
          buttons: 1,
          detail: e.detail,
          shiftKey: e.shiftKey,
        }),
      );
    } finally {
      replaying = false;
    }
    if (!editor.hasFocus) editor.focus();
  });
  wrap.addEventListener("mousemove", (e) => {
    if (!from || (e.buttons & 1) === 0) {
      from = null;
      return;
    }
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-row]");
    if (!cell) return;
    const here = position(cell);
    if (!picked && here.row === from.row && here.col === from.col) return;
    e.preventDefault();
    pick(cellsBetween(from, here));
  });
  window.addEventListener("mouseup", () => {
    from = null;
  });
  wrap.addEventListener("focusout", (e) => {
    if (e.target === wrap && !wrap.contains(e.relatedTarget as Node | null)) pick(null);
  });
  wrap.addEventListener("keydown", (e) => {
    if (!picked || e.target !== wrap) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (e.key === "Escape") pick(null);
    else if (e.key === "Backspace" || e.key === "Delete") clearPicked();
    else if (mod && key === "c") copyPicked();
    else if (mod && key === "x") {
      copyPicked();
      clearPicked();
    } else if (mod && key === "z") (e.shiftKey ? redo : undo)(view);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });

  wrap.addEventListener("contextmenu", (e) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-row]");
    const t = current();
    if (!cell || !t) return;
    e.preventDefault();
    const { row, col } = position(cell);
    const a = t.align[col];
    const block = picked && holds(picked, row, col) ? picked : null;
    const several = (n: number) => (n > 1 ? "s" : "");
    void anur
      .call("menu:popup", {
        items: [
          ...(block
            ? [
                { id: "copy-cells", label: "Copy" },
                { id: "clear-cells", label: "Clear cells" },
                { separator: true as const },
              ]
            : []),
          { id: "select-row", label: "Select row" },
          { id: "select-col", label: "Select column" },
          { separator: true },
          { id: "row-above", label: "Insert row above", enabled: row > 0 },
          { id: "row-below", label: "Insert row below" },
          { id: "col-left", label: "Insert column left" },
          { id: "col-right", label: "Insert column right" },
          { separator: true },
          { id: "row-up", label: "Move row up", enabled: row > 1 },
          { id: "row-down", label: "Move row down", enabled: row > 0 && row < t.rows.length - 1 },
          { id: "col-to-left", label: "Move column left", enabled: col > 0 },
          { id: "col-to-right", label: "Move column right", enabled: col < width(t) - 1 },
          { separator: true },
          { id: "align-left", label: "Align column left", checked: a === "left" },
          { id: "align-center", label: "Align column centre", checked: a === "center" },
          { id: "align-right", label: "Align column right", checked: a === "right" },
          { separator: true },
          ...(block && wholeRows(t, block)
            ? [
                {
                  id: "delete-rows",
                  label: `Delete row${several(block.r1 - Math.max(block.r0, 1) + 1)}`,
                  enabled: block.r1 > 0,
                },
              ]
            : [{ id: "delete-row", label: "Delete row", enabled: row > 0 }]),
          ...(block && wholeColumns(t, block)
            ? [
                {
                  id: "delete-cols",
                  label: `Delete column${several(block.c1 - block.c0 + 1)}`,
                  enabled: width(t) > block.c1 - block.c0 + 1,
                },
              ]
            : [{ id: "delete-col", label: "Delete column", enabled: width(t) > 1 }]),
          { id: "delete-table", label: "Delete table" },
        ],
      })
      .then(({ id }) => {
        const now = current();
        if (id === "select-row" && now) pick(rowCells(now, row));
        else if (id === "select-col" && now) pick(columnCells(now, col));
        else if (id === "copy-cells") copyPicked();
        else if (id === "clear-cells") clearPicked();
        else if (id === "delete-rows" && block && now) {
          pick(null);
          commit(wrap, withoutRows(now, block), "delete.table");
        } else if (id === "delete-cols" && block && now) {
          pick(null);
          commit(
            wrap,
            withoutColumns(now, block),
            "delete.table",
            undefined,
            columnsWithout(width(now), block.c0, block.c1),
          );
        } else if (id) apply(wrap, id as Action, row, col);
      });
  });

  // On the row and the column under the pointer: a grip to drag them by. The
  // header row stays first, so it has no grip. A row or a column is added from
  // the right-click menu, or by Tab or Enter at the table's end (Harshit,
  // 2026-12-10: the + buttons that sat here were one more thing on the table).
  let hover = { row: 0, col: 0 };
  let drag: Drag | null = null;
  const tableEl = () => wrap.querySelector("table");
  wrap.addEventListener("mousemove", (e) => {
    if (drag) return;
    const target = e.target as HTMLElement;
    if (target.classList.contains("cm-lp-grip")) return;
    nearEdge(e);
    const cell = target.closest<HTMLElement>("[data-row]");
    if (!cell) return;
    hover = position(cell);
    const tr = cell.parentElement;
    const header = cellAt(wrap, 0, hover.col);
    const table = tableEl();
    const t = current();
    if (!tr || !header || !table || !t) return;
    const rowTop = table.offsetTop + tr.offsetTop;
    const colLeft = table.offsetLeft + header.offsetLeft;
    rowGrip.hidden = hover.row === 0 || t.rows.length < 3;
    rowGrip.style.top = `${String(rowTop + tr.offsetHeight / 2 - 8)}px`;
    colGrip.hidden = width(t) < 2;
    colGrip.style.left = `${String(colLeft + header.offsetWidth / 2 - 8)}px`;
  });
  const hideHandles = () => {
    for (const el of [rowGrip, colGrip]) el.hidden = true;
    if (resizer && !sizing) resizer.hidden = true;
  };

  // A column's right edge, under the pointer, drags it wider or narrower. Every
  // column takes the width it has when the drag starts, so only the dragged one
  // changes and the table grows or shrinks with it, as in a doc editor. A
  // double-click on an edge lets the text set the widths again.
  let sizing: { col: number; x: number; start: number[]; now: number[] } | null = null;
  let edge = -1;
  const headers = () => {
    const t = current();
    return t ? t.align.flatMap((_, i) => cellAt(wrap, 0, i) ?? []) : [];
  };
  const placeResizer = (col: number) => {
    const table = tableEl();
    const header = cellAt(wrap, 0, col);
    if (!resizer || !table || !header) return;
    edge = col;
    resizer.hidden = false;
    resizer.style.left = `${String(table.offsetLeft + header.offsetLeft + header.offsetWidth - 5)}px`;
    resizer.style.top = `${String(table.offsetTop)}px`;
    resizer.style.height = `${String(table.offsetHeight)}px`;
  };
  function nearEdge(e: MouseEvent) {
    if (!resizer || sizing || e.target === resizer) return;
    const table = tableEl()?.getBoundingClientRect();
    const col = headers().findIndex(
      (h) => Math.abs(h.getBoundingClientRect().right - e.clientX) <= 5,
    );
    if (!table || col < 0 || e.clientY < table.top || e.clientY > table.bottom) {
      resizer.hidden = true;
      return;
    }
    placeResizer(col);
  }
  const endSizing = (keep: boolean) => {
    const s = sizing;
    const state = live.get(wrap);
    if (!s || !state || !resizer) return;
    sizing = null;
    resizer.classList.remove("cm-lp-sizing");
    window.removeEventListener("keydown", cancelSizing, true);
    const next = s.now.map((w) => Math.round(w));
    const t = current();
    if (!keep || !t || next.join() === (state.widths ?? s.start.map(Math.round)).join()) {
      sizeTable(wrap, state.widths);
      placeResizer(s.col);
      return;
    }
    const key = tableKey(headerOf(t));
    changeMap(view, {
      kind: "widths",
      path: view.state.facet(pagePath),
      before: { [key]: state.widths },
      after: { [key]: next },
    });
    placeResizer(s.col);
  };
  function cancelSizing(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    endSizing(false);
  }
  if (resizer) {
    resizer.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || edge < 0) return;
      e.preventDefault();
      if (picked) pick(null);
      stopEdit(wrap);
      resizer.setPointerCapture(e.pointerId);
      const start = headers().map((h) => h.getBoundingClientRect().width);
      sizing = { col: edge, x: e.clientX, start, now: start };
      resizer.classList.add("cm-lp-sizing");
      window.addEventListener("keydown", cancelSizing, true);
    });
    resizer.addEventListener("pointermove", (e) => {
      if (!sizing) return;
      const { col, x, start } = sizing;
      const wide = Math.min(MAX_COLUMN, Math.max(MIN_COLUMN, (start[col] ?? 0) + e.clientX - x));
      sizing.now = start.map((w, i) =>
        i === col ? wide : Math.min(MAX_COLUMN, Math.max(MIN_COLUMN, w)),
      );
      sizeTable(wrap, sizing.now);
      placeResizer(col);
    });
    resizer.addEventListener("pointerup", () => {
      endSizing(true);
    });
    resizer.addEventListener("pointercancel", () => {
      endSizing(false);
    });
    resizer.addEventListener("dblclick", () => {
      const state = live.get(wrap);
      const t = current();
      if (!state?.widths || !t) return;
      const key = tableKey(headerOf(t));
      changeMap(view, {
        kind: "widths",
        path: view.state.facet(pagePath),
        before: { [key]: state.widths },
        after: { [key]: null },
      });
    });
  }
  wrap.addEventListener("mouseleave", () => {
    if (!drag) hideHandles();
  });
  /** Where each gap between the rows (or columns) is on screen, the first before row 1 (or column 0). */
  const gaps = (axis: "row" | "col"): number[] => {
    const t = current();
    if (!t) return [];
    const boxes =
      axis === "row"
        ? t.rows.slice(1).map((_, i) => cellAt(wrap, i + 1, 0)?.parentElement)
        : t.align.map((_, i) => cellAt(wrap, 0, i));
    const rects = boxes.flatMap((el) => (el ? [el.getBoundingClientRect()] : []));
    const last = rects.at(-1);
    if (!last) return [];
    return axis === "row"
      ? [...rects.map((r) => r.top), last.bottom]
      : [...rects.map((r) => r.left), last.right];
  };
  const showDrop = (d: Drag) => {
    const table = tableEl();
    const edges = gaps(d.axis);
    // Rows count from 1, under the header.
    const first = d.axis === "row" ? 1 : 0;
    const edge = d.gap === null ? undefined : edges[d.gap - first];
    if (!table || edge === undefined || d.gap === null || placeFor(d.from, d.gap) === null) {
      drop.hidden = true;
      return;
    }
    const box = wrap.getBoundingClientRect();
    drop.hidden = false;
    if (d.axis === "row") {
      drop.style.top = `${String(edge - box.top + wrap.scrollTop - 1)}px`;
      drop.style.left = `${String(table.offsetLeft)}px`;
      drop.style.width = `${String(table.offsetWidth)}px`;
      drop.style.height = "2px";
    } else {
      drop.style.left = `${String(edge - box.left + wrap.scrollLeft - 1)}px`;
      drop.style.top = `${String(table.offsetTop)}px`;
      drop.style.height = `${String(table.offsetHeight)}px`;
      drop.style.width = "2px";
    }
  };
  const endDrag = (done: boolean) => {
    const d = drag;
    if (!d) return;
    drag = null;
    drop.hidden = true;
    wrap.classList.remove("cm-lp-moving");
    window.removeEventListener("keydown", cancelOnEscape, true);
    const t = current();
    const to = done && d.moved && d.gap !== null ? placeFor(d.from, d.gap) : null;
    if (!t || to === null) return;
    const next = d.axis === "row" ? moveRow(t, d.from, to) : moveColumn(t, d.from, to);
    if (next === t) return;
    commit(
      wrap,
      next,
      "move.table",
      undefined,
      d.axis === "col" ? columnsMoved(width(t), d.from, to) : undefined,
    );
    // What was moved stays picked, where it now is.
    pick(d.axis === "row" ? rowCells(next, to) : columnCells(next, to));
    hideHandles();
  };
  const cancelOnEscape = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    endDrag(false);
  };
  for (const [grip, axis] of [
    [rowGrip, "row"],
    [colGrip, "col"],
  ] as const) {
    grip.addEventListener("pointerdown", (e) => {
      const t = current();
      if (e.button !== 0 || !t) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      const at = axis === "row" ? hover.row : hover.col;
      drag = { axis, from: at, gap: null, x: e.clientX, y: e.clientY, moved: false };
      // A press alone picks the row or column, as its menu's Select does.
      pick(axis === "row" ? rowCells(t, at) : columnCells(t, at));
      window.addEventListener("keydown", cancelOnEscape, true);
    });
    grip.addEventListener("pointermove", (e) => {
      if (!drag) return;
      // A few pixels of slack, so a press that shakes isn't a move.
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.moved = true;
      wrap.classList.add("cm-lp-moving");
      const nearest = gapAt(gaps(axis), axis === "row" ? e.clientY : e.clientX);
      drag.gap = nearest + (axis === "row" ? 1 : 0);
      showDrop(drag);
    });
    grip.addEventListener("pointerup", () => {
      endDrag(true);
    });
    grip.addEventListener("pointercancel", () => {
      endDrag(false);
    });
  }
}
