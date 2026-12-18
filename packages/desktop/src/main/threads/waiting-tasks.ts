import type { KnownThreadLine } from "@anur/core";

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
