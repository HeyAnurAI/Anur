import { describe, expect, it } from "vitest";
import { planKey, planStore, type PlanKeep, type PlanLocks } from "./plan-store.ts";

/** One browser's localStorage. */
function browser(): PlanKeep {
  const kept = new Map<string, string>();
  return {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => {
      kept.set(k, v);
    },
    removeItem: (k) => {
      kept.delete(k);
    },
  };
}

/**
 * One browser's Web Locks, shared by its tabs; `close(tab)` lets go of a tab's locks. One
 * another tab holds is refused, as the browser's is when the wait runs out.
 */
function lockManager() {
  const owner = new Map<string, number>();
  const locksFor = (tab: number): PlanLocks => ({
    request: (name, _options, held) => {
      if (owner.has(name)) return Promise.reject(new DOMException("timed out", "AbortError"));
      owner.set(name, tab);
      return Promise.resolve(held({ name }));
    },
  });
  return {
    locksFor,
    close: (tab: number) => {
      for (const [k, t] of owner) if (t === tab) owner.delete(k);
    },
  };
}

describe("a doc's plan, kept in this browser (38.8)", () => {
  it("comes back after a reload, to one tab at a time", async () => {
    const keep = browser();
    const locks = lockManager();
    const one = planStore(keep, locks.locksFor(1));
    await one.save("/f/Launch.md", '{"left":[]}');
    await one.save("/f/Other.md", '{"left":[1]}');
    expect(await one.load("/f/Launch.md")).toBe('{"left":[]}');
    // A second tab on the same doc gets none, and its save is not kept.
    const two = planStore(keep, locks.locksFor(2));
    expect(await two.load("/f/Launch.md")).toBeNull();
    await two.save("/f/Launch.md", '{"x":1}');
    expect(keep.getItem("anur.plan\n/f/Launch.md")).toBe('{"left":[]}');
    // The first tab reloads: its locks go, and the new page takes the plan.
    locks.close(1);
    const reloaded = planStore(keep, locks.locksFor(3));
    expect(await reloaded.load("/f/Launch.md")).toBe('{"left":[]}');
    await reloaded.save("/f/Launch.md", null);
    expect(await reloaded.load("/f/Launch.md")).toBeNull();
    expect(await reloaded.load("/f/Other.md")).toBe('{"left":[1]}');
  });

  it("two asks at once in one tab: both get it", async () => {
    const keep = browser();
    keep.setItem("anur.plan\n/f/A.md", "{}");
    const tab = planStore(keep, lockManager().locksFor(1));
    expect(await Promise.all([tab.load("/f/A.md"), tab.load("/f/A.md")])).toEqual(["{}", "{}"]);
  });

  it("a browser without Web Locks keeps the plan, one tab assumed", async () => {
    const keep = browser();
    const tab = planStore(keep, null);
    await tab.save("/f/A.md", "{}");
    expect(await tab.load("/f/A.md")).toBe("{}");
  });

  it("a browser over its quota runs on, and no older plan comes back", async () => {
    const kept = browser();
    const tab = planStore(kept, null);
    await tab.save("/f/A.md", '{"old":1}');
    const full: PlanKeep = {
      ...kept,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    await expect(planStore(full, null).save("/f/A.md", '{"new":1}')).resolves.toBeUndefined();
    expect(await tab.load("/f/A.md")).toBeNull();
  });

  it("the same doc in two spaces is two plans", async () => {
    const keep = browser();
    const locks = lockManager();
    const one = planStore(keep, locks.locksFor(1));
    await one.save(planKey("/Users/me/Trip", "README.md"), '{"trip":1}');
    expect(keep.getItem(`anur.plan\n${planKey("/Users/me/Work", "README.md")}`)).toBeNull();
    // Another tab on the other space isn't held back by the first.
    const two = planStore(keep, locks.locksFor(2));
    await two.save(planKey("/Users/me/Work", "README.md"), '{"work":1}');
    expect(await two.load(planKey("/Users/me/Work", "README.md"))).toBe('{"work":1}');
    expect(await one.load(planKey("/Users/me/Trip", "README.md"))).toBe('{"trip":1}');
  });
});
