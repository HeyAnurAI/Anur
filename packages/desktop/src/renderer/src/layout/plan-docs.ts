/**
 * What a plan on a doc not in front needs to step (Design - Several Plans, PR 3): that doc's
 * chats, its text and its tree, kept current in the window. Its chats: listed once, then every
 * chat event of the folder by its path, those that come while the list is read kept and laid
 * over it. Its text: read when it's first wanted, before a chat of it that ended is taken in
 * (so the next step sees what that run wrote: its status, tasks it added), and again when its
 * marks or its file change. Read with `doc:read`, which shows, watches and opens nothing.
 */
import { useEffect, useRef, useState } from "react";
import { buildSectionTree, type SectionTree } from "@anur/core";
import type { EventPayload, ThreadView } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";

export type PlanDoc = { text: string; tree: SectionTree; threads: ThreadView[] };
type ThreadEvent = Extract<EventPayload<"thread:event">, { kind: "thread" }>;

export function usePlanDocs(docs: readonly string[]): {
  docs: ReadonlyMap<string, PlanDoc>;
  /** Docs that can't be read here (a Connect from before, a doc that isn't a file). */
  unreadable: ReadonlySet<string>;
} {
  const [known, setKnown] = useState<ReadonlyMap<string, PlanDoc>>(new Map());
  const [unreadable, setUnreadable] = useState<ReadonlySet<string>>(new Set());
  const wanted = useRef(new Set<string>());
  /** Docs whose chats are being listed, with the events that came meanwhile. */
  const loading = useRef(new Map<string, ThreadEvent[]>());
  const key = [...new Set(docs)].sort().join("\u0000");

  /** The doc's text as its file is now, null when it can't be read. */
  const textOf = async (doc: string) => {
    const r = await anur.call("doc:read", { path: doc }).catch(() => null);
    return typeof r?.text === "string" ? r.text : null;
  };
  const treeOf = (doc: string, text: string) =>
    buildSectionTree(text, { fileName: doc.split("/").at(-1) ?? doc });
  const put = (doc: string, f: (d: PlanDoc | undefined) => PlanDoc | null) => {
    if (!wanted.current.has(doc)) return;
    setKnown((m) => {
      const d = f(m.get(doc));
      if (!d) return m;
      const next = new Map(m);
      next.set(doc, d);
      return next;
    });
  };
  const withThread = (threads: readonly ThreadView[], t: ThreadView) => [
    ...threads.filter((x) => x.id !== t.id),
    t,
  ];
  /** The text read again, and with it any chat that ended: one change, never the end first. */
  const reread = async (doc: string, ended?: ThreadView) => {
    const text = await textOf(doc);
    if (text === null) return;
    put(doc, (d) =>
      d
        ? {
            text,
            tree: treeOf(doc, text),
            threads: ended ? withThread(d.threads, ended) : d.threads,
          }
        : null,
    );
  };

  // Docs newly wanted are read and listed once; those no longer wanted are let go.
  useEffect(() => {
    const now = new Set(key ? key.split("\u0000") : []);
    const fresh = [...now].filter((d) => !wanted.current.has(d));
    wanted.current = now;
    setKnown((m) => {
      const kept = [...m].filter(([d]) => now.has(d));
      return kept.length === m.size ? m : new Map(kept);
    });
    for (const doc of fresh) {
      loading.current.set(doc, []);
      void (async () => {
        const text = await textOf(doc);
        if (text === null) {
          loading.current.delete(doc);
          setUnreadable((u) => new Set([...u, doc]));
          return;
        }
        const listed = await anur
          .call("thread:list", { path: doc, text })
          .then((x) => x.threads)
          .catch(() => [] as ThreadView[]);
        const meanwhile = loading.current.get(doc) ?? [];
        loading.current.delete(doc);
        let threads: ThreadView[] = listed;
        for (const e of meanwhile) threads = withThread(threads, e.thread);
        setUnreadable((u) => (u.has(doc) ? new Set([...u].filter((x) => x !== doc)) : u));
        put(doc, () => ({ text, tree: treeOf(doc, text), threads }));
        // One that ended while it was listed: the text again, after what it wrote.
        if (meanwhile.some((e) => !e.thread.busy)) void reread(doc);
      })();
    }
  }, [key]);

  // Every chat event of the folder, for life: a wanted doc's taken in by its path.
  useEffect(() => {
    const off = anur.on("thread:event", (e) => {
      if (e.kind === "permission") return;
      if (e.kind !== "thread") {
        // A reply under way: that chat is busy.
        setKnown((m) => {
          let changed = false;
          const next = new Map(m);
          for (const [doc, d] of m) {
            if (!d.threads.some((t) => t.id === e.thread && !t.busy)) continue;
            changed = true;
            next.set(doc, {
              ...d,
              threads: d.threads.map((t) => (t.id === e.thread ? { ...t, busy: true } : t)),
            });
          }
          return changed ? next : m;
        });
        return;
      }
      if (!wanted.current.has(e.path)) return;
      const waiting = loading.current.get(e.path);
      if (waiting) {
        waiting.push(e);
        return;
      }
      // Ended: its doc read first, so the step after sees what it wrote.
      if (!e.thread.busy) {
        void reread(e.path, e.thread);
        return;
      }
      put(e.path, (d) => (d ? { ...d, threads: withThread(d.threads, e.thread) } : null));
    });
    // A step's status written, or the file changed: read again.
    const offMarks = anur.on("map:marks-changed", ({ path }) => {
      if (wanted.current.has(path) && !loading.current.has(path)) void reread(path);
    });
    const offDoc = anur.on("doc:changed", (e) => {
      if (wanted.current.has(e.path) && !loading.current.has(e.path) && e.kind === "changed")
        void reread(e.path);
    });
    return () => {
      off();
      offMarks();
      offDoc();
    };
  }, []);

  return { docs: known, unreadable };
}
