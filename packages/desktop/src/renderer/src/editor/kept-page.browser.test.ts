import { createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { camera } from "../layout/map-camera.ts";
import { Page, type OpenDoc } from "./Page.tsx";

// A page kept behind another tab (layout/doc-alive.ts) follows its file, writes nothing,
// and answers nothing meant for the open doc; back in front, it saves again.

type Listener = (payload: unknown) => void;
const calls: { channel: string; req: Record<string, unknown> }[] = [];
const listeners = new Map<string, Set<Listener>>();
let n = 0;
Object.assign(window, {
  anur: {
    call: vi.fn((channel: string, req: Record<string, unknown>) => {
      calls.push({ channel, req });
      const answers: Record<string, unknown> = {
        "doc:save": { kind: "saved", hash: `saved${String(++n)}` },
        // The file as the page opened it: nothing changed since.
        "doc:open": { kind: "doc", ...(req.path === "A.md" ? docA : docB) },
        "journal:list": { entries: [] },
        "preview:list": { previews: [] },
        // The doc's chats, whose options the page draws: none here.
        "thread:list": { threads: [] },
        "recovery:read": { entry: null },
        "map:read": { ids: [] },
        "doc:shown": { kept: true },
      };
      return Promise.resolve(answers[channel] ?? { ok: true });
    }),
    on: (channel: string, fn: Listener) => {
      const set = listeners.get(channel) ?? new Set<Listener>();
      set.add(fn);
      listeners.set(channel, set);
      return () => set.delete(fn);
    },
  },
});
const send = (channel: string, payload: unknown) => {
  for (const fn of listeners.get(channel) ?? []) fn(payload);
};
const saves = (path: string) =>
  calls.filter((c) => c.channel === "doc:save" && c.req.path === path).map((c) => c.req.text);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const docA: OpenDoc = {
  path: "A.md",
  text: "# A\n\nOne.\n",
  mode: "editable",
  note: null,
  hash: "a0",
};
const docB: OpenDoc = {
  path: "B.md",
  text: "# B\n\n## Two\n\nTwo.\n",
  mode: "editable",
  note: null,
  hash: "b0",
};
const views = new Map<string, EditorView>();
const hooks = (path: string) => ({
  onSections: () => undefined,
  onView: (v: EditorView | null) => {
    if (v) views.set(path, v);
  },
  onSaveStatus: () => undefined,
});
const hooksOf = { "A.md": hooks("A.md"), "B.md": hooks("B.md") };

let root: Root | null = null;
let host: HTMLElement | null = null;
/** Both pages mounted, as App keeps them; only `front` shows. */
function render(front: "A.md" | "B.md") {
  host ??= document.body.appendChild(document.createElement("div"));
  root ??= createRoot(host);
  const page = (doc: OpenDoc) =>
    createElement(
      "div",
      { key: doc.path, style: front === doc.path ? {} : { display: "none" } },
      createElement(Page, {
        doc,
        docs: ["A.md", "B.md"],
        source: true,
        ...hooksOf[doc.path as "A.md" | "B.md"],
        onOpenLink: () => null,
        viewKey: `t|${doc.path}`,
        savedView: undefined,
        onLeave: () => undefined,
        shown: front === doc.path,
      }),
    );
  flushSync(() => {
    root?.render(createElement(Fragment, null, page(docA), page(docB)));
  });
}
const editor = (path: string) => {
  const v = views.get(path);
  if (!v) throw new Error(`no editor for ${path}`);
  return v;
};
const type = (path: string, text: string) => {
  const v = editor(path);
  v.dispatch({ changes: { from: v.state.doc.length, insert: text }, userEvent: "input.type" });
};

afterEach(() => {
  root?.unmount();
  host?.remove();
  root = null;
  host = null;
  calls.length = 0;
  views.clear();
});

describe("a doc's page kept behind another tab", () => {
  it("saves what was typed as it goes behind, then writes nothing", async () => {
    render("B.md");
    type("B.md", "Typed.\n");
    render("A.md");
    await wait(50);
    expect(saves("B.md")).toEqual(["# B\n\n## Two\n\nTwo.\nTyped.\n"]);
    // Text that reaches it behind (here straight into its editor) is never saved.
    type("B.md", "More.\n");
    await wait(900);
    expect(saves("B.md")).toHaveLength(1);
  });

  it("follows its file changing outside Anur, and writes nothing back", async () => {
    render("B.md");
    render("A.md");
    await wait(50);
    send("doc:changed", {
      kind: "changed",
      path: "B.md",
      text: "# B\n\nFrom Obsidian.\n",
      hash: "o1",
    });
    expect(editor("B.md").state.doc.toString()).toBe("# B\n\nFrom Obsidian.\n");
    await wait(900);
    expect(saves("B.md")).toEqual([]);
  });

  it("leaves what's meant for the open doc to it: a run's status, a revert, relinking, a restore", async () => {
    render("B.md");
    render("A.md");
    await wait(50);
    const before = editor("B.md").state.doc.toString();
    send("map:set-status", { path: "B.md", section: ["B", "Two"], status: "done" });
    send("doc:replace", { path: "B.md", text: "Replaced.\n" });
    send("links:rewrite", { path: "B.md", was: "B.md", moves: [], before: [], after: [] });
    window.dispatchEvent(
      new CustomEvent("anur:restore-section", {
        detail: { path: ["B", "Two"], text: "## Two\n\nOld.\n", from: "v1" },
      }),
    );
    await wait(900);
    expect(editor("B.md").state.doc.toString()).toBe(before);
    expect(saves("B.md")).toEqual([]);
    expect(calls.some((c) => c.channel === "history:restored")).toBe(false);
  });

  it("takes no focus, and the camera is the page in front's", async () => {
    render("B.md");
    render("A.md");
    await wait(50);
    editor("B.md").focus();
    expect(editor("B.md").hasFocus).toBe(false);
    calls.length = 0;
    camera().focus(["box"]);
    await wait(20);
    const read = calls.filter((c) => c.channel === "map:read").map((c) => c.req.path);
    expect(read).toEqual(["A.md"]);
  });

  it("back in front, it is the open doc again, as it was, and saves", async () => {
    render("B.md");
    const kept = editor("B.md");
    render("A.md");
    await wait(50);
    calls.length = 0;
    render("B.md");
    await wait(50);
    expect(editor("B.md")).toBe(kept);
    expect(calls.filter((c) => c.channel === "doc:shown").map((c) => c.req.path)).toEqual(["B.md"]);
    expect(calls.some((c) => c.channel === "doc:open")).toBe(false);
    type("B.md", "Back.\n");
    await wait(900);
    expect(saves("B.md")).toEqual(["# B\n\n## Two\n\nTwo.\nBack.\n"]);
  });
});
