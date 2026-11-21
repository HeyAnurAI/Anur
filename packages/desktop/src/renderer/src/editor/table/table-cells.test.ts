import { describe, expect, it } from "vitest";
import {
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
import { parseTable, serializeTable } from "./table-model.ts";

const T = parseTable(`| Load | Rate | Note |
| --- | ---: | --- |
| Polls | 10 a second | most 304 |
| Submissions | 2M a day | few \\| servers |
| Lookups | 3,000 | <cache> |`);
if (!T) throw new Error("no table");
const t = T;

describe("a block of table cells", () => {
  it("spans from either corner, and holds the cells inside", () => {
    const c = cellsBetween({ row: 3, col: 2 }, { row: 1, col: 1 });
    expect(c).toEqual({ r0: 1, c0: 1, r1: 3, c1: 2 });
    expect(holds(c, 2, 1)).toBe(true);
    expect(holds(c, 2, 0)).toBe(false);
  });

  it("selects a whole row or column, and knows them as whole", () => {
    expect(rowCells(t, 2)).toEqual({ r0: 2, c0: 0, r1: 2, c1: 2 });
    expect(columnCells(t, 1)).toEqual({ r0: 0, c0: 1, r1: 3, c1: 1 });
    expect(wholeRows(t, rowCells(t, 2))).toBe(true);
    expect(wholeColumns(t, columnCells(t, 1))).toBe(true);
    expect(wholeRows(t, columnCells(t, 1))).toBe(false);
  });

  it("copies as a Markdown table with its alignment, and as an HTML table", () => {
    const { text, html } = copyOf(t, cellsBetween({ row: 1, col: 0 }, { row: 2, col: 1 }));
    expect(text).toBe("| Polls | 10 a second |\n| --- | ---: |\n| Submissions | 2M a day |");
    expect(html).toBe(
      "<table><tr><td>Polls</td><td>10 a second</td></tr><tr><td>Submissions</td><td>2M a day</td></tr></table>",
    );
    expect(copyOf(t, cellsBetween({ row: 2, col: 2 }, { row: 3, col: 2 })).html).toBe(
      "<table><tr><td>few | servers</td></tr><tr><td>&lt;cache&gt;</td></tr></table>",
    );
  });

  it("empties the cells, keeping the table's shape and the other rows' lines", () => {
    const out = serializeTable(cleared(t, cellsBetween({ row: 1, col: 1 }, { row: 2, col: 2 })));
    expect(out.split("\n")).toEqual([
      "| Load | Rate | Note |",
      "| --- | ---: | --- |",
      "| Polls |  |  |",
      "| Submissions |  |  |",
      "| Lookups | 3,000 | <cache> |",
    ]);
  });

  it("deletes the rows but never the header, and the columns but never the last", () => {
    expect(
      withoutRows(t, cellsBetween({ row: 0, col: 0 }, { row: 2, col: 2 })).rows.map(
        (r) => r.cells[0],
      ),
    ).toEqual(["Load", "Lookups"]);
    const one = withoutColumns(t, cellsBetween({ row: 0, col: 0 }, { row: 3, col: 2 }));
    expect(one.align).toHaveLength(1);
    expect(withoutColumns(t, columnCells(t, 1)).rows[0]?.cells).toEqual(["Load", "Note"]);
  });
});
