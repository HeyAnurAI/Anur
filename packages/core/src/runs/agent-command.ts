/**
 * A command for the agent itself, such as Claude Code's `/compact` or `/clear`, typed in a
 * chat (2026-12-11). It runs only when the message starts with it: anything Anur puts in
 * front makes it plain text, so it goes alone and Anur's notes wait for the next turn.
 * Anur's own commands are rewritten into its prompts before they get here, and are never one.
 */
const ANUR_OWN = new Set(["execute", "fact-check", "check", "deeper", "plan", "draw"]);

/** The agent command a message is, by its name without the slash; null for any other message. */
export function agentCommand(message: string): string | null {
  const m = /^\/([a-z][\w:-]*)(?:\s|$)/i.exec(message.trim());
  const name = m?.[1]?.toLowerCase() ?? null;
  return name && !ANUR_OWN.has(name) ? name : null;
}

/** Commands after which the agent may no longer hold what it was given: the bundle goes whole next. */
export const FORGETS = new Set(["compact", "clear"]);
