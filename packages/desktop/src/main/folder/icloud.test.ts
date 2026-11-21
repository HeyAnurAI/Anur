import path from "node:path";
import { describe, expect, it } from "vitest";
import { inICloudGiven, syncedHomeFolders } from "./icloud.ts";

const home = "/Users/a";
const docs = path.join(home, "Documents");

describe("folders in iCloud Drive", () => {
  it("counts iCloud Drive's own folders, and Documents or Desktop when iCloud keeps them", () => {
    expect(
      inICloudGiven(`${home}/Library/Mobile Documents/iCloud~md~obsidian/Documents/V`, home, []),
    ).toBe(true);
    expect(inICloudGiven(`${docs}/AnurCore`, home, [docs])).toBe(true);
    expect(inICloudGiven(docs, home, [docs])).toBe(true);
  });

  it("leaves out Documents when iCloud doesn't keep it, and lookalike names", () => {
    expect(inICloudGiven(`${docs}/AnurCore`, home, [])).toBe(false);
    expect(inICloudGiven(`${home}/Documents2/AnurCore`, home, [docs])).toBe(false);
    expect(inICloudGiven(`${home}/workspace/AnurCore`, home, [docs])).toBe(false);
  });

  it("asks which of Desktop and Documents iCloud keeps, once per home", async () => {
    const asked: string[] = [];
    const kept = (dir: string) => {
      asked.push(dir);
      return Promise.resolve(dir.endsWith("Documents"));
    };
    const h = "/Users/b";
    const want = process.platform === "darwin" ? [path.join(h, "Documents")] : [];
    expect(await syncedHomeFolders(h, kept)).toEqual(want);
    expect(await syncedHomeFolders(h, kept)).toEqual(want);
    expect(asked.length).toBe(process.platform === "darwin" ? 2 : 0);
  });
});
