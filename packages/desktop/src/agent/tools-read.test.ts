import { afterEach, describe, expect, it, vi } from "vitest";
import type { ToolState } from "./protocol.ts";
import { toolsReader } from "./tools-read.ts";

const gmail: ToolState = { name: "Gmail", state: "ready" };

afterEach(() => {
  vi.useRealTimers();
});

describe("an agent's tools, read for a plan's check (38.26)", () => {
  it("one read serves a folder for five minutes, and asks during it share it", async () => {
    vi.useFakeTimers();
    const read = vi.fn(() => Promise.resolve([gmail]));
    const tools = toolsReader(read);
    expect(await Promise.all([tools("claude", "/f", false), tools("claude", "/f", false)])).toEqual(
      [[gmail], [gmail]],
    );
    expect(read).toHaveBeenCalledTimes(1);
    // Another folder is its own read.
    await tools("claude", "/g", false);
    expect(read).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    await tools("claude", "/f", false);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("fresh reads again; a read that timed out isn't kept", async () => {
    const answers: (ToolState[] | null)[] = [null, [gmail], []];
    const read = vi.fn(() => Promise.resolve(answers.shift() ?? null));
    const tools = toolsReader(read);
    expect(await tools("claude", "/f", false)).toEqual([]);
    expect(await tools("claude", "/f", false)).toEqual([gmail]);
    expect(await tools("claude", "/f", true)).toEqual([]);
    expect(read).toHaveBeenCalledTimes(3);
  });
});
