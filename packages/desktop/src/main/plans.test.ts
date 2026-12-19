import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PlanFiles } from "./plans.ts";

describe("a doc's plan, kept on this Mac (38.8)", () => {
  it("two windows asking at once: one gets it", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "anur-plans-"));
    await new PlanFiles(dir).save("/f", "A.md", 1, "{}", () => true);
    const store = new PlanFiles(dir);
    const got = await Promise.all([
      store.load("/f", "A.md", 2, () => true),
      store.load("/f", "A.md", 3, () => true),
    ]);
    expect(got.filter((g) => g !== null)).toHaveLength(1);
  });

  it("comes back after a restart, to one window at a time", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "anur-plans-"));
    const before = new PlanFiles(dir);
    await before.save("/f", "Launch.md", 1, '{"left":[]}', () => true);
    await before.save("/f", "Other.md", 1, '{"left":[1]}', () => true);
    // A restart: a new store over the same files.
    const after = new PlanFiles(dir);
    const live = () => true;
    expect(await after.load("/f", "Launch.md", 7, live)).toBe('{"left":[]}');
    expect(await after.load("/f", "Launch.md", 8, live)).toBeNull();
    // Its window gone, another takes it.
    expect(await after.load("/f", "Launch.md", 8, (w) => w !== 7)).toBe('{"left":[]}');
    // Window 7 is gone and 8 holds it now: only 8's save counts.
    await after.save("/f", "Launch.md", 9, '{"x":1}', () => true);
    expect(await new PlanFiles(dir).load("/f", "Launch.md", 1, live)).toBe('{"left":[]}');
    await after.save("/f", "Launch.md", 8, null, () => true);
    expect(await new PlanFiles(dir).load("/f", "Launch.md", 9, live)).toBeNull();
    expect(await new PlanFiles(dir).load("/f", "Other.md", 9, live)).toBe('{"left":[1]}');
  });
});
