import { describe, expect, it } from "vitest";
import { inOrder } from "./in-order.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("tasks in order per key", () => {
  it("runs a later task only after a slow earlier one for the same key", async () => {
    const run = inOrder();
    const done: string[] = [];
    const save = run("plan", async () => {
      await wait(40);
      done.push("save");
    });
    const read = run("plan", () => {
      done.push("read");
      return Promise.resolve();
    });
    await Promise.all([save, read]);
    expect(done).toEqual(["save", "read"]);
  });

  it("doesn't hold other keys, and goes on after a task fails", async () => {
    const run = inOrder();
    const done: string[] = [];
    const slow = run("a", async () => {
      await wait(40);
      done.push("a");
    });
    await run("b", () => {
      done.push("b");
      return Promise.resolve();
    });
    expect(done).toEqual(["b"]);
    await slow;
    await expect(run("a", () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(await run("a", () => Promise.resolve(1))).toBe(1);
  });
});
