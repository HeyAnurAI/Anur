/** Maps saved by older pages, brought up to what this one keeps. */
import { TITLE_ID, type Kept } from "./box-ids.ts";
import type { Item, Saved, Thread } from "./saved.ts";
import { questionName, UNNAMED, type InkStroke } from "./shared.ts";

/** A thread's item as the web's own chat kept it, before it shared the desktop's (32.3). */
type OldItem =
  | { kind: "person"; text: string; prompt?: string }
  | { kind: "agent"; text: string }
  | { kind: "changed"; id: string; boxes: string[]; undone: boolean }
  | {
      kind: "options";
      id: string;
      box: string;
      choice: string;
      within: string | null;
      options: { id: string; title: string; text: string; why?: string }[];
      added: string[];
      explored: string[];
      skipped: string[];
    }
  | { kind: "note"; text: string; error: boolean };

type OldThread = Omit<Thread, "items" | "sent"> & { items: OldItem[] };

/** The map as the web kept it with its own chat. */
export type WithOwnChat = Omit<Saved, "version" | "threads"> & {
  version: 2;
  threads: OldThread[];
};

/** The first demo's map: one chat for the whole map, and options in the chat alone. */
export type OneChat = {
  text: string;
  boxes: Kept[];
  positions: Record<string, { x: number; y: number }>;
  ink: InkStroke[];
  chat: (
    | Exclude<OldItem, { kind: "options" }>
    | {
        kind: "options";
        id: string;
        box: string;
        options: { id: string; name: string; text: string; used: boolean }[];
      }
  )[];
  session: string | null;
  seen: string | null;
};

export const isOneChat = (saved: unknown): saved is OneChat =>
  typeof saved === "object" && saved !== null && "chat" in saved;

export const isOwnChat = (saved: unknown): saved is WithOwnChat =>
  typeof saved === "object" && saved !== null && (saved as { version?: unknown }).version === 2;

/** Its chat becomes the first thread, on the middle box, with its session. */
export function withThreads(was: OneChat, now: string): Saved {
  const items = was.chat.map((item): OldItem =>
    item.kind === "options"
      ? {
          kind: "options",
          id: item.id,
          box: item.box,
          choice: "",
          within: null,
          options: item.options.map((o) => ({ id: o.id, title: o.name, text: o.text })),
          added: item.options.filter((o) => o.used).map((o) => o.id),
          explored: [],
          skipped: [],
        }
      : item,
  );
  const first = was.chat.find((item) => item.kind === "person");
  // The map was named for that chat, as a map's first thread names it.
  const named = was.boxes.find((b) => b.id === TITLE_ID)?.path[0];
  const thread: OldThread | null = first
    ? {
        id: "first",
        box: TITLE_ID,
        title: named && named !== UNNAMED ? named : questionName(first.text),
        explores: null,
        lastAt: now,
        items,
        session: was.session,
        seen: was.seen,
      }
    : null;
  return sharedChat({
    version: 2,
    text: was.text,
    boxes: was.boxes,
    positions: was.positions,
    ink: was.ink,
    threads: thread ? [thread] : [],
    open: thread?.id ?? null,
  });
}

/** Its threads' items as the desktop's side chat shows them; a turn each, as said. */
export function sharedChat(was: WithOwnChat): Saved {
  return {
    ...was,
    version: 3,
    threads: was.threads.map((t) => {
      let turn = "";
      let n = 0;
      const sent: Record<string, string> = {};
      const items = t.items.flatMap((i): Item[] => {
        switch (i.kind) {
          case "person":
            turn = `old${String(n++)}`;
            if (i.prompt) sent[turn] = i.prompt;
            return [{ kind: "message", turn, role: "person", text: i.text }];
          case "agent":
            return [{ kind: "message", turn, role: "agent", text: i.text }];
          case "note":
            return i.error ? [{ kind: "error", turn, text: i.text }] : [];
          case "changed":
            return [];
          case "options":
            return [
              {
                kind: "options",
                turn: i.id,
                options: i.options,
                used: null,
                explored: i.explored,
                within: i.within,
                heading: i.choice || null,
                several: true,
                added: i.added,
                skipped: i.skipped,
              },
            ];
        }
      });
      return { ...t, items, sent };
    }),
  };
}
