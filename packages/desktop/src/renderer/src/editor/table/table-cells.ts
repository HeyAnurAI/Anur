import {
  type Table,
  cellText,
  deleteColumn,
  deleteRow,
  serializeTable,
  setCell,
  width,
} from "./table-model.ts";

/**
 * A block of a table's cells, picked by dragging across them or by Select
 * row or column: copied as a table, emptied, or its rows or columns deleted.
 * Rows and columns from `r0`, `c0` to `r1`, `c1`, both ends included.
 */
export type Cells = { r0: number; c0: number; r1: number; c1: number };

type At = { row: number; col: number };

export const cellsBetween = (a: At, b: At): Cells => ({
  r0: Math.min(a.row, b.row),
  c0: Math.min(a.col, b.col),
  r1: Math.max(a.row, b.row),
  c1: Math.max(a.col, b.col),
});

export const rowCells = (t: Table, row: number): Cells => ({
  r0: row,
  c0: 0,
  r1: row,
  c1: width(t) - 1,
});

export const columnCells = (t: Table, col: number): Cells => ({
  r0: 0,
  c0: col,
  r1: t.rows.length - 1,
  c1: col,
});

export const holds = (c: Cells, row: number, col: number) =>
  row >= c.r0 && row <= c.r1 && col >= c.c0 && col <= c.c1;

/** Whole rows, or whole columns, as the menu offers deleting them. */
export const wholeRows = (t: Table, c: Cells) => c.c0 === 0 && c.c1 === width(t) - 1;
export const wholeColumns = (t: Table, c: Cells) => c.r0 === 0 && c.r1 === t.rows.length - 1;

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The cells for the clipboard: a Markdown table, its first row as the header,
 * to paste into a doc; and an HTML table, which spreadsheets take as cells.
 */
export function copyOf(t: Table, c: Cells): { text: string; html: string } {
  const rows = t.rows
    .slice(c.r0, c.r1 + 1)
    .map((r) => ({ cells: r.cells.slice(c.c0, c.c1 + 1), original: null }));
  const text = serializeTable({ rows, align: t.align.slice(c.c0, c.c1 + 1), delimiter: null });
  const html = `<table>${rows
    .map((r) => `<tr>${r.cells.map((x) => `<td>${escapeHtml(cellText(x))}</td>`).join("")}</tr>`)
    .join("")}</table>`;
  return { text, html };
}

/** The cells emptied; the table keeps its shape. */
export function cleared(t: Table, c: Cells): Table {
  let out = t;
  for (let r = c.r0; r <= c.r1; r++)
    for (let col = c.c0; col <= c.c1; col++) out = setCell(out, r, col, "");
  return out;
}

/** The rows deleted, from the bottom up; the header stays. */
export function withoutRows(t: Table, c: Cells): Table {
  let out = t;
  for (let r = c.r1; r >= Math.max(c.r0, 1); r--) out = deleteRow(out, r);
  return out;
}

/** The columns deleted, from the right; one column always stays. */
export function withoutColumns(t: Table, c: Cells): Table {
  let out = t;
  for (let col = c.c1; col >= c.c0; col--) out = deleteColumn(out, col);
  return out;
}
