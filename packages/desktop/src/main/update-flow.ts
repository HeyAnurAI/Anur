import type { UpdateState } from "../shared/ipc-contract.ts";

/** How long a restart waits to hear whether a newer version is out. */
export const CONFIRM_MS = 2_000;
/** A restart still open after this didn't happen: the button comes back. */
const RESTART_MS = 2 * 60 * 1000;

export type Found = { version: string; notes: string[] };

/** The Mac installer refused a download: the update it already holds is left alone from then on. */
export class SetupError extends Error {}

export type UpdateDeps = {
  /** The feed's version when it's newer than this one; throws when the feed can't be read. */
  latest: () => Promise<Found | null>;
  /** Downloads what latest found; resolves only once the Mac installer holds it. */
  prepare: (on: { progress: (percent: number) => void; settingUp: () => void }) => Promise<Found>;
  /** An update became the one a restart installs. */
  prepared: (update: Found) => Promise<void>;
  beforeInstall: () => Promise<void>;
  install: () => void;
  reason: (e: unknown) => string;
  tell: (state: UpdateState) => void;
};

const newer = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true }) > 0;

/**
 * One restart lands on the newest version: a waiting update is replaced by a
 * newer one, looked for again on Restart, and kept whenever that can't be had.
 */
export function createUpdateFlow(d: UpdateDeps, startAuto: boolean, start?: UpdateState) {
  let auto = startAuto;
  let state: UpdateState = start ?? { kind: "idle", checkedAt: null };
  let waiting: Found | null =
    state.kind === "ready" ? { version: state.version, notes: state.notes ?? [] } : null;
  let found: Found | null =
    state.kind === "available" ? { version: state.version, notes: state.notes ?? [] } : null;
  let getting: Promise<void> | null = null;
  /** The last progress, for a click that lands during a quiet replacement. */
  let step: UpdateState | null = null;
  /** A restart was asked for, so every step shows. */
  let restarting = false;
  let installing = false;
  let replaceable = true;
  let giveUp: ReturnType<typeof setTimeout> | undefined;

  const set = (next: UpdateState) => {
    state = next;
    d.tell(next);
  };
  const progress = (next: UpdateState) => {
    step = next;
    if (restarting || !waiting) set(next);
  };
  // Asked again after each await: a click or a download may have begun.
  const busy = () => restarting || getting !== null;
  const replaces = (next: Found | null): next is Found =>
    Boolean(next && waiting && replaceable && newer(next.version, waiting.version));

  function get(target: Found): Promise<void> {
    getting ??= (async () => {
      progress({ kind: "downloading", percent: 0, ...target });
      try {
        const got = await d.prepare({
          progress: (percent) => {
            progress({ kind: "downloading", percent, ...target });
          },
          settingUp: () => {
            progress({ kind: "setting-up", ...target });
          },
        });
        await d.prepared(got);
        waiting = got;
        if (!restarting) set({ kind: "ready", ...got });
      } catch (e) {
        console.warn(`Anur: couldn't get ${target.version}: ${String(e)}`);
        if (waiting && e instanceof SetupError) replaceable = false;
        if (!restarting)
          set(waiting ? { kind: "ready", ...waiting } : { kind: "error", reason: d.reason(e) });
      }
    })().finally(() => {
      getting = null;
      step = null;
    });
    return getting;
  }

  /** The feed's answer, or null when there's none in time. */
  async function ask(): Promise<Found | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        resolve(null);
      }, CONFIRM_MS);
    });
    try {
      return await Promise.race([d.latest().catch(() => null), late]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function install() {
    if (!waiting || installing) return;
    installing = restarting = true;
    set({ kind: "restarting", ...waiting });
    await d.beforeInstall().catch(() => undefined);
    giveUp = setTimeout(installFailed, RESTART_MS);
    d.install();
  }

  function installFailed() {
    if (!installing) return;
    clearTimeout(giveUp);
    installing = restarting = false;
    if (waiting) set({ kind: "ready", ...waiting });
  }

  return {
    state: () => state,
    installFailed,

    async check() {
      if (busy()) return;
      if (!waiting && state.kind !== "available") set({ kind: "checking" });
      let next: Found | null;
      try {
        next = await d.latest();
      } catch (e) {
        // A failed background check stays quiet once a version is waiting.
        if (!waiting && !busy()) set({ kind: "error", reason: d.reason(e) });
        return;
      }
      // A click or a download took over meanwhile.
      if (busy()) return;
      if (waiting) {
        if (auto && replaces(next)) await get(next);
        return;
      }
      found = next;
      if (!next) set({ kind: "idle", checkedAt: new Date().toISOString() });
      else if (auto) await get(next);
      else set({ kind: "available", ...next });
    },

    async download() {
      if (state.kind === "available" && found) await get(found);
    },

    async setAuto(on: boolean) {
      auto = on;
      if (on && state.kind === "available" && found) await get(found);
    },

    /** Update or Restart was clicked: the newest, then restart into it. */
    async restart() {
      if (restarting || (state.kind !== "ready" && state.kind !== "available")) return;
      restarting = true;
      const asked = ask();
      const base = waiting ?? found;
      // Joining a download shows its step, never a step back to Checking.
      if (getting) {
        if (step) set(step);
        await getting;
      } else if (base) set({ kind: "confirming", ...base });
      const next = await asked;
      const target = waiting ? (replaces(next) ? next : null) : (next ?? found);
      if (target) await get(target);
      if (waiting) {
        await install();
        return;
      }
      restarting = false;
      if (found) set({ kind: "available", ...found });
    },

    /** Nobody's looking: the same, unseen, and only if still nobody is once it's prepared. */
    async restartQuietly(stillQuiet: () => Promise<boolean>) {
      if (restarting || !waiting) return;
      if (getting) await getting;
      else {
        const next = await ask();
        if (replaces(next)) await get(next);
      }
      // The person may have come back, or clicked, during the download.
      if ((await stillQuiet()) && !busy()) await install();
    },
  };
}
