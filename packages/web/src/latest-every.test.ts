import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { latestEvery } from "./latest-every.ts";

describe("latestEvery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs at once, folds a burst into one later run, and runs at once again after a pause", () => {
    const run = vi.fn();
    const soon = latestEvery(100, run);
    soon();
    expect(run).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 50; i++) soon();
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(run).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(500);
    soon();
    expect(run).toHaveBeenCalledTimes(3);
  });
});
