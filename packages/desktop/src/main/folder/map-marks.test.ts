import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { DocId } from "@anur/core";
import { MapMarks } from "./map-marks.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const doc = "d1" as DocId;

describe("map marks on disk", () => {
  it("keeps each device's marks in its own file, the newest winning for everyone", async () => {
    const folder = mkdtempSync(path.join(os.tmpdir(), "anur-marks-"));
    dirs.push(folder);
    const mine = new MapMarks(folder, "dev1");
    const theirs = new MapMarks(folder, "dev2");
    await mine.set(doc, "s1", { status: "pending", owner: "harshit" });
    await new Promise((r) => setTimeout(r, 5));
    await theirs.set(doc, "s1", { status: "done" });
    expect(await mine.read(doc)).toEqual({ s1: { status: "done", owner: "harshit" } });
    await mine.set(doc, "s1", { owner: null });
    expect(await theirs.read(doc)).toEqual({ s1: { status: "done" } });
  });
});
