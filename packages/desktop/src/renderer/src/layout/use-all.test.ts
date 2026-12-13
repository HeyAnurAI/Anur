import { afterEach, describe, expect, it, vi } from "vitest";
import { useAll, type UseAllAsk } from "./use-all.ts";

const call = vi.fn(() => Promise.resolve({ used: 1, kept: [] }));
vi.stubGlobal("window", { anur: { call } });

afterEach(() => {
  call.mockClear();
});

describe("Use all", () => {
  it("is left to the page in front when there is one", async () => {
    const target = new EventTarget();
    target.addEventListener("anur:use-all", (e) => {
      (e as CustomEvent<UseAllAsk>).detail.taken = true;
    });
    await useAll("t1", target);
    expect(call).not.toHaveBeenCalled();
  });

  it("goes to main with no page in front, and the button hears it's done", async () => {
    const target = new EventTarget();
    const done: string[] = [];
    target.addEventListener("anur:use-all-done", (e) => {
      done.push((e as CustomEvent<{ thread: string }>).detail.thread);
    });
    await useAll("t1", target);
    expect(call).toHaveBeenCalledWith("thread:use-all", { thread: "t1", open: null });
    expect(done).toEqual(["t1"]);
  });
});
