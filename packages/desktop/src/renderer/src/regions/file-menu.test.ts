import { beforeEach, describe, expect, it, vi } from "vitest";
import { OPEN_IN_APP, runWhere, whereItems } from "./file-menu.ts";

it("Open in default app is the item runWhere opens", () => {
  expect(OPEN_IN_APP).toEqual({ id: "open-app", label: "Open in default app" });
});

const calls: [string, unknown][] = [];
vi.stubGlobal("window", {
  anur: {
    call: (channel: string, req: unknown) => {
      calls.push([channel, req]);
      return Promise.resolve({ ok: true });
    },
  },
});
beforeEach(() => {
  calls.length = 0;
});

const ids = (kind: "doc" | "file" | "folder", root: string | null) =>
  whereItems(kind, root).map((e) => ("id" in e ? e.id : "—"));

describe("where a file is, in its menu", () => {
  it("a doc or file: Finder, its paths and its Anur links", () => {
    for (const kind of ["doc", "file"] as const)
      expect(ids(kind, "/Users/me/Space")).toEqual([
        "reveal",
        "copy-path",
        "copy-full-path",
        "copy-anur-link",
        "copy-anur-app-link",
      ]);
  });

  it("a folder: no Anur link", () => {
    expect(ids("folder", "/r")).toEqual(["reveal", "copy-path", "copy-full-path"]);
  });

  it("no full path without the folder's own path", () => {
    expect(whereItems("doc", null).find((e) => "id" in e && e.id === "copy-full-path")).toEqual({
      id: "copy-full-path",
      label: "Copy full path",
      enabled: false,
    });
  });
});

describe("doing what it says", () => {
  const path = "gtm/harshit/linkedin/Week 50 Slides.pdf";

  it("each item calls what the file list called", () => {
    for (const id of [
      "reveal",
      "open-app",
      "copy-path",
      "copy-full-path",
      "copy-anur-link",
      "copy-anur-app-link",
    ])
      expect(runWhere(id, path, "/Users/me/Space")).toBe(true);
    expect(calls).toEqual([
      ["doc:reveal", { path, how: "finder" }],
      ["doc:reveal", { path, how: "default-app" }],
      ["clipboard:write", { text: path }],
      ["clipboard:write", { text: `/Users/me/Space/${path}` }],
      ["link:copy", { path, heading: null }],
      ["link:copy", { path, heading: null, form: "app" }],
    ]);
  });

  it("leaves any other item, and a dismissed menu, to its caller", () => {
    expect(runWhere("rename", path, "/r")).toBe(false);
    expect(runWhere(null, path, "/r")).toBe(false);
    expect(runWhere("copy-full-path", path, null)).toBe(false);
    expect(calls).toEqual([]);
  });
});
