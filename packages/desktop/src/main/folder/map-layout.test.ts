import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DocId } from "@anur/core";
import { describe, expect, it } from "vitest";
import { MapLayouts } from "./map-layout.ts";

const DOC = DocId.parse("d1");

describe("where people moved boxes on a map", () => {
  it("is shared: each box takes the newest move on any device", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "anur-offsets-"));
    const mine = new MapLayouts(folder, "dev1");
    const theirs = new MapLayouts(folder, "dev2");
    await mine.write(DOC, { a: { x: 10, y: 0 }, b: { x: 0, y: 5 } });
    await new Promise((r) => setTimeout(r, 5));
    await theirs.write(DOC, { a: { x: -30, y: 4 } });
    expect(await mine.read(DOC)).toEqual({ a: { x: -30, y: 4 }, b: { x: 0, y: 5 } });
  });

  it("Tidy on one device puts boxes back for everyone, until someone moves one again", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "anur-offsets-"));
    const mine = new MapLayouts(folder, "dev1");
    const theirs = new MapLayouts(folder, "dev2");
    await theirs.write(DOC, { a: { x: 10, y: 0 }, b: { x: 3, y: 3 } });
    await new Promise((r) => setTimeout(r, 5));
    await mine.write(DOC, { a: null, b: null });
    expect(await theirs.read(DOC)).toEqual({});
    await new Promise((r) => setTimeout(r, 5));
    await theirs.write(DOC, { b: { x: 1, y: 1 } });
    expect(await mine.read(DOC)).toEqual({ b: { x: 1, y: 1 } });
  });

  it("drops the places kept before offsets, which this layout can't read", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "anur-offsets-"));
    const dir = path.join(folder, ".anur", "docs", "d1", "layout");
    await mkdir(dir, { recursive: true });
    await writeFile(
      path.join(dir, "dev9.json"),
      JSON.stringify({ positions: { a: { x: 900, y: 9 } } }),
    );
    const mine = new MapLayouts(folder, "dev1");
    expect(await mine.read(DOC)).toEqual({});
    await mine.write(DOC, { a: { x: 1, y: 2 } });
    expect(await readdir(dir)).toEqual(["dev1.offsets.json"]);
  });

  // Box places share the layout folder with the doc's other looks (2026-12-10).
  it("leaves the folder's other looks alone when boxes move", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "anur-offsets-"));
    const dir = path.join(folder, ".anur", "docs", "d1", "layout");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "dev1.ink.json"), "{}");
    await writeFile(path.join(dir, "dev1.tables.json"), "{}");
    await new MapLayouts(folder, "dev1").write(DOC, { a: { x: 1, y: 2 } });
    expect((await readdir(dir)).sort()).toEqual([
      "dev1.ink.json",
      "dev1.offsets.json",
      "dev1.tables.json",
    ]);
  });
});
