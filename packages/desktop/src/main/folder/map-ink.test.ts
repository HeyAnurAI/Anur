import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { DocId } from "@anur/core";
import { MapInk } from "./map-ink.ts";

const doc = "d0123456789abcdef0123456" as DocId;
const stroke = (id: string) => ({
  id,
  anchor: "s1",
  pts: [
    [0, 0],
    [5, 5],
  ] as [number, number][],
  color: "ink",
});

describe("pen strokes on the map", () => {
  it("keeps each device's strokes, and shows them all", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "anur-ink-"));
    await new MapInk(root, "mac-a").change(doc, [stroke("a1")], []);
    await new MapInk(root, "mac-b").change(doc, [stroke("b1")], []);
    const all = await new MapInk(root, "mac-a").read(doc);
    expect(all.map((s) => s.id).sort()).toEqual(["a1", "b1"]);
  });

  it("erases anyone's stroke without touching their file", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "anur-ink-"));
    await new MapInk(root, "mac-a").change(doc, [stroke("a1")], []);
    await new MapInk(root, "mac-b").change(doc, [stroke("b1")], ["a1"]);
    expect((await new MapInk(root, "mac-a").read(doc)).map((s) => s.id)).toEqual(["b1"]);
  });

  // Ink moved into the doc's layout folder, with its other looks (2026-12-10).
  it("still reads ink kept in its old place, and moves a device's own when it next draws", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "anur-ink-"));
    const before = path.join(root, ".anur", "docs", doc, "ink");
    mkdirSync(before, { recursive: true });
    const file = (id: string) => JSON.stringify({ strokes: [stroke(id)], erased: [] });
    writeFileSync(path.join(before, "mac-a.json"), file("a-old"));
    writeFileSync(path.join(before, "mac-b.json"), file("b-old"));
    const mine = new MapInk(root, "mac-a");
    expect((await mine.read(doc)).map((s) => s.id).sort()).toEqual(["a-old", "b-old"]);

    await mine.change(doc, [stroke("a-new")], []);
    expect((await mine.read(doc)).map((s) => s.id).sort()).toEqual(["a-new", "a-old", "b-old"]);
    // This Mac's file went to the layout folder; the other Mac's stays until it draws.
    expect(readdirSync(before)).toEqual(["mac-b.json"]);
    expect(existsSync(path.join(root, ".anur", "docs", doc, "layout", "mac-a.ink.json"))).toBe(
      true,
    );
  });
});
