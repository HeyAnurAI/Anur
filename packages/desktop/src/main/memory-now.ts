import { execFile } from "node:child_process";
import { totalmem } from "node:os";

/**
 * The Mac's memory at a slow moment, as one `[slow]` line, so a freeze in the
 * log says whether the Mac was out of memory: a page whose code runs at once
 * but doesn't repaint for seconds is often its drawing swapped out.
 */
export type MemoryNow = {
  totalGb: number;
  /** Swap in use and its size, in MB; null when it can't be read. */
  swap: { usedMb: number; totalMb: number } | null;
  /** Anur's own processes, from Electron: main, windows, the GPU process. */
  anurMb: number;
  gpuMb: number;
  /** The agent host and everything under it, such as Claude Code's sessions. */
  agentsMb: number | null;
  liveSessions: number;
};

/** `vm.swapusage` from sysctl: "total = 11264.00M  used = 10729.12M  free = …". */
export function parseSwap(text: string): { usedMb: number; totalMb: number } | null {
  const total = /total = ([\d.]+)M/.exec(text)?.[1];
  const used = /used = ([\d.]+)M/.exec(text)?.[1];
  if (total === undefined || used === undefined) return null;
  return { usedMb: Math.round(Number(used)), totalMb: Math.round(Number(total)) };
}

export function memoryLine(m: MemoryNow): string {
  const gb = (mb: number) => (mb / 1024).toFixed(1);
  const swap = m.swap
    ? `swap ${gb(m.swap.usedMb)} of ${gb(m.swap.totalMb)} GB used`
    : "swap unknown";
  const agents =
    m.agentsMb === null
      ? `${String(m.liveSessions)} agents live`
      : `${String(m.liveSessions)} agents live using ${String(m.agentsMb)} MB`;
  return `memory: ${String(m.totalGb)} GB, ${swap}; Anur ${String(m.anurMb)} MB (GPU ${String(m.gpuMb)} MB); ${agents}`;
}

export function swapNow(): Promise<{ usedMb: number; totalMb: number } | null> {
  if (process.platform !== "darwin") return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile("/usr/sbin/sysctl", ["-n", "vm.swapusage"], { timeout: 3000 }, (err, out) => {
      resolve(err ? null : parseSwap(out));
    });
  });
}

/** Memory in GB, rounded, for the line. */
export function totalGb(): number {
  return Math.round(totalmem() / 1024 ** 3);
}

/**
 * Logs the memory line at most once every `everyMs`, so a burst of slow
 * clicks arriving together after a freeze gets one, not thirty.
 */
export function memoryLogger(
  read: () => Promise<MemoryNow>,
  log: (text: string) => void,
  everyMs = 30_000,
  now: () => number = () => Date.now(),
): () => void {
  let last = -Infinity;
  return () => {
    const t = now();
    if (t - last < everyMs) return;
    last = t;
    void read()
      .then((m) => {
        log(memoryLine(m));
      })
      .catch(() => undefined);
  };
}
