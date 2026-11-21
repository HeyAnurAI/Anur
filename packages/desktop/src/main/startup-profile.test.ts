import { describe, expect, it } from "vitest";
import { busyStretches, type Profile } from "./startup-profile.ts";

const frame = (functionName: string, url = "", lineNumber = 0) => ({
  functionName,
  url,
  lineNumber,
});
// root > idle; root > git > spawn
const nodes = [
  { id: 1, callFrame: frame("(root)"), children: [2, 3] },
  { id: 2, callFrame: frame("(idle)") },
  { id: 3, callFrame: frame("git", "file:///app/out/main/index.js", 7413), children: [4] },
  { id: 4, callFrame: frame("spawn", "node:child_process", 804) },
];

/** `n` samples of `id`, 1 ms apart. */
const run = (id: number, n: number) => Array<number>(n).fill(id);

describe("main's busy stretches at launch", () => {
  it("finds a long stretch, with the code it ran, and skips short ones and idle", () => {
    const samples = [...run(2, 100), ...run(4, 400), ...run(2, 100), ...run(4, 50), ...run(2, 10)];
    const p: Profile = { nodes, samples, timeDeltas: samples.map(() => 1000) };
    const out = busyStretches(p);
    expect(out).toHaveLength(1);
    expect(out[0]?.at).toBeCloseTo(101, 0);
    expect(out[0]?.ms).toBeCloseTo(399, 0);
    expect(out[0]?.top).toEqual(["spawn node:child_process:805", "git index.js:7414"]);
  });

  it("joins busy runs split by a short idle gap", () => {
    const samples = [...run(4, 200), ...run(2, 10), ...run(4, 200)];
    const out = busyStretches({ nodes, samples, timeDeltas: samples.map(() => 1000) });
    expect(out.map((b) => Math.round(b.ms))).toEqual([409]);
  });
});
