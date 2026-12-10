import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fitted, readOpenWindows, saveOpenWindows } from "./open-windows.ts";

const dir = () => mkdtemp(path.join(tmpdir(), "anur-open-windows-"));
const bounds = { x: 15, y: 33, width: 1440, height: 849 };

describe("the windows open at the last quit", () => {
  it("keeps that a window filled its screen, beside the size it goes back to", async () => {
    const d = await dir();
    await saveOpenWindows(d, [
      { folder: "/a", bounds, filling: "maximized" },
      { folder: "/b", bounds, filling: "fullscreen" },
      { folder: "/c", bounds },
    ]);
    expect(await readOpenWindows(d)).toEqual([
      { folder: "/a", bounds, filling: "maximized" },
      { folder: "/b", bounds, filling: "fullscreen" },
      { folder: "/c", bounds },
    ]);
    // One that didn't fill its screen says nothing of it.
    const kept = JSON.parse(await readFile(path.join(d, "open-windows.json"), "utf8")) as {
      windows: Record<string, unknown>[];
    };
    expect(kept.windows[2]).not.toHaveProperty("filling");
  });

  it("reads a file written before filling was kept", async () => {
    const d = await dir();
    await writeFile(
      path.join(d, "open-windows.json"),
      JSON.stringify({ windows: [{ folder: "/a", bounds }] }),
    );
    expect(await readOpenWindows(d)).toEqual([{ folder: "/a", bounds }]);
  });

  it("opens nothing from a file it can't read", async () => {
    const d = await dir();
    await writeFile(
      path.join(d, "open-windows.json"),
      JSON.stringify({ windows: [{ folder: "/a", bounds, filling: "sideways" }] }),
    );
    expect(await readOpenWindows(d)).toEqual([]);
  });
});

describe("a remembered window on the screen it opens on", () => {
  const area = { x: 0, y: 33, width: 1470, height: 849 };

  it("is made the screen's size when it was bigger, and moved inside", () => {
    // Found 2026-12-10: 1667 wide and 197 off the left of a 1470 screen.
    expect(fitted({ x: -197, y: 33, width: 1667, height: 849 }, area)).toEqual(area);
    expect(fitted({ x: 300, y: 500, width: 1000, height: 1200 }, area)).toEqual({
      x: 300,
      y: 33,
      width: 1000,
      height: 849,
    });
  });

  it("is left alone when it fits, even partly off the side", () => {
    const off = { x: -200, y: 90, width: 1000, height: 700 };
    expect(fitted(off, area)).toBe(off);
    expect(fitted(area, area)).toBe(area);
  });
});
