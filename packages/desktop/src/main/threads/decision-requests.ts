import type { FolderState, Request, Response } from "../../shared/ipc-contract.ts";
import type { CommittedDecisions } from "../committed-decisions.ts";
import { spaceDecisions } from "../space-decisions.ts";
import type { Threads } from "./threads.ts";

/**
 * Decisions and findings, answered for the folder a window has open: the Mac app's
 * main and Anur Connect's host (Design - Web Spaces) both serve these, with the same code.
 */
type DecisionCall =
  "decisions:all" | "decision:edit" | "findings:list" | "finding:decide" | "decision:revise";

export type DecisionHandlers = {
  [C in DecisionCall]: (request: Request<C>, client: number) => Response<C> | Promise<Response<C>>;
};

/** The folder's kept decisions, as its chats and the Decisions panel read and change them. */
export function committedIn(store: CommittedDecisions, homes: () => Promise<string[]>) {
  return {
    keep: store.keep.bind(store),
    drop: store.drop.bind(store),
    revise: store.revise.bind(store),
    keepFor: store.keepFor.bind(store),
    noteAgainst: store.noteAgainst.bind(store),
    /** Its own and every home a plugin names, such as each repo of a system. */
    collected: async () => store.all(await homes()),
  };
}
export type Committed = ReturnType<typeof committedIn>;

export type DecisionHooks = {
  folderOf: (client: number) => FolderState | null;
  threadsFor: (folder: FolderState) => Threads | null;
  /** The folder's kept decisions; null before this install's device is known. */
  committed: (folder: FolderState) => Committed | null;
  /** Who is editing, by name, for the decision's line. */
  personName: (folder: FolderState) => Promise<string>;
  /** A decision was kept, dropped or changed: what counts them, such as the system map, follows. */
  changed?: (folder: FolderState) => void;
};

export function decisionRequests(h: DecisionHooks): DecisionHandlers {
  return {
    "decision:edit": async ({ home, id, decision }, client) => {
      const folder = h.folderOf(client);
      const store = folder && folder.mode === "writable" ? h.committed(folder) : null;
      if (!folder || !store) return { ok: false };
      const text = decision.replace(/\s+/g, " ").trim();
      if (!text) return { ok: false };
      const was = (await store.collected()).find((e) => e.id === id && e.home === home);
      if (was?.kind !== "decision") return { ok: false };
      const who = await h.personName(folder).catch(() => null);
      await store.revise(home, id, { decision: text, who });
      return { ok: true };
    },
    "decisions:all": async (_, client) => {
      const folder = h.folderOf(client);
      const store = folder ? h.committed(folder) : null;
      if (!store) return { decisions: [] };
      return { decisions: spaceDecisions(await store.collected()) };
    },
    "finding:decide": async ({ thread, id, status, claim, scope, add }, client) => {
      const folder = h.folderOf(client);
      const t = folder ? h.threadsFor(folder) : null;
      if (!folder || !t) return { kind: "refused", reason: "No folder is open." };
      if (add) return t.decideFinding(thread, { add });
      if (!id || !status)
        return { kind: "refused", reason: "Say which finding, and keep or drop." };
      const done = await t.decideFinding(thread, {
        id,
        status,
        claim: claim ?? null,
        ...(scope ? { scope } : {}),
      });
      h.changed?.(folder);
      return done;
    },
    "findings:list": async ({ path: rel, text, section }, client) => {
      const folder = h.folderOf(client);
      const t = folder ? h.threadsFor(folder) : null;
      if (!t) return { findings: [] };
      const list = await t.listFindings(rel, text, section.index, section.path);
      return {
        // A person's own rules for their agent aren't the doc's decisions (2026-12-11): the chat they
        // were said in shows them, and they still reach that person's chats.
        findings: list
          .filter((f) => f.concerns !== "work")
          .map((f) => ({
            id: f.id,
            thread: f.thread,
            claim: f.claim,
            source: f.source,
            section: f.section,
            by: f.by,
            quote: f.quote,
            // Names show only on someone else's decisions.
            who: f.mine ? null : f.who,
            instead: f.instead,
            until: f.until,
            at: f.at,
            lapsed: f.lapsed,
            ...(f.thread === "" && f.home !== undefined ? { home: f.home } : {}),
            ...(f.private ? { private: true } : {}),
            disputed: f.disputed ?? null,
          })),
      };
    },
    "decision:revise": async ({ thread, home, id, action }, client) => {
      const folder = h.folderOf(client);
      const t = folder ? h.threadsFor(folder) : null;
      if (!folder || !t) return { kind: "refused", reason: "No folder is open." };
      const done = await t.reviseFinding(thread ? { thread } : { home: home ?? "" }, id, action);
      h.changed?.(folder);
      return done;
    },
  };
}
