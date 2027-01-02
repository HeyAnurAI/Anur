import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DocId } from "@anur/core";
import { describe, expect, it } from "vitest";
import { TableWidths } from "./table-widths.ts";

const DOC = DocId.parse("d1");
const tick = () => new Promise((r) => setTimeout(r, 5));
const make = async () => mkdtemp(path.join(tmpdir(), "anur-table-widths-"));

describe("how wide people dragged a table's columns", () => {
  it("is shared: each table takes the newest widths on any device", async () => {
    const folder = await make();
    const mine = new TableWidths(folder, "dev1");
    const theirs = new TableWidths(folder, "dev2");
    await mine.write(DOC, { "A | B": [100.4, 200], "C | D": [80, 80] });
    await tick();
    await theirs.write(DOC, { "A | B": [150, 150] });
    expect(await mine.read(DOC)).toEqual({ "A | B": [150, 150], "C | D": [80, 80] });
    const file = path.join(folder, ".anur", "docs", "d1", "layout", "dev1.tables.json");
    const kept = JSON.parse(await readFile(file, "utf8")) as { tables: Record<string, unknown> };
    expect(kept.tables["A | B"]).toMatchObject({ widths: [100, 200] });
  });

  it("clearing on one device puts the table back for everyone, until it is sized again", async () => {
    const folder = await make();
    const mine = new TableWidths(folder, "dev1");
    const theirs = new TableWidths(folder, "dev2");
    await theirs.write(DOC, { "A | B": [100, 200] });
    await tick();
    await mine.write(DOC, { "A | B": null });
    expect(await theirs.read(DOC)).toEqual({});
    await tick();
    await theirs.write(DOC, { "A | B": [90, 90] });
    expect(await mine.read(DOC)).toEqual({ "A | B": [90, 90] });
  });

  it("writes nothing for a name nobody kept, as a header being typed passes through", async () => {
    const folder = await make();
    const mine = new TableWidths(folder, "dev1");
    await mine.write(DOC, { "Stage | Who": [100, 200] });
    await mine.write(DOC, { "Stage | Who": null, "Stag | Who": null, "Stages | Who": [100, 200] });
    const file = path.join(folder, ".anur", "docs", "d1", "layout", "dev1.tables.json");
    const kept = JSON.parse(await readFile(file, "utf8")) as { tables: Record<string, unknown> };
    expect(Object.keys(kept.tables).sort()).toEqual(["Stage | Who", "Stages | Who"]);
    expect(await mine.read(DOC)).toEqual({ "Stages | Who": [100, 200] });
  });

  it("reads nothing from a folder with none", async () => {
    expect(await new TableWidths(await make(), "dev1").read(DOC)).toEqual({});
  });
});
