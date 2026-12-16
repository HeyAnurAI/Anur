import { mkdtemp, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

// Listing the folder asks git, which a busy Mac can make slow: here, always.
vi.mock("../folder/list-docs.ts", async (original) => {
  const real = await original<typeof import("../folder/list-docs.ts")>();
  return {
    ...real,
    listDocs: async (...args: Parameters<typeof real.listDocs>) => {
      await new Promise((r) => setTimeout(r, 400));
      return real.listDocs(...args);
    },
  };
});
const { TurnWatch } = await import("./turn-watch.ts");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

it("checks a write only against the docs' text read at the turn's start, however slow that read", async () => {
  const folder = realpathSync(await mkdtemp(path.join(tmpdir(), "anur-watch-")));
  await writeFile(path.join(folder, "plan.md"), "# Plan\n\nShip in March.\n");
  const seen: unknown[] = [];
  const w = new TurnWatch(folder, (change) => seen.push(change), 50);
  try {
    const started = w.start("t1");
    // The same text again, while the start still reads the folder: nothing changed.
    await wait(50);
    await writeFile(path.join(folder, "plan.md"), "# Plan\n\nShip in March.\n");
    await started;
    await wait(600);
    expect(seen).toEqual([]);
  } finally {
    w.close();
  }
});
