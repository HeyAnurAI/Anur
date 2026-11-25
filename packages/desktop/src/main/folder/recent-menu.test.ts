import { describe, expect, it } from "vitest";
import { recentRows } from "./recent-menu.ts";

describe("File → Open Recent", () => {
  it("names each space, latest first", () => {
    expect(recentRows(["/a/Docs", "/b/Notes"]).map((r) => r.label)).toEqual(["Docs", "Notes"]);
  });

  it("tells two spaces of the same name apart by the folder above", () => {
    expect(recentRows(["/work/Docs", "/home/Docs", "/x/Notes"]).map((r) => r.label)).toEqual([
      "Docs (work)",
      "Docs (home)",
      "Notes",
    ]);
  });

  it("keeps the latest ten", () => {
    const many = Array.from({ length: 14 }, (_, i) => `/s/Space ${String(i)}`);
    expect(recentRows(many).at(-1)?.path).toBe("/s/Space 9");
  });
});
