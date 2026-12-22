import { describe, expect, it, vi } from "vitest";
import type { Link } from "./connection.ts";
import { latestConnect, watchRelease, withRelease } from "./connect-release.ts";

const on = (app: string | null, newer: string | null = null): Link => ({
  kind: "on",
  agent: { id: "claude", name: "Claude", state: "ready" } as never,
  agents: [],
  app,
  start: null,
  newer,
  updates: true,
  probes: true,
  files: true,
  voice: true,
  voiceCalls: [],
  calls: [],
});

const reply = (body: unknown, ok = true) =>
  (() => Promise.resolve({ ok, json: () => Promise.resolve(body) })) as unknown as typeof fetch;

describe("withRelease", () => {
  it("names a release newer than the connected Connect", () => {
    expect(withRelease(on("0.4.16"), "0.4.17")).toMatchObject({ newer: "0.4.17" });
    expect(withRelease(on("0.4.9"), "0.4.10")).toMatchObject({ newer: "0.4.10" });
  });
  it("leaves it alone when Connect is up to date or ahead", () => {
    expect(withRelease(on("0.4.17"), "0.4.17")).toMatchObject({ newer: null });
    expect(withRelease(on("0.4.18"), "0.4.17")).toMatchObject({ newer: null });
  });
  it("keeps what Connect said, and needs a version to compare", () => {
    expect(withRelease(on("0.4.16", "0.4.17"), "0.4.18")).toMatchObject({ newer: "0.4.17" });
    expect(withRelease(on(null), "0.4.17")).toMatchObject({ newer: null });
    expect(withRelease(on("0.4.16"), null)).toMatchObject({ newer: null });
    expect(withRelease({ kind: "away" }, "0.4.17")).toEqual({ kind: "away" });
  });
});

describe("latestConnect", () => {
  it("reads the feed's version", async () => {
    expect(await latestConnect(reply({ version: "0.4.17", url: "x" }))).toBe("0.4.17");
  });
  it("is null for a failed or odd feed", async () => {
    expect(await latestConnect(reply({ version: "0.4.17" }, false))).toBeNull();
    expect(await latestConnect(reply({ version: "<b>" }))).toBeNull();
    expect(await latestConnect(() => Promise.reject(new Error("cors")))).toBeNull();
  });
});

describe("watchRelease", () => {
  const live = (first: Link) => {
    let link = first;
    const fns: (() => void)[] = [];
    return {
      get: () => link,
      subscribe: (fn: () => void) => fns.push(fn),
      set: (l: Link) => {
        link = l;
        fns.forEach((fn) => {
          fn();
        });
      },
    };
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("shows a release the feed names while Connect is on, then hourly", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const link = live(on("0.4.25"));
    const changed = vi.fn();
    const read = vi.fn(() => Promise.resolve("0.4.27"));
    const withLatest = watchRelease(link, changed, read, 1000);
    await settle();
    expect(withLatest()).toMatchObject({ newer: "0.4.27" });
    expect(changed).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("reads nothing until Connect is on, and stops when it goes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const link = live({ kind: "away" });
    const read = vi.fn(() => Promise.resolve("0.4.27"));
    watchRelease(link, () => undefined, read, 1000);
    expect(read).not.toHaveBeenCalled();
    link.set(on("0.4.25"));
    expect(read).toHaveBeenCalledOnce();
    link.set({ kind: "away" });
    vi.advanceTimersByTime(5000);
    expect(read).toHaveBeenCalledOnce();
    await settle();
    vi.useRealTimers();
  });
});
