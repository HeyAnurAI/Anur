import { describe, expect, it } from "vitest";
import { atMost } from "./at-most.ts";

describe("atMost", () => {
  it("never runs more than n at once, and runs them all in order", async () => {
    const limit = atMost(2);
    let now = 0;
    let most = 0;
    const order: number[] = [];
    const job = (i: number) => () =>
      new Promise<number>((done) => {
        now++;
        most = Math.max(most, now);
        setTimeout(() => {
          now--;
          order.push(i);
          done(i);
        }, 10);
      });
    const results = await Promise.all([0, 1, 2, 3, 4].map((i) => limit(job(i))));
    expect(results).toEqual([0, 1, 2, 3, 4]);
    expect(most).toBe(2);
    expect(order).toEqual([0, 1, 2, 3, 4]);
  });

  it("frees its place when a job fails", async () => {
    const limit = atMost(1);
    await expect(limit(() => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(await limit(() => Promise.resolve("next"))).toBe("next");
  });
});
