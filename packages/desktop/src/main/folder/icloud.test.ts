import path from "node:path";
import { describe, expect, it } from "vitest";
import { inICloud, inICloudGiven, onSyncedHome } from "./icloud.ts";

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

  it("asks about Desktop or Documents only for a space inside it, once each", async () => {
    const asked: string[] = [];
    const kept = (dir: string) => {
      asked.push(dir);
      return Promise.resolve(dir.endsWith("Documents"));
    };
    const h = "/Users/c";
    const mac = process.platform === "darwin";
    const heard: string[][] = [];
    onSyncedHome((s) => heard.push(s));
    // A space elsewhere: macOS is asked about neither folder.
    expect(await inICloud(`${h}/workspace/Party`, h, kept)).toBe(false);
    expect(asked).toEqual([]);
    expect(await inICloud(`${h}/Documents/Party`, h, kept)).toBe(mac);
    expect(await inICloud(`${h}/Documents/Other`, h, kept)).toBe(mac);
    expect(await inICloud(`${h}/Desktop/Notes`, h, kept)).toBe(false);
    expect(asked).toEqual(mac ? [`${h}/Documents`, `${h}/Desktop`] : []);
    expect(heard.at(-1)).toEqual(mac ? [`${h}/Documents`] : []);
  });
});
