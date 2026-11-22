import { TITLE_ID } from "./box-ids.ts";
import type { Item, Saved, Thread } from "./saved.ts";
import { questionName, UNNAMED, type InkStroke } from "./shared.ts";
import type { Kept } from "./box-ids.ts";

/** The first demo's map: one chat for the whole map, and options in the chat alone. */
export type OneChat = {
  text: string;
  boxes: Kept[];
  positions: Record<string, { x: number; y: number }>;
  ink: InkStroke[];
  chat: (
    | Exclude<Item, { kind: "options" }>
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

/** Its chat becomes the first thread, on the middle box, with its session. */
export function withThreads(was: OneChat, now: string): Saved {
  const items = was.chat.map((item): Item =>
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
  const thread: Thread | null = first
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
  return {
    version: 2,
    text: was.text,
    boxes: was.boxes,
    positions: was.positions,
    ink: was.ink,
    threads: thread ? [thread] : [],
    open: thread?.id ?? null,
  };
}
