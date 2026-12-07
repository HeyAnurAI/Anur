import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ANUR_DIR, anurPaths, type DocId } from "@anur/core";
import { MapMarks } from "./map-marks.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const doc = "d1" as DocId;

const write = (folder: string, device: string, sections: object) => {
  const file = path.join(folder, ANUR_DIR, anurPaths.marks(doc, device));
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ v: 1, dev: device, sections }));
};

describe("marks kept in .anur before they moved into the headings", () => {
  it("reads every device's, the newest winning, and clears them all", async () => {
    const folder = mkdtempSync(path.join(os.tmpdir(), "anur-marks-"));
    dirs.push(folder);
    const at = (s: number) => new Date(Date.UTC(2026, 10, 1, 0, 0, s)).toISOString();
    write(folder, "dev1", {
      s1: { status: { at: at(1), value: "pending" }, owner: { at: at(1), value: "harshit" } },
    });
    write(folder, "dev2", { s1: { status: { at: at(2), value: "done" } } });
    const marks = new MapMarks(folder, "dev1");
    expect(await marks.read(doc)).toEqual({ s1: { status: "done", owner: "harshit" } });
    await marks.clear(doc);
    expect(await new MapMarks(folder, "dev2").read(doc)).toEqual({});
  });
});
