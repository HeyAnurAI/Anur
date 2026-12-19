/**
 * Each doc's plan on the web map (38.8), as the Mac keeps it in app support: in this
 * browser, so a reload picks the plan up where it was. One person's, so never in the
 * space. One tab holds a doc's plan at a time, so two never run it; a closed tab lets go.
 * Keyed by the space and the doc, as the Mac keys them by folder: a doc's path is its folder's.
 */

/** What keeps the plans: the browser's localStorage, or a stand-in in tests. */
export type PlanKeep = Pick<Storage, "getItem" | "setItem" | "removeItem">;
/** Who holds a doc's plan: the browser's Web Locks, or a stand-in in tests. */
export type PlanLocks = {
  request: (
    name: string,
    options: { signal: AbortSignal },
    held: (lock: unknown) => Promise<void> | undefined,
  ) => Promise<unknown>;
};

const KEY = "anur.plan\n";
/** How long a tab waits for another to let go: a reloaded page's lock goes as it unloads. */
const WAIT_MS = 2000;

/** A doc's plan, by its space (a folder on the Mac, or this browser's) and its path there. */
export const planKey = (space: string, doc: string) => `${space}\n${doc}`;

export function planStore(keep: PlanKeep, locks: PlanLocks | null) {
  /** The docs whose plan this tab holds. */
  const held = new Set<string>();
  /** Takes in flight, so two asks at once in this tab share one. */
  const taking = new Map<string, Promise<boolean>>();

  /** This tab holds the doc's plan now, unless another open tab does. */
  const take = (path: string): Promise<boolean> => {
    if (held.has(path)) return Promise.resolve(true);
    if (!locks) {
      held.add(path);
      return Promise.resolve(true);
    }
    const going = taking.get(path);
    if (going) return going;
    const asked = new Promise<boolean>((done) => {
      void locks
        .request(`${KEY}${path}`, { signal: AbortSignal.timeout(WAIT_MS) }, () => {
          held.add(path);
          done(true);
          // Kept while this tab is open.
          return new Promise<void>(() => undefined);
        })
        // Still held by another tab after the wait.
        .catch(() => {
          done(false);
        });
    }).finally(() => {
      taking.delete(path);
    });
    taking.set(path, asked);
    return asked;
  };

  return {
    /** The doc's plan for this tab, or null: none kept, or another open tab holds it. */
    async load(path: string): Promise<string | null> {
      if (!(await take(path))) return null;
      return keep.getItem(`${KEY}${path}`);
    },
    /** Keep the doc's plan as this tab has it now; null when it has none. Only its holder. */
    async save(path: string, plan: string | null): Promise<void> {
      if (!(await take(path))) return;
      try {
        if (plan === null) keep.removeItem(`${KEY}${path}`);
        else keep.setItem(`${KEY}${path}`, plan);
      } catch {
        // Over the browser's quota: the plan runs on, unkept, and no older one comes back.
        keep.removeItem(`${KEY}${path}`);
      }
    },
  };
}
