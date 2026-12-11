import { describe, expect, it } from "vitest";
import { carryWidths, mergeTableWidths, tableKey, type TableWidthsFile } from "./widths.ts";

const file = (dev: string, tables: TableWidthsFile["tables"]): TableWidthsFile =>
  ({ v: 1, dev, tables }) as TableWidthsFile;

describe("a table's column widths, kept beside the doc", () => {
  it("knows a table by its header row", () => {
    expect(tableKey(["Stage", " Who ", "Share"])).toBe("Stage | Who | Share");
    expect(tableKey(["Who", "Stage"])).not.toBe(tableKey(["Stage", "Who"]));
    expect(tableKey(Array<string>(200).fill("A long header")).length).toBe(400);
  });

  it("takes the newest widths on any device, and none once cleared", () => {
    const a = file("dev1", {
      "A | B": { at: "2026-12-10T10:00:00.000Z", widths: [100, 200] },
      "C | D": { at: "2026-12-10T10:00:00.000Z", widths: [80, 80] },
    });
    const b = file("dev2", {
      "A | B": { at: "2026-12-10T11:00:00.000Z", widths: [150, 150] },
      "C | D": { at: "2026-12-10T11:00:00.000Z", cleared: true },
    });
    expect(mergeTableWidths([a, b])).toEqual({ "A | B": [150, 150] });
    expect(mergeTableWidths([b, a])).toEqual({ "A | B": [150, 150] });
  });

  it("carries widths to where the columns went, a new column taking the usual one", () => {
    expect(carryWidths([100, 200, 300], [2, 0, 1], 120)).toEqual([300, 100, 200]);
    expect(carryWidths([100, 200], [0, null, 1], 120)).toEqual([100, 120, 200]);
    expect(carryWidths([100, 200, 300], [0, 2], 120)).toEqual([100, 300]);
  });
});
