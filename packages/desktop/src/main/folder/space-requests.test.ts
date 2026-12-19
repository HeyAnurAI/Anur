import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FolderService } from "./folder-service.ts";
import { HomeVersions } from "./home-versions.ts";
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
    moved: (_f, docs) => {
      calls.push(`moved ${docs.map((d) => `${d.from}>${d.to}`).join(",")}`);
      return Promise.resolve();
    },
    // A Trash of the test's own, where restore looks for one.
    trash: async (full) => {
      const to = path.join(root, ".Trash", path.basename(full));
      mkdirSync(path.dirname(to), { recursive: true });
      await import("node:fs/promises").then((fs) => fs.rename(full, to));
      return to;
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

  it("reads a doc for a plan elsewhere, showing, watching and opening nothing", async () => {
    expect(await space.handlers["doc:read"]({ path: "Notes.md" }, 7)).toEqual({
      text: "# Notes\n",
    });
    expect(await space.handlers["doc:read"]({ path: "../data/x.md" }, 7)).toEqual({ text: null });
    expect(await space.handlers["doc:read"]({ path: "Plan.md" }, 8)).toEqual({ text: null });
    // No doc opened, and no change from outside reported for it: it isn't watched.
    expect(calls).toEqual([]);
    await new Promise((r) => setTimeout(r, 250));
    writeFileSync(path.join(folder, "Notes.md"), "# Notes\n\nFrom Obsidian.\n");
    await new Promise((r) => setTimeout(r, 400));
    expect(sent.filter((x) => x.event === "doc:changed")).toEqual([]);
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

describe("a client's files (files panel)", () => {
  it("makes a doc with its title, and a folder", async () => {
    const made = await space.handlers["doc:create"]({ path: "Ideas.md" }, 7);
    expect(made).toMatchObject({ kind: "created", path: "Ideas.md" });
    expect(readFileSync(path.join(folder, "Ideas.md"), "utf8")).toMatch(/^# Ideas\n/);
    expect(await space.handlers["folder:create"]({ path: "Later" }, 7)).toMatchObject({
      kind: "created",
      folder: { folders: ["Later"] },
    });
  });

  it("moves a doc, its title following its name, and says so", async () => {
    await space.handlers["doc:open"]({ path: "Plan.md" }, 7);
    const moved = await space.handlers["file:move"]({ from: "Plan.md", to: "Trip.md" }, 7);
    expect(moved).toMatchObject({ kind: "moved", docs: [{ from: "Plan.md", to: "Trip.md" }] });
    expect(readFileSync(path.join(folder, "Trip.md"), "utf8")).toBe("# Trip\n");
    expect(calls).toContain("moved Plan.md>Trip.md");
    // The page that showed it lets go, so its move isn't told as a doc gone.
    expect(space.shown.has(7)).toBe(false);
  });

  it("duplicates a doc beside it", async () => {
    expect(await space.handlers["file:duplicate"]({ path: "Notes.md" }, 7)).toMatchObject({
      kind: "created",
      path: "Notes copy.md",
    });
  });

  it("trashes a doc and brings it back", async () => {
    const gone = await space.handlers["file:trash"]({ path: "Notes.md" }, 7);
    if (gone.kind !== "trashed" || !gone.trashed) throw new Error(JSON.stringify(gone));
    expect(gone.folder.docs).not.toContain("Notes.md");
    expect(
      await space.handlers["file:restore"]({ path: "Notes.md", trashed: gone.trashed }, 7),
    ).toMatchObject({ kind: "restored", path: "Notes.md" });
    expect(readFileSync(path.join(folder, "Notes.md"), "utf8")).toBe("# Notes\n");
  });

  it("refuses a path out of the folder", async () => {
    expect(await space.handlers["doc:create"]({ path: "../Out.md" }, 7)).toMatchObject({
      kind: "failed",
    });
    expect(
      await space.handlers["file:move"]({ from: "Plan.md", to: "../Plan.md" }, 7),
    ).toMatchObject({ kind: "failed" });
  });
});

describe("a doc's map: IDs, layout and marks (as Connect keeps them)", () => {
  it("gives each section an ID, keeps its layout, and writes a mark into its heading", async () => {
    const ids = new HomeVersions(folder, "device-1", {});
    const keeps = new SpaceRequests(space.folders, {
      send: () => undefined,
      versionsFor: () => ids,
      device: () => "device-1",
    });
    const opened = await keeps.handlers["doc:open"]({ path: "Plan.md" }, 7);
    if (opened.kind !== "doc") throw new Error(opened.kind);
    writeFileSync(path.join(folder, "Plan.md"), "# Plan\n\n## Where\n\nLisbon.\n");
    const text = "# Plan\n\n## Where\n\nLisbon.\n";
    const read = await keeps.handlers["map:read"]({ path: "Plan.md", text }, 7);
    expect(read.ids).toHaveLength(2);
    const where = read.ids[1] ?? "";
    expect(
      await keeps.handlers["map:save"](
        { path: "Plan.md", text, positions: { [where]: { x: 40, y: 80 } } },
        7,
      ),
    ).toEqual({ ok: true });
    expect(
      await keeps.handlers["map:mark"](
        { path: "Plan.md", text, section: where, status: "done" },
        7,
      ),
    ).toEqual({ ok: true });
    expect(readFileSync(path.join(folder, "Plan.md"), "utf8")).toContain("## Where ✅");
    const again = await keeps.handlers["map:read"](
      {
        path: "Plan.md",
        text: readFileSync(path.join(folder, "Plan.md"), "utf8"),
      },
      7,
    );
    // The same section keeps its ID and its place after the mark changed its heading.
    expect(again.ids[1]).toBe(where);
    expect(again.positions[where]).toEqual({ x: 40, y: 80 });
    expect(again.marks?.[where]).toMatchObject({ status: "done" });
    keeps.stopAll();
  });

  it("answers no IDs without a section-ID store, as for a read-only folder", async () => {
    expect(await space.handlers["map:read"]({ path: "Plan.md", text: "# Plan\n" }, 7)).toEqual({
      ids: [],
      positions: {},
    });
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
