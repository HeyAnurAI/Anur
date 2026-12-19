/**
 * What a plan on a doc not in front needs to step (Design - Several Plans, PR 3): that doc's
 * chats, its text and its tree, kept current in the window. Its chats: listed once, then every
 * chat event of the folder by its path. Its text: read from the file, and again when one of
 * its chats ends (a step's status was written) or the doc changes. Read with `doc:read`, which
 * shows, watches and opens nothing.
 */
import { useEffect, useRef, useState } from "react";
import { buildSectionTree, type SectionTree } from "@anur/core";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";

export type PlanDoc = { text: string; tree: SectionTree; threads: ThreadView[] };

export function usePlanDocs(docs: readonly string[]): ReadonlyMap<string, PlanDoc> {
  const [known, setKnown] = useState<ReadonlyMap<string, PlanDoc>>(new Map());
  const key = [...new Set(docs)].sort().join("\u0000");
  const live = useRef(new Set<string>());
  useEffect(() => {
    const wanted = key ? key.split("\u0000") : [];
    live.current = new Set(wanted);
    setKnown((m) => new Map([...m].filter(([d]) => live.current.has(d))));
    if (!wanted.length) return;
    const alive = { now: true };
    /** The window let go of this effect: no read lands after. */
    const over = () => !alive.now;
    /** The doc as its file is now, and its chats once. */
    const read = async (doc: string, withThreads: boolean) => {
      // Read only: never the doc shown, watched or opened (doc:open would make it the one in front).
      const text = (await anur.call("doc:read", { path: doc }).catch(() => null))?.text;
      if (over() || typeof text !== "string" || !live.current.has(doc)) return;
      const tree = buildSectionTree(text, { fileName: doc.split("/").at(-1) ?? doc });
      const threads = withThreads
        ? await anur
            .call("thread:list", { path: doc, text })
            .then((x) => x.threads)
            .catch(() => [])
        : null;
      if (over()) return;
      setKnown((m) => {
        const was = m.get(doc);
        const next = new Map(m);
        next.set(doc, { text, tree, threads: threads ?? was?.threads ?? [] });
        return next;
      });
    };
    for (const doc of wanted) void read(doc, true);
    const off = anur.on("thread:event", (e) => {
      if (e.kind !== "thread") {
        if (e.kind === "permission") return;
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
      if (!live.current.has(e.path)) return;
      setKnown((m) => {
        const d = m.get(e.path);
        if (!d) return m;
        const next = new Map(m);
        next.set(e.path, {
          ...d,
          threads: [...d.threads.filter((t) => t.id !== e.thread.id), e.thread],
        });
        return next;
      });
      // A chat that ended wrote its step's status: the doc is read again.
      if (!e.thread.busy) void read(e.path, false);
    });
    const offDoc = anur.on("doc:changed", (e) => {
      if (live.current.has(e.path) && e.kind === "changed") void read(e.path, false);
    });
    return () => {
      alive.now = false;
      off();
      offDoc();
    };
  }, [key]);
  return known;
}
