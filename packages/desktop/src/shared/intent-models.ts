import type { AgentId } from "./agents.ts";

/**
 * The model each agent reads a told line with (docs/patterns.md, Actions): a
 * word found in the name of one of the agent's own models, or null for the
 * agent's default. Chosen by the test in evals/intent: on Claude Code, Sonnet
 * read 112 of 115 lines right in under a second, Haiku 105. An agent not yet
 * tested keeps its default until it is.
 */
export const INTENT_MODEL: Record<AgentId, string | null> = {
  "claude-code": "sonnet",
  kiro: null,
  grok: null,
  copilot: null,
  opencode: null,
  codex: null,
  antigravity: null,
  "gemini-cli": null,
};
