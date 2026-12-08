/**
 * A thread's token use, from its lines.
 */
import { type KnownThreadLine } from "@anur/core";

export const KNOWN = new Set([
  "thread",
  "session",
  "turn",
  "message",
  "tool",
  "state",
  "options",
  "option-used",
  "option-unused",
  "option-explored",
  "option-skipped",
  "input",
  "input-removed",
  "added-input",
  "auto-used",
  "auto-undone",
  "renamed",
  "check",
  "run-outcome",
  "created",
  "page-gone",
  "page-back",
  "proposed",
  "used-all",
  "finding",
  "finding-decided",
  "action-proposed",
  "action-run",
]);

/**
 * A thread's tokens from its turns' usage reports (4.10): everything it has
 * used, and its context on the last reported turn, which the next turn
 * starts from.
 *
 * The context is one agent's: a chat moved to another agent starts that agent's
 * own, so the count begins again with it, and `agentNow`, when it isn't the agent
 * of the last turn, has none to show yet. A turn that gave only the agent's own
 * measure and no usage (Kiro) still counts.
 */
export function tokensOf(lines: readonly KnownThreadLine[], agentNow?: string) {
  let used = 0;
  let cached = 0;
  let context = 0;
  let first: number | null = null;
  let window: number | null = null;
  let any = false;
  let agent: string | null = null;
  const anew = () => {
    context = 0;
    first = null;
    window = null;
  };
  for (const l of lines) {
    if (l.kind !== "turn") continue;
    if (l.event === "start") {
      const name = l.agent?.name ?? null;
      if (name && agent && name !== agent) anew();
      agent = name ?? agent;
      continue;
    }
    if (!l.usage && !l.context) continue;
    const u = l.usage;
    any = true;
    if (u) {
      used += u.input + u.output + u.cacheRead + u.cacheWrite;
      cached += u.cacheRead;
    }
    // The agent's own measure of its context when it gave one; else the usage report's.
    context = l.context?.used ?? (u ? u.input + u.cacheRead + u.cacheWrite + u.output : context);
    first ??= context;
    if (l.context) window = l.context.size;
  }
  if (agentNow && agent && agentNow !== agent) anew();
  return any ? { used, cached, context, first: first ?? context, window } : null;
}
