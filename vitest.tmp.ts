import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Every test run's temporary files in one folder of its own, removed when the run
 * ends. Tests make their folders with `mkdtemp(tmpdir(), …)`, and most never removed
 * them: the system's temporary folder had grown to 177,000 entries, and a program
 * that listed it, as Anur Connect's updater did, stalled for seconds (2026-12-08).
 * Pointing TMPDIR here before the workers start sends each test's folders, and
 * anything a test starts, into this run's folder.
 */
const ROOT = path.join(tmpdir(), "anur-t");
/** A run stopped before its end leaves its folder: gone once this old. */
const STALE_MS = 6 * 60 * 60 * 1000;

export default function setup(): () => void {
  mkdirSync(ROOT, { recursive: true });
  for (const name of readdirSync(ROOT)) {
    const dir = path.join(ROOT, name);
    try {
      if (Date.now() - statSync(dir).mtimeMs > STALE_MS)
        rmSync(dir, { recursive: true, force: true });
    } catch {
      // Gone already, or another run's being removed.
    }
  }
  // Short on purpose: tests put Unix sockets in here, whose paths can't pass 104 bytes.
  const run = mkdtempSync(`${ROOT}${path.sep}`);
  const was = process.env.TMPDIR;
  process.env.TMPDIR = run;
  return () => {
    rmSync(run, { recursive: true, force: true });
    if (was === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = was;
  };
}
