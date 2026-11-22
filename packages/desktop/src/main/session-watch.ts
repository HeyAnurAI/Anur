import dns from "node:dns";
import { stat } from "node:fs/promises";
import os from "node:os";
/**
 * What's slow after launch, all session, in Anur's log as `[slow]` lines, so
 * a window that freezes an hour in leaves a trace: a call from a window that
 * takes 2 s or more, one still unanswered after 10 s, and main itself held up
 * a second or more, with the calls waiting on it. Launch has its own, finer
 * lines (startup-marks.ts).
 */
export const SLOW_CALL_MS = 2000;
export const WAITING_MS = 10_000;
export const HELD_MS = 1000;

/**
 * Calls that wait on the person, not on Anur: a menu or a dialog stays open
 * as long as they leave it. Never slow, and while one is open main can sit in
 * the Mac's own loop for the menu or dialog, so that isn't main held up either.
 */
export const PERSON_PACED: ReadonlySet<string> = new Set([
  "menu:popup",
  "open-from:open",
  "inputs:pick-files",
  "folder:choose",
  "folder:new",
]);

type Call = { channel: string; where: string; start: number; warned: boolean };

export class SessionWatch {
  private readonly calls = new Map<number, Call>();
  private next = 0;

  constructor(
    private readonly log: (text: string) => void,
    /** Whether launch is over, so these lines take over from launch's. */
    private readonly afterLaunch: () => boolean,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** A line of its own, after launch: for the probes below. */
  readonly note = (text: string): void => {
    if (this.afterLaunch()) this.log(text);
  };

  /** A window's call to main starts; the number to end it with. */
  begin(channel: string, where: string): number {
    const id = this.next++;
    this.calls.set(id, { channel, where, start: this.now(), warned: false });
    return id;
  }

  end(id: number): void {
    const c = this.calls.get(id);
    this.calls.delete(id);
    if (!c || !this.afterLaunch() || PERSON_PACED.has(c.channel)) return;
    const ms = this.now() - c.start;
    if (ms >= SLOW_CALL_MS)
      this.log(`slow call ${c.channel}: ${String(Math.round(ms))} ms (${c.where})`);
  }

  /** The calls waiting now, oldest first, as "channel 12 s (window 3)". */
  private waiting(): string[] {
    const now = this.now();
    return [...this.calls.values()]
      .sort((a, b) => a.start - b.start)
      .slice(0, 5)
      .map((c) => `${c.channel} ${String(Math.round((now - c.start) / 1000))} s (${c.where})`);
  }

  /**
   * Main's heartbeat: `late` is how far past its time this beat came. Held up a
   * second or more, main says so with what waits on it; and any call
   * unanswered for 10 s is named once.
   */
  beat(late: number): void {
    if (!this.afterLaunch()) return;
    const asking = [...this.calls.values()].some((c) => PERSON_PACED.has(c.channel));
    if (late >= HELD_MS && !asking) {
      const waiting = this.waiting();
      this.log(
        `main held up ${String(Math.round(late))} ms${waiting.length ? `; waiting: ${waiting.join(", ")}` : ""}`,
      );
    }
    const now = this.now();
    for (const c of this.calls.values())
      if (!c.warned && !PERSON_PACED.has(c.channel) && now - c.start >= WAITING_MS) {
        c.warned = true;
        this.log(
          `still waiting on ${c.channel} after ${String(Math.round((now - c.start) / 1000))} s (${c.where})`,
        );
      }
  }
}

/** Main's heartbeat every `every` ms, feeding how late each beat was to `watch`. */
export function heartbeat(watch: SessionWatch, every = 250): () => void {
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    watch.beat(now - last - every);
    last = now;
  }, every);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}

/**
 * Node's worker threads busy: a 1 ms file check, every `every` ms, that waits
 * a second or more says so. A busy pool, not main, is what makes a small read
 * from a window take seconds (no "main held up" line then).
 */
export function poolProbe(log: (text: string) => void, every = 5000): () => void {
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    const start = performance.now();
    void stat(os.tmpdir())
      .catch(() => undefined)
      .finally(() => {
        busy = false;
        const ms = performance.now() - start;
        if (ms >= HELD_MS)
          log(`file reads waited ${String(Math.round(ms))} ms: worker threads busy`);
      });
  }, every);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}

/** A DNS lookup taking a second or more, named: each holds a worker thread while it waits. */
export function watchDns(log: (text: string) => void): void {
  const lookup = dns.lookup.bind(dns) as (...a: unknown[]) => unknown;
  (dns as { lookup: unknown }).lookup = (...args: unknown[]) => {
    const done = args.at(-1);
    if (typeof done !== "function") return lookup(...args);
    const start = performance.now();
    const host = String(args[0]);
    return lookup(...args.slice(0, -1), (...r: unknown[]) => {
      const ms = performance.now() - start;
      if (ms >= HELD_MS) log(`DNS for ${host} took ${String(Math.round(ms))} ms`);
      (done as (...x: unknown[]) => void)(...r);
    });
  };
}
