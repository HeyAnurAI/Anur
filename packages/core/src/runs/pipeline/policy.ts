/**
 * Policy: what the agent may do without asking the person. Today the mode
 * the person picked decides everything (Manual, Accept edits, Auto, as in
 * Claude Code), and on the Mac the person's own deny rules carry onto working
 * copies (agent/deny-rules.ts). This stage is where a rule of Anur's own,
 * such as "sending waits for Send", goes; until one does, it defers to the mode.
 */

/** A tool call the agent is about to make. */
export type PolicyCall = { tool: string; input: Record<string, unknown> };

/** "mode": the person's mode decides, as it does today. */
export type PolicyDecision = { kind: "mode" };

export type RunPolicy = { decide(call: PolicyCall): PolicyDecision };

export const policy: RunPolicy = {
  decide: () => ({ kind: "mode" }),
};
