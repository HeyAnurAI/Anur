import { describe, expect, it } from "vitest";
import {
  blankTable,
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
  parseTable,
  placeFor,
  serializeTable,
  setAlign,
  setCell,
  type Table,
} from "./table-model.ts";

const SOURCE = [
  "| Stage    | Who        | Share |",
  "| :------- | :--------- | ----: |",
  "| Internal | Tally team |    1% |",
  "| Beta     | **50**     |   10% |",
].join("\n");

const table = () => parseTable(SOURCE) as Table;

describe("a Markdown table", () => {
  it("reads cells and alignment", () => {
    const t = table();
    expect(t.rows.map((r) => r.cells)).toEqual([
      ["Stage", "Who", "Share"],
      ["Internal", "Tally team", "1%"],
      ["Beta", "**50**", "10%"],
    ]);
    expect(t.align).toEqual(["left", "left", "right"]);
  });

  it("comes back unchanged when nothing is edited", () => {
    expect(serializeTable(table())).toBe(SOURCE);
  });

  it("rewrites only the row whose cell changed", () => {
    const out = serializeTable(setCell(table(), 1, 1, "Ops")).split("\n");
    expect(out[2]).toBe("| Internal | Ops | 1% |");
    expect(out.filter((l, i) => l !== SOURCE.split("\n")[i])).toHaveLength(1);
  });

  it("inserts and deletes rows, never the header", () => {
    const added = insertRow(table(), 2);
    expect(serializeTable(added).split("\n")[3]).toBe("|  |  |  |");
    expect(deleteRow(table(), 0)).toEqual(table());
    expect(serializeTable(deleteRow(table(), 1))).not.toContain("Internal");
    expect(insertRow(table(), 0).rows[0]?.cells[0]).toBe("Stage");
  });

  it("inserts and deletes columns, keeping alignment in step", () => {
    const t = insertColumn(table(), 1);
    expect(t.align).toEqual(["left", null, "left", "right"]);
    expect(serializeTable(t).split("\n").slice(0, 2)).toEqual([
      "| Stage |  | Who | Share |",
      "| :--- | --- | :--- | ---: |",
    ]);
    expect(deleteColumn(t, 1)).toMatchObject({ align: ["left", "left", "right"] });
    const one = parseTable("| a |\n| - |") as Table;
    expect(deleteColumn(one, 0)).toBe(one);
  });

  it("sets a column's alignment in the delimiter row", () => {
    const out = serializeTable(setAlign(table(), 0, "center")).split("\n")[1];
    expect(out).toBe("| :---: | :--- | ---: |");
  });

  it("pads short rows and trims long ones to the header's width", () => {
    const t = parseTable("| a | b |\n| - | - |\n| 1 |\n| 1 | 2 | 3 |") as Table;
    expect(t.rows.map((r) => r.cells)).toEqual([
      ["a", "b"],
      ["1", ""],
      ["1", "2"],
    ]);
  });

  it("escapes a typed pipe, and shows an escaped one plainly", () => {
    expect(cellRaw("a | b")).toBe("a \\| b");
    expect(cellRaw("a \\| b")).toBe("a \\| b");
    expect(cellRaw("||")).toBe("\\|\\|");
    expect(cellText("a \\| b")).toBe("a | b");
    expect(cellRaw("two\nlines")).toBe("two lines");
  });

  it("makes a blank table to insert", () => {
    expect(blankTable(2, 1)).toBe("| Column 1 | Column 2 |\n| --- | --- |\n|  |  |");
  });
});

describe("moving a row or a column", () => {
  it("moves a row and leaves every line as it was written", () => {
    expect(serializeTable(moveRow(table(), 2, 1))).toBe(
      [
        "| Stage    | Who        | Share |",
        "| :------- | :--------- | ----: |",
        "| Beta     | **50**     |   10% |",
        "| Internal | Tally team |    1% |",
      ].join("\n"),
    );
  });

  it("never moves the header, or a row to where the header is", () => {
    const t = table();
    expect(moveRow(t, 0, 1)).toBe(t);
    expect(moveRow(t, 1, 0)).toBe(t);
    expect(moveRow(t, 1, 1)).toBe(t);
    expect(moveRow(t, 1, 3)).toBe(t);
  });

  it("moves a column with its alignment", () => {
    const t = moveColumn(table(), 2, 0);
    expect(t.rows.map((r) => r.cells)).toEqual([
      ["Share", "Stage", "Who"],
      ["1%", "Internal", "Tally team"],
      ["10%", "Beta", "**50**"],
    ]);
    expect(t.align).toEqual(["right", "left", "left"]);
    expect(serializeTable(t).split("\n")[1]).toBe("| ---: | :--- | :--- |");
    expect(moveColumn(table(), 0, 3)).toEqual(table());
  });

  it("moving there and back gives the same table", () => {
    const there = moveColumn(table(), 0, 2);
    expect(moveColumn(there, 2, 0).rows.map((r) => r.cells)).toEqual(
      table().rows.map((r) => r.cells),
    );
    expect(serializeTable(moveRow(moveRow(table(), 1, 2), 2, 1))).toBe(SOURCE);
  });

  it("finds the gap nearest the pointer", () => {
    const edges = [10, 40, 70, 100];
    expect(gapAt(edges, -5)).toBe(0);
    expect(gapAt(edges, 24)).toBe(0);
    expect(gapAt(edges, 26)).toBe(1);
    expect(gapAt(edges, 69)).toBe(2);
    expect(gapAt(edges, 500)).toBe(3);
  });

  it("knows a drop beside itself is no move", () => {
    expect(placeFor(2, 2)).toBeNull();
    expect(placeFor(2, 3)).toBeNull();
    expect(placeFor(2, 0)).toBe(0);
    expect(placeFor(2, 1)).toBe(1);
    expect(placeFor(2, 4)).toBe(3);
  });

  it("says which column each column was, for a sized table's widths to follow", () => {
    expect(columnsWithOneAt(3, 1)).toEqual([0, null, 1, 2]);
    expect(columnsWithOneAt(2, 2)).toEqual([0, 1, null]);
    expect(columnsWithout(4, 1)).toEqual([0, 2, 3]);
    expect(columnsWithout(4, 1, 2)).toEqual([0, 3]);
    expect(columnsMoved(3, 2, 0)).toEqual([2, 0, 1]);
    expect(columnsMoved(3, 0, 2)).toEqual([1, 2, 0]);
  });
});
