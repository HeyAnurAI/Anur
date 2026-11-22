import { describe, expect, it } from "vitest";
import { SessionWatch, watchDns } from "./session-watch.ts";

function watch(after = true) {
  let t = 0;
  const lines: string[] = [];
  const w = new SessionWatch(
    (l) => lines.push(l),
    () => after,
    () => t,
  );
  return { w, lines, at: (ms: number) => (t = ms) };
}

describe("what's slow after launch", () => {
  it("logs a call of 2 s or more, with its channel and window, and not a quicker one", () => {
    const { w, lines, at } = watch();
    const quick = w.begin("thread:list", "window 3");
    at(1999);
    w.end(quick);
    const slow = w.begin("map:read", "window 3");
    at(1999 + 2500);
    w.end(slow);
    expect(lines).toEqual(["slow call map:read: 2500 ms (window 3)"]);
  });

  it("names main held up a second or more, with the calls waiting on it, oldest first", () => {
    const { w, lines, at } = watch();
    w.begin("preview:list", "window 2");
    at(3000);
    w.begin("thread:list", "window 3");
    at(4000);
    w.beat(300);
    w.beat(1800);
    expect(lines).toEqual([
      "main held up 1800 ms; waiting: preview:list 4 s (window 2), thread:list 1 s (window 3)",
    ]);
  });

  it("names a call still unanswered after 10 s once, so a freeze that never ends leaves a trace", () => {
    const { w, lines, at } = watch();
    w.begin("doc:open", "window 1");
    at(9000);
    w.beat(0);
    at(10_500);
    w.beat(0);
    at(30_000);
    w.beat(0);
    expect(lines).toEqual(["still waiting on doc:open after 11 s (window 1)"]);
  });

  it("is quiet during launch, which has its own lines", () => {
    const { w, lines, at } = watch(false);
    const id = w.begin("map:read", "window 1");
    at(20_000);
    w.beat(5000);
    w.end(id);
    expect(lines).toEqual([]);
  });

  it("leaves out a menu or dialog the person keeps open, and main held up meanwhile", () => {
    const { w, lines, at } = watch();
    const menu = w.begin("menu:popup", "window 2");
    at(12_000);
    w.beat(2000);
    w.end(menu);
    // Choosing a folder is a dialog too: 7 s spent picking isn't a slow call.
    const picking = w.begin("folder:choose", "window 1");
    at(19_000);
    w.end(picking);
    expect(lines).toEqual([]);
  });
});

describe("what holds up Node's worker threads", () => {
  it("names a DNS lookup that takes a second or more, and passes its answer on", async () => {
    const dns = (await import("node:dns")).default;
    const real = dns.lookup;
    (dns as { lookup: unknown }).lookup = (
      _h: string,
      done: (e: null, a: string, f: number) => void,
    ) =>
      setTimeout(() => {
        done(null, "1.2.3.4", 4);
      }, 1100);
    const said: string[] = [];
    watchDns((t) => said.push(t));
    const got = await new Promise<string>((ok) => {
      dns.lookup("slow.example", (_e, a) => {
        ok(a);
      });
    });
    (dns as { lookup: unknown }).lookup = real;
    expect(got).toBe("1.2.3.4");
    expect(said[0]).toMatch(/^DNS for slow\.example took \d+ ms$/);
  });
});
