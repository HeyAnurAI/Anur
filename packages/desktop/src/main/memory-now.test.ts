import { describe, expect, it } from "vitest";
import { memoryLine, memoryLogger, parseSwap, type MemoryNow } from "./memory-now.ts";

const mem: MemoryNow = {
  totalGb: 8,
  swap: { usedMb: 10_729, totalMb: 11_264 },
  anurMb: 900,
  gpuMb: 120,
  agentsMb: 1500,
  liveSessions: 8,
};

describe("the memory line beside a slow one", () => {
  it("reads sysctl's swap", () => {
    expect(parseSwap("total = 11264.00M  used = 10729.12M  free = 534.88M  (encrypted)")).toEqual({
      usedMb: 10_729,
      totalMb: 11_264,
    });
    expect(parseSwap("nonsense")).toBeNull();
  });

  it("says RAM, swap, Anur's own share and the agents'", () => {
    expect(memoryLine(mem)).toBe(
      "memory: 8 GB, swap 10.5 of 11.0 GB used; Anur 900 MB (GPU 120 MB); 8 agents live using 1500 MB",
    );
    expect(memoryLine({ ...mem, swap: null, agentsMb: null, liveSessions: 0 })).toBe(
      "memory: 8 GB, swap unknown; Anur 900 MB (GPU 120 MB); 0 agents live",
    );
  });

  it("logs once for a burst of slow lines, then again after the spell", async () => {
    let t = 0;
    const lines: string[] = [];
    const log = memoryLogger(
      () => Promise.resolve(mem),
      (l) => lines.push(l),
      30_000,
      () => t,
    );
    log();
    log();
    t = 29_000;
    log();
    t = 31_000;
    log();
    await new Promise((r) => setTimeout(r, 0));
    expect(lines).toHaveLength(2);
  });
});
