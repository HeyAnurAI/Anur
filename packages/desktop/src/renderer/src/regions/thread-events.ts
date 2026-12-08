/**
 * How a thread event changes what the renderer holds of its items.
 */
import type { EventPayload, ThreadItem } from "../../../shared/ipc-contract.ts";

/** A reply arriving piece by piece, or a tool call changing state. */
export function withEvent(
  items: ThreadItem[],
  e: Exclude<EventPayload<"thread:event">, { kind: "thread" | "permission" }>,
): ThreadItem[] {
  if (e.kind === "text") {
    const last = items.at(-1);
    if (last?.kind === "message" && last.role === "agent" && last.turn === e.turn)
      return [...items.slice(0, -1), { ...last, text: last.text + e.text }];
    return [...items, { kind: "message", turn: e.turn, role: "agent", text: e.text }];
  }
  const at = items.findIndex((i) => i.kind === "tool" && i.toolUse === e.toolUse);
  const tool: ThreadItem = {
    kind: "tool",
    turn: e.turn,
    toolUse: e.toolUse,
    title: e.title,
    status: e.status,
  };
  return at < 0 ? [...items, tool] : items.map((i, n) => (n === at ? tool : i));
}

/**
 * A message just sent, shown at once, before the thread's own record of it comes back.
 * That record can land first (its event races the reply to the send): then it is the
 * message, and a second copy would stay beside it until the turn ended.
 */
export function withSent(items: ThreadItem[], text: string, now = Date.now()): ThreadItem[] {
  const last = items.findLast((i) => i.kind === "message" && i.role === "person");
  const there =
    last?.kind === "message" &&
    last.text === text &&
    last.at !== undefined &&
    now - Date.parse(last.at) < 30_000;
  return there
    ? items
    : [
        ...items,
        { kind: "message", turn: "", role: "person", text, at: new Date(now).toISOString() },
      ];
}
