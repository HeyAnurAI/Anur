import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { forgetFolder, readRecent, rememberFolder } from "./recent.ts";

describe("recent folders", () => {
  it("forgets one folder and keeps the rest in order", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "recent-"));
    for (const f of ["/a", "/b", "/c"]) await rememberFolder(dir, f);
    await forgetFolder(dir, "/b");
    expect(await readRecent(dir)).toEqual(["/c", "/a"]);
  });

  it("leaves the file alone for a folder it doesn't have", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "recent-"));
    await rememberFolder(dir, "/a");
    const before = await readFile(path.join(dir, "recent-folders.json"), "utf8");
    await forgetFolder(dir, "/elsewhere");
    expect(await readFile(path.join(dir, "recent-folders.json"), "utf8")).toBe(before);
    expect(await readRecent(dir)).toEqual(["/a"]);
  });

  it("brings a forgotten folder back when it's opened again", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "recent-"));
    await rememberFolder(dir, "/a");
    await forgetFolder(dir, "/a");
    expect(await readRecent(dir)).toEqual([]);
    await rememberFolder(dir, "/a");
    expect(await readRecent(dir)).toEqual(["/a"]);
  });
});
