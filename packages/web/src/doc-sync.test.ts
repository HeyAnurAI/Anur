import { describe, expect, it, vi } from "vitest";
import { docSync, type DocSyncIo } from "./doc-sync.ts";
import type { Saved } from "./saved.ts";

type Doc = NonNullable<Saved["doc"]>;
const opened = (
  text: string,
  hash: string,
  mode: "editable" | "read-only" | "plain-text" = "editable",
) => ({ kind: "doc" as const, path: "Plan.md", text, mode, note: null, hash });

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
  const plan: Doc = { space: "/Trip", path: "Plan.md", saved: null };

  it("opens its folder, then shows the file's text", async () => {
    const f = fake({ text: "", doc: plan }, { "Plan.md": { text: "# Plan\n", hash: "a" } });
    await docSync(f.io, 0).connected();
    expect(f.calls.map((c) => c.channel)).toEqual(["spaces:open", "doc:open"]);
    expect(f.text()).toBe("# Plan\n");
    expect(f.doc().saved).toBe("# Plan\n");
  });

  it("writes an edit to the file once typing rests, over the bytes it read", async () => {
    vi.useFakeTimers();
    const files = { "Plan.md": { text: "# Plan\n", hash: "a" } };
    const f = fake({ text: "", doc: plan }, files);
    await docSync(f.io, 50).connected();
    f.type("# Plan\n\nLisbon.\n");
    await vi.advanceTimersByTimeAsync(60);
    expect(files["Plan.md"].text).toBe("# Plan\n\nLisbon.\n");
    expect(f.doc().saved).toBe("# Plan\n\nLisbon.\n");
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
    expect(f.told).toEqual([]);
  });

  it("merges typing done while Connect was away with the file's own change, then saves both", async () => {
    vi.useFakeTimers();
    const was = "# Plan\n\n## Where\n\nLisbon.\n\n## When\n\nMay.\n";
    const files = { "Plan.md": { text: was.replace("May.", "June."), hash: "b" } };
    const f = fake({ text: was.replace("Lisbon.", "Porto."), doc: { ...plan, saved: was } }, files);
    await docSync(f.io, 50).connected();
    const both = was.replace("Lisbon.", "Porto.").replace("May.", "June.");
    expect(f.text()).toBe(both);
    await vi.advanceTimersByTimeAsync(60);
    expect(files["Plan.md"].text).toBe(both);
    expect(f.told).toEqual([]);
    vi.useRealTimers();
  });

  it("says so when the file changed on the same lines as typing done here", async () => {
    const files = { "Plan.md": { text: "# Theirs\n", hash: "b" } };
    const f = fake({ text: "# Mine\n", doc: { ...plan, saved: "# Plan\n" } }, files);
    await docSync(f.io, 0).connected();
    expect(f.text()).toBe("# Theirs\n");
    expect(f.told).toEqual([
      "Plan.md changed on your Mac where you were typing. The file's version is on the map.",
    ]);
  });
});
