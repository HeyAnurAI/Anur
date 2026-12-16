import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FolderService } from "./folder-service.ts";
import { SpaceRequests, type SpaceHooks } from "./space-requests.ts";

let root: string;
let data: string;
let folder: string;
let sent: { client: number; event: string; payload: unknown }[];
let calls: string[];
let space: SpaceRequests;

/** File events can lag under load: wait until `fits` holds, up to 6 s. */
async function until(fits: () => boolean) {
  for (let waited = 0; !fits() && waited < 6000; waited += 50) {
    await new Promise((r) => setTimeout(r, 50));
  }
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), "anur-space-")));
  data = path.join(root, "data");
  folder = path.join(root, "Trip");
  mkdirSync(folder);
  writeFileSync(path.join(folder, "Plan.md"), "# Plan\n");
  writeFileSync(path.join(folder, "Notes.md"), "# Notes\n");
  sent = [];
  calls = [];
  const hooks: SpaceHooks = {
    send: (client, event, payload) => sent.push({ client, event, payload }),
    opened: (_f, doc) => calls.push(`opened ${doc.path}`),
    left: (_f, rel) => calls.push(`left ${rel}`),
    saved: (_f, r) => calls.push(`saved ${r.path}`),
    outside: (_f, c) => calls.push(`outside ${c.path}`),
    listed: (client) => {
      calls.push(`listed ${String(client)}`);
      return Promise.resolve();
    },
  };
  space = new SpaceRequests(new FolderService(data, root, data), hooks);
  const opened = await space.folders.open(7, folder);
  if (opened.kind !== "opened") throw new Error(opened.kind);
  space.watchFolder(7, opened.folder);
  // macOS delivers events to a new watcher only once it is running.
  await new Promise((r) => setTimeout(r, 250));
});
afterEach(async () => {
  space.close(7);
  space.stopAll();
  await space.folders.close(7);
  rmSync(root, { recursive: true, force: true });
});

describe("a client's docs", () => {
  it("opens a listed doc and saves it against the hash it read", async () => {
    const opened = await space.handlers["doc:open"]({ path: "Plan.md" }, 7);
    expect(opened).toMatchObject({ kind: "doc", path: "Plan.md", text: "# Plan\n" });
    if (opened.kind !== "doc") return;
    const saved = await space.handlers["doc:save"](
      { path: "Plan.md", text: "# Plan\n\nLisbon.\n", base: opened.hash },
      7,
    );
    expect(saved.kind).toBe("saved");
    expect(calls).toEqual(["opened Plan.md", "saved Plan.md"]);
    // Anur's own save is never reported as a change from outside.
    await new Promise((r) => setTimeout(r, 400));
    expect(sent.filter((s) => s.event === "doc:changed")).toEqual([]);
  });

  it("refuses a doc outside the folder's list", async () => {
    expect(await space.handlers["doc:open"]({ path: "../data/x.md" }, 7)).toMatchObject({
      kind: "failed",
    });
    expect(await space.handlers["doc:open"]({ path: "Plan.md" }, 8)).toEqual({
      kind: "failed",
      reason: "No folder is open.",
    });
  });

  it("tells the client of a change made outside Anur", async () => {
    await space.handlers["doc:open"]({ path: "Plan.md" }, 7);
    // The doc's watcher starts on opening; macOS tells a new one only once it runs.
    await new Promise((r) => setTimeout(r, 250));
    writeFileSync(path.join(folder, "Plan.md"), "# Plan\n\nFrom Obsidian.\n");
    await until(() => sent.some((s) => s.event === "doc:changed"));
    expect(sent.find((s) => s.event === "doc:changed")).toMatchObject({
      client: 7,
      payload: { kind: "changed", path: "Plan.md", text: "# Plan\n\nFrom Obsidian.\n" },
    });
    expect(calls).toContain("outside Plan.md");
  });

  it("leaves the doc before when another is opened or none is shown", async () => {
    await space.handlers["doc:open"]({ path: "Plan.md" }, 7);
    await space.handlers["doc:open"]({ path: "Notes.md" }, 7);
    expect(space.handlers["doc:shown"]({ path: "Plan.md" }, 7)).toEqual({ kept: true });
    expect(space.handlers["doc:shown"]({ path: null }, 7)).toEqual({ kept: false });
    expect(calls.filter((c) => c.startsWith("left"))).toEqual([
      "left Plan.md",
      "left Notes.md",
      "left Plan.md",
    ]);
    expect(space.shown.has(7)).toBe(false);
  });
});

describe("the folder's files", () => {
  it("tells the client its lists changed when a doc is added outside Anur", async () => {
    writeFileSync(path.join(folder, "Budget.md"), "# Budget\n");
    await until(() => sent.some((s) => s.event === "folder:changed"));
    const changed = sent.find((s) => s.event === "folder:changed");
    expect(changed?.client).toBe(7);
    expect((changed?.payload as { docs: string[] }).docs).toContain("Budget.md");
    expect(calls).toContain("listed 7");
  });
});

describe("spaces", () => {
  it("lists the spaces opened before, and won't forget one that is open", async () => {
    const listed = await space.list(data);
    expect(listed.spaces).toEqual([{ path: folder, name: "Trip", github: false, open: true }]);
    expect(await space.forget(data, folder)).toEqual({
      error: "It's open in a window. Close it first.",
    });
    space.close(7);
    await space.folders.close(7);
    expect(await space.forget(data, folder)).toEqual({ error: null });
    expect((await space.list(data)).spaces).toEqual([]);
  });
});
