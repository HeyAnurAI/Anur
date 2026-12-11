import { Session } from "node:inspector";
import { logLine } from "./log.ts";

/**
 * What kept main busy during launch: a CPU profile of the first seconds, and
 * each long busy stretch logged with the code it ran. Main can't answer a
 * window while busy, so these stretches are when windows wait.
 */
type Frame = { functionName: string; url: string; lineNumber: number };
type Node = { id: number; callFrame: Frame; children?: number[] };
export type Profile = { nodes: Node[]; samples: number[]; timeDeltas: number[] };

export type Stretch = { at: number; ms: number; top: string[] };

const SKIP = /^\((root|program|garbage collector)\)$/;

/** Busy stretches of at least `minMs`, short idle gaps joined, each with its 5 most-present frames. */
export function busyStretches(p: Profile, minMs = 250): Stretch[] {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const name = (f: Frame) =>
    `${f.functionName || "(anon)"} ${f.url.split("/").at(-1) ?? ""}:${String(f.lineNumber + 1)}`;
  const runs: { start: number; end: number; ids: number[] }[] = [];
  let t = 0;
  p.samples.forEach((id, i) => {
    t += p.timeDeltas[i] ?? 0;
    if (byId.get(id)?.callFrame.functionName === "(idle)") return;
    const last = runs.at(-1);
    if (last && t - last.end < 20_000) {
      last.end = t;
      last.ids.push(id);
    } else runs.push({ start: t, end: t, ids: [id] });
  });
  return runs
    .filter((r) => r.end - r.start >= minMs * 1000)
    .map((r) => {
      const count = new Map<string, number>();
      for (const id of r.ids) {
        const seen = new Set<string>();
        for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
          const f = byId.get(at)?.callFrame;
          if (!f || SKIP.test(f.functionName)) continue;
          const k = name(f);
          if (seen.has(k)) continue;
          seen.add(k);
          count.set(k, (count.get(k) ?? 0) + 1);
        }
      }
      const top = [...count]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([k]) => k);
      return { at: r.start / 1000, ms: (r.end - r.start) / 1000, top };
    });
}

/**
 * Profile main for its first `ms` and log each long busy stretch. Never throws. The return
 * ends it early: the profiler interrupts main's thread every millisecond, and an interrupt
 * that lands while the ONNX runtime is in its SME code (voice's models, run in main) is an
 * illegal instruction that takes the app down (2026-12-10).
 */
export function profileStartup(version: string, ms = 20_000): () => void {
  try {
    const s = new Session();
    s.connect();
    const from = process.uptime() * 1000;
    s.post("Profiler.enable");
    s.post("Profiler.setSamplingInterval", { interval: 1000 });
    s.post("Profiler.start");
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      s.post("Profiler.stop", (err, res) => {
        s.disconnect();
        if (err) return;
        for (const b of busyStretches(res.profile as unknown as Profile))
          logLine(
            "info",
            "startup",
            `main busy ${String(Math.round(b.ms))} ms at ${String(Math.round(from + b.at))} ms (${version}): ${b.top.join(" · ")}`,
          );
      });
    };
    const timer = setTimeout(end, ms);
    timer.unref();
    return end;
  } catch {
    // Profiling is only a diagnostic.
    return () => undefined;
  }
}
