import type { KnownThreadLine } from "@anur/core";
import type { ThreadView } from "../../shared/ipc-contract.ts";

/**
 * The doc's tasks still waiting for the person (2026-12-11): proposed in any of its chats,
 * a /plan's or one a chat proposed for another box, and neither kept nor dropped. The agent
 * is shown them so it doesn't mark a task that isn't on the map, or propose it again.
 * Each is named with the box it waits under: the one it was proposed for, else its chat's.
 */
export function waitingTasks(views: readonly ThreadView[]): { title: string; box: string }[] {
  const out: { title: string; box: string }[] = [];
  for (const v of views) {
    if (v.closed) continue;
    for (const item of v.items) {
      if (item.kind !== "options" || item.drafting) continue;
      const box = (item.box ?? v.path)?.at(-1);
      if (!box) continue;
      for (const o of item.options) {
        if (!(o.task || v.plans)) continue;
        const decided =
          item.used === o.id || item.added.includes(o.id) || item.skipped.includes(o.id);
        if (!decided) out.push({ title: o.title, box });
      }
    }
  }
  return out;
}

/** The message a chat holding another chat's proposals opened with, before 2026-12-11. */
export const FILED = "Proposed from a chat on another box, for this one.";
/** And from then until such chats stopped being made (2026-12-12). */
const FILED_FROM = /^Proposed in the chat ".*", for this box\.$/s;

/**
 * A chat Anur made only to hold tasks another chat proposed for its box (#744; none are made
 * since 2026-12-12, when a proposal stays in its own chat): the person never wrote in it, and
 * it opens with Anur's line saying so, or carries the "From …" name such chats were given.
 */
export function isHolder(start: { title: string }, lines: readonly KnownThreadLine[]): boolean {
  if (lines.some((l) => l.kind === "message" && l.role === "person")) return false;
  const first = lines.find((l) => l.kind === "message");
  const text = first?.kind === "message" ? first.text : "";
  return text === FILED || FILED_FROM.test(text) || start.title.startsWith("From ");
}

/**
 * A holder chat with nothing left for the person: every task in it kept or dropped. Lists of
 * chats leave it out; while a task in it waits, it stays listed, and its box always has it.
 */
export function holderDone(start: { title: string }, lines: readonly KnownThreadLine[]): boolean {
  if (!isHolder(start, lines)) return false;
  const decided = new Set<string>();
  for (const l of lines) {
    if (l.kind === "option-used" || (l.kind === "option-skipped" && l.skipped))
      decided.add(l.option);
    if (l.kind === "option-unused" || (l.kind === "option-skipped" && !l.skipped))
      decided.delete(l.option);
  }
  return lines.every((l) => l.kind !== "options" || l.options.every((o) => decided.has(o.id)));
}
