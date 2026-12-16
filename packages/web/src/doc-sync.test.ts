import { describe, expect, it, vi } from "vitest";
import { docSync, onRead, type DocSyncIo } from "./doc-sync.ts";
import type { Saved } from "./saved.ts";

type Doc = NonNullable<Saved["doc"]>;
const opened = (
  text: string,
  hash: string,
  mode: "editable" | "read-only" | "plain-text" = "editable",
) => ({ kind: "doc" as const, path: "Plan.md", text, mode, note: null, hash });

describe("a doc's file, read on opening", () => {
  const doc = (over: Partial<Doc> = {}): Doc => ({
    space: "/Trip",
    path: "Plan.md",
    hash: "a",
    dirty: false,
    ...over,
  });
  it("takes the file's text when the map has no edits of its own", () => {
    expect(onRead(doc(), "# Old\n", opened("# New\n", "b"))).toBe("take");
  });
  it("sends the map's edits over a file still as it was read", () => {
    expect(onRead(doc({ dirty: true }), "# Mine\n", opened("# Plan\n", "a"))).toBe("send");
  });
  it("takes the file's text over edits when it changed on the Mac meanwhile", () => {
    expect(onRead(doc({ dirty: true }), "# Mine\n", opened("# Theirs\n", "b"))).toBe("lost");
  });
  it("never writes a file Anur only reads", () => {
    expect(onRead(doc({ dirty: true }), "# Mine\n", opened("# Plan\n", "a", "read-only"))).toBe(
      "lost",
    );
  });
});

/** A page with one doc open, and a Connect answering from `files`. */
function fake(
  start: { text: string; doc: Doc },
  files: Record<string, { text: string; hash: string }>,
) {
  let text: string | null = start.text;
  let doc = start.doc;
  const textListeners = new Set<() => void>();
  const eventListeners = new Set<(c: string, p: unknown) => void>();
  const told: string[] = [];
  const calls: { channel: string; request: Record<string, unknown> }[] = [];
  let n = 0;
  const io: DocSyncIo = {
    call: (channel, request) => {
      calls.push({ channel, request });
      if (channel === "spaces:open") return Promise.resolve({ error: null });
      const file = files[request.path as string];
      if (channel === "doc:open")
        return Promise.resolve(
          file ? opened(file.text, file.hash) : { kind: "failed", reason: "gone" },
        );
      if (channel === "doc:save") {
        if (!file || file.hash !== request.base) return Promise.resolve({ kind: "changed" });
        file.text = request.text as string;
        file.hash = `h${String(++n)}`;
        return Promise.resolve({ kind: "saved", hash: file.hash });
      }
      return Promise.reject(new Error(channel));
    },
    onEvent: (l) => {
      eventListeners.add(l);
      return () => eventListeners.delete(l);
    },
    text: () => text,
    replace: (t) => {
      text = t;
      for (const l of textListeners) l();
    },
    doc: () => doc,
    setDoc: (d) => {
      doc = d;
    },
    onText: (l) => {
      textListeners.add(l);
      return () => textListeners.delete(l);
    },
    tell: (t) => told.push(t),
  };
  return {
    io,
    told,
    calls,
    type: (t: string) => {
      text = t;
      for (const l of textListeners) l();
    },
    event: (c: string, p: unknown) => {
      for (const l of eventListeners) l(c, p);
    },
    text: () => text,
    doc: () => doc,
  };
}

describe("a doc open as the map", () => {
  const plan = { space: "/Trip", path: "Plan.md", hash: null, dirty: false };

  it("opens its folder, then shows the file's text", async () => {
    const f = fake({ text: "", doc: plan }, { "Plan.md": { text: "# Plan\n", hash: "a" } });
    await docSync(f.io, 0).connected();
    expect(f.calls.map((c) => c.channel)).toEqual(["spaces:open", "doc:open"]);
    expect(f.text()).toBe("# Plan\n");
    expect(f.doc()).toMatchObject({ hash: "a", dirty: false });
  });

  it("writes an edit to the file once typing rests, over the bytes it read", async () => {
    vi.useFakeTimers();
    const files = { "Plan.md": { text: "# Plan\n", hash: "a" } };
    const f = fake({ text: "", doc: plan }, files);
    const sync = docSync(f.io, 50);
    await sync.connected();
    f.type("# Plan\n\nLisbon.\n");
    expect(f.doc().dirty).toBe(true);
    await vi.advanceTimersByTimeAsync(60);
    expect(files["Plan.md"].text).toBe("# Plan\n\nLisbon.\n");
    expect(f.doc()).toMatchObject({ hash: "h1", dirty: false });
    vi.useRealTimers();
  });

  it("shows a change made on the Mac", async () => {
    const f = fake({ text: "", doc: plan }, { "Plan.md": { text: "# Plan\n", hash: "a" } });
    await docSync(f.io, 0).connected();
    f.event("doc:changed", {
      kind: "changed",
      path: "Plan.md",
      text: "# Plan\n\nObsidian.\n",
      hash: "b",
    });
    expect(f.text()).toBe("# Plan\n\nObsidian.\n");
    expect(f.doc()).toMatchObject({ hash: "b", dirty: false });
    expect(f.told).toEqual([]);
  });

  it("sends edits made while Connect was away, when the file is as it was", async () => {
    const files = { "Plan.md": { text: "# Plan\n", hash: "a" } };
    const f = fake(
      { text: "# Plan\n\nOffline.\n", doc: { ...plan, hash: "a", dirty: true } },
      files,
    );
    await docSync(f.io, 0).connected();
    expect(files["Plan.md"].text).toBe("# Plan\n\nOffline.\n");
    expect(f.doc().dirty).toBe(false);
  });

  it("says so when the file changed on the Mac over edits made here", async () => {
    const files = { "Plan.md": { text: "# Theirs\n", hash: "b" } };
    const f = fake({ text: "# Mine\n", doc: { ...plan, hash: "a", dirty: true } }, files);
    await docSync(f.io, 0).connected();
    expect(f.text()).toBe("# Theirs\n");
    expect(files["Plan.md"].text).toBe("# Theirs\n");
    expect(f.told).toEqual([
      "Plan.md changed on your Mac while you were away; the map shows it as it is now.",
    ]);
  });
});
