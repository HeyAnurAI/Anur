/**
 * Claude Code's own tools a thinking chat gets; an Execute or Fact-check gets
 * them all. Every tool's definition rides on every prompt: all of them cost
 * ~38.7k tokens a prompt, these ~24k (measured 2026-12-04, Sonnet 5.5). Skill
 * is the dear one (~11k, the installed skills' list), kept so a folder's own
 * skills still run; ToolSearch keeps connected tools loading on demand. Agent stays:
 * asking for subagents works as it does in Claude Code ("Never less able", 2026-12-12).
 */
export const THINKING_TOOLS: readonly string[] = [
  "Read",
  "Edit",
  "Write",
  "Glob",
  "Grep",
  "WebSearch",
  "WebFetch",
  "ToolSearch",
  "Skill",
  "Bash",
  "Agent",
];
