import { describe, expect, it } from "vitest";
import { BROWSER_SPACE, browserSpace, type Keep } from "./browser-space.ts";

/** A keep in memory, as IndexedDB holds the space in a browser. */
function memory(): Keep {
  const stored: {
    docs: Record<string, unknown>;
    maps: Record<string, unknown>;
    meta: Record<string, unknown>;
  } = {
    docs: {},
    maps: {},
    meta: {},
  };
  return {
    load: () =>
      Promise.resolve({
        docs: structuredClone(stored.docs) as never,
        maps: structuredClone(stored.maps) as never,
        folders: (stored.meta.folders as string[] | undefined) ?? [],
        welcomed: stored.meta.welcomed === true,
      }),
    put: (kind, key, value) => {
      stored[kind] = { ...stored[kind], [key]: structuredClone(value) };
    },
    drop: (kind, key) => {
      Reflect.deleteProperty(stored[kind], key);
    },
    setFolders: (folders) => {
      stored.meta = { ...stored.meta, folders };
    },
    setWelcomed: () => {
      stored.meta = { ...stored.meta, welcomed: true };
    },
  };
}
type Call = (req: never) => unknown;
const call = (h: Record<string, Call>, channel: string, req: unknown) => h[channel]?.(req as never);

describe("a space kept in this browser, without Anur Connect", () => {
  it("makes a doc, saves its edits, and keeps both for the next visit", async () => {
    const keep = memory();
    const space = await browserSpace(keep);
    expect(space.state()).toMatchObject({ path: BROWSER_SPACE, docs: [], mode: "writable" });
    expect(call(space.handlers, "doc:create", { path: "Trip.md" })).toMatchObject({
      kind: "created",
      path: "Trip.md",
      folder: { docs: ["Trip.md"] },
    });
    const opened = call(space.handlers, "doc:open", { path: "Trip.md" }) as {
      text: string;
      hash: string;
    };
    expect(opened.text).toBe("# Trip\n\n");
    expect(
      call(space.handlers, "doc:save", {
        path: "Trip.md",
        text: "# Trip\n\n## Where\n",
        base: opened.hash,
      }),
    ).toMatchObject({ kind: "saved" });
    // A save from text that changed since it was read is refused, as on the Mac.
    expect(
      call(space.handlers, "doc:save", { path: "Trip.md", text: "x", base: opened.hash }),
    ).toEqual({ kind: "changed" });
    const again = await browserSpace(keep);
    expect(call(again.handlers, "doc:open", { path: "Trip.md" })).toMatchObject({
      text: "# Trip\n\n## Where\n",
    });
  });

  it("keeps a box's ID, place and marks through an edit that renames it", async () => {
    const space = await browserSpace(memory());
    call(space.handlers, "doc:create", { path: "Trip.md" });
    const first = call(space.handlers, "map:read", {
      path: "Trip.md",
      text: "# Trip\n\n## Where\n\n## When\n",
    }) as { ids: string[] };
    const where = first.ids[1] ?? "";
    call(space.handlers, "map:save", {
      path: "Trip.md",
      text: "",
      positions: { [where]: { x: 4, y: 2 } },
    });
    call(space.handlers, "map:mark", { path: "Trip.md", text: "", section: where, status: "done" });
    const after = call(space.handlers, "map:read", {
      path: "Trip.md",
      text: "# Trip\n\n## Where to\n\n## When\n",
    }) as { ids: string[]; positions: Record<string, unknown>; marks: Record<string, unknown> };
    expect(after.ids[1]).toBe(where);
    expect(after.positions[where]).toEqual({ x: 4, y: 2 });
    expect(after.marks[where]).toMatchObject({ status: "done" });
  });

  it("moves and trashes docs, and refuses a name that can't be a doc", async () => {
    const space = await browserSpace(memory());
    call(space.handlers, "doc:create", { path: "Trip.md" });
    expect(
      call(space.handlers, "file:move", { from: "Trip.md", to: "Done/Trip.md" }),
    ).toMatchObject({
      kind: "moved",
      folder: { docs: ["Done/Trip.md"], folders: ["Done"] },
    });
    expect(call(space.handlers, "file:trash", { path: "Done" })).toMatchObject({
      kind: "trashed",
      folder: { docs: [] },
    });
    expect(call(space.handlers, "doc:create", { path: "notes.txt" })).toMatchObject({
      kind: "failed",
    });
  });

  it("brings the old web map in once, with its boxes and places; nothing for a new browser", async () => {
    const fresh = await browserSpace(memory());
    fresh.seed(null);
    expect(fresh.state().docs).toEqual([]);
    const keep = memory();
    const space = await browserSpace(keep);
    space.seed({
      text: "# Plan\n\n## Ship\n",
      boxes: [
        { id: "title", path: ["Plan"], from: 0 },
        { id: "b-ship", path: ["Plan", "Ship"], from: 8 },
      ],
      positions: { "b-ship": { x: 1, y: 1 } },
    });
    expect(space.state().docs).toEqual(["Map.md"]);
    const map = call(space.handlers, "map:read", {
      path: "Map.md",
      text: "# Plan\n\n## Ship\n",
    }) as {
      ids: string[];
      positions: Record<string, unknown>;
    };
    expect(map.ids).toEqual(["title", "b-ship"]);
    expect(map.positions["b-ship"]).toEqual({ x: 1, y: 1 });
    space.seed({ text: "# Other\n", boxes: [], positions: {} });
    expect(space.state().docs).toEqual(["Map.md"]);
  });

  it("starts an empty space on the welcome doc once, without the drawing it can't keep", async () => {
    const keep = memory();
    const space = await browserSpace(keep);
    space.welcome();
    expect(space.state()).toMatchObject({ docs: ["Welcome.md"], welcome: "Welcome.md" });
    const doc = call(space.handlers, "doc:open", { path: "Welcome.md" }) as { text: string };
    expect(doc.text).toContain("## Where to go?");
    expect(doc.text).not.toContain("excalidraw");

    // Deleted, it doesn't come back: the space itself keeps that it was offered.
    call(space.handlers, "file:trash", { path: "Welcome.md" });
    const next = await browserSpace(keep);
    next.welcome();
    expect(next.state().docs).toEqual([]);
    expect(next.state().welcome).toBeUndefined();

    const used = await browserSpace(memory());
    call(used.handlers, "doc:create", { path: "Plan.md" });
    used.welcome();
    expect(used.state().docs).toEqual(["Plan.md"]);
    expect(used.state().welcome).toBeUndefined();
  });
});
