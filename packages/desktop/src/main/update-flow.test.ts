import { afterEach, describe, expect, it, vi } from "vitest";
import type { UpdateState } from "../shared/ipc-contract.ts";
import { createUpdateFlow, SetupError, type Found, type UpdateDeps } from "./update-flow.ts";

const v = (n: number): Found => ({ version: `0.1.${String(n)}`, notes: [] });

function held() {
  let release = (): void => undefined;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function setup(opts: { auto?: boolean; start?: UpdateState; feed?: Found | null } = {}) {
  const seen: UpdateState[] = [];
  const installed: string[] = [];
  const now = { feed: opts.feed ?? null, held: "" };
  const deps: UpdateDeps = {
    latest: vi.fn(() => Promise.resolve(now.feed)),
    prepare: vi.fn<UpdateDeps["prepare"]>((on) => {
      const got = now.feed;
      if (!got) return Promise.reject(new Error("nothing to get"));
      on.progress(50);
      on.settingUp();
      now.held = got.version;
      return Promise.resolve(got);
    }),
    prepared: vi.fn(() => Promise.resolve()),
    beforeInstall: () => Promise.resolve(),
    install: () => installed.push(now.held || "waiting"),
    reason: () => "no connection",
    tell: (s) => seen.push(s),
  };
  const flow = createUpdateFlow(deps, opts.auto ?? true, opts.start);
  return { flow, deps, now, seen, installed, kinds: () => seen.map((s) => s.kind) };
}

const ready = (n = 2): UpdateState => ({ kind: "ready", ...v(n) });

afterEach(() => {
  vi.useRealTimers();
});

describe("updates", () => {
  it("replace a waiting version, the button unchanged until it's done", async () => {
    const t = setup({ start: ready(), feed: v(3) });
    await t.flow.check();
    expect(t.seen).toEqual([ready(3)]);
    expect(t.deps.prepared).toHaveBeenCalledWith(v(3));
  });

  it("compare versions as numbers", async () => {
    const t = setup({ start: ready(9), feed: v(10) });
    await t.flow.check();
    expect(t.flow.state()).toEqual(ready(10));
  });

  it("don't fetch the waiting version again, or an older one", async () => {
    for (const feed of [v(2), v(1), null]) {
      const t = setup({ start: ready(), feed });
      await t.flow.check();
      expect(t.deps.prepare).not.toHaveBeenCalled();
      expect(t.flow.state()).toEqual(ready());
    }
  });

  it("show each step from the click, and restart into the newest", async () => {
    const t = setup({ start: ready(), feed: v(3) });
    await t.flow.restart();
    expect(t.kinds()).toEqual([
      "confirming",
      "downloading",
      "downloading",
      "setting-up",
      "restarting",
    ]);
    expect(t.installed).toEqual(["0.1.3"]);
  });

  it("restart straight away with nothing newer", async () => {
    const t = setup({ start: ready(), feed: v(2) });
    await t.flow.restart();
    expect(t.kinds()).toEqual(["confirming", "restarting"]);
  });

  it("restart into the waiting one when offline", async () => {
    const t = setup({ start: ready() });
    t.deps.latest = () => Promise.reject(new Error("offline"));
    await t.flow.restart();
    expect(t.flow.state()).toEqual({ kind: "restarting", ...v(2) });
  });

  it("wait 2 seconds for the feed, no longer", async () => {
    vi.useFakeTimers();
    const t = setup({ start: ready() });
    t.deps.latest = () => new Promise(() => undefined);
    const click = t.flow.restart();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(t.installed).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await click;
    expect(t.installed).toEqual(["waiting"]);
  });

  it("restart into the waiting one when the newer download fails", async () => {
    const t = setup({ start: ready(), feed: v(3) });
    t.deps.prepare = () => Promise.reject(new Error("cut off"));
    await t.flow.restart();
    expect(t.flow.state()).toEqual({ kind: "restarting", ...v(2) });
    expect(t.deps.prepared).not.toHaveBeenCalled();
  });

  it("retry a failed download, but leave the waiting one alone after a failed setup", async () => {
    for (const [error, tries] of [
      [new Error("cut off"), 2],
      [new SetupError("bad signature"), 1],
    ] as const) {
      const t = setup({ start: ready(), feed: v(3) });
      const prepare = vi.fn(() => Promise.reject(error));
      t.deps.prepare = prepare;
      await t.flow.check();
      await t.flow.check();
      expect(prepare).toHaveBeenCalledTimes(tries);
      expect(t.flow.state()).toEqual(ready());
    }
  });

  it("join a replacement that's under way, and never install before it's set up", async () => {
    const t = setup({ start: ready(), feed: v(3) });
    const gate = held();
    t.deps.prepare = async (on) => {
      on.settingUp();
      await gate.promise;
      t.now.held = "0.1.3";
      return v(3);
    };
    const check = t.flow.check();
    await vi.waitFor(() => {
      expect(t.deps.latest).toHaveBeenCalled();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const click = t.flow.restart();
    expect(t.flow.state()).toEqual({ kind: "setting-up", ...v(3) });
    expect(t.installed).toEqual([]);
    gate.release();
    await Promise.all([check, click]);
    expect(t.kinds()).toEqual(["setting-up", "restarting"]);
    expect(t.installed).toEqual(["0.1.3"]);
  });

  it("ignore a second click", async () => {
    const t = setup({ start: ready(), feed: v(2) });
    await Promise.all([t.flow.restart(), t.flow.restart()]);
    expect(t.installed).toHaveLength(1);
  });

  it("with automatic installs off, fetch only on Update, and then the newest", async () => {
    const t = setup({ auto: false, feed: v(2) });
    await t.flow.check();
    expect(t.flow.state()).toEqual({ kind: "available", ...v(2) });
    expect(t.deps.prepare).not.toHaveBeenCalled();
    t.now.feed = v(3);
    await t.flow.restart();
    expect(t.installed).toEqual(["0.1.3"]);
  });

  it("give Update back when its download fails", async () => {
    const t = setup({ auto: false, start: { kind: "available", ...v(2) }, feed: v(2) });
    t.deps.prepare = () => Promise.reject(new Error("cut off"));
    await t.flow.restart();
    expect(t.flow.state().kind).toBe("available");
    expect(t.installed).toEqual([]);
  });

  it("restart quietly into the newest, only if still nobody is looking", async () => {
    for (const quiet of [true, false]) {
      const t = setup({ start: ready(), feed: v(3) });
      await t.flow.restartQuietly(() => Promise.resolve(quiet));
      expect(t.installed).toEqual(quiet ? ["0.1.3"] : []);
      expect(t.flow.state().kind).toBe(quiet ? "restarting" : "ready");
    }
  });

  it("give Restart back when the install fails", async () => {
    const t = setup({ start: ready(), feed: v(2) });
    await t.flow.restart();
    t.flow.installFailed();
    expect(t.flow.state()).toEqual(ready());
  });
});
