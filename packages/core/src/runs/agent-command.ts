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

/** A command or skill an agent offers, as the library lists it (`@heyanurai/agents`, `Command`). */
export type AgentCommand = {
  /** Its name with no sign before it: "pdf". People type it after a slash, whatever their agent. */
  name: string;
  /** What runs it in that agent: "/review" in Claude Code, "$pdf" in Codex. */
  invoke: string;
  description: string | null;
  /** What it takes after its name, in the agent's words. */
  hint: string | null;
  kind: "command" | "skill" | "agent" | null;
  /** Where it was installed, where the agent says so: "user", "project". */
  from: string | null;
};

/** What Anur has controls of its own for, so its list leaves them out: typed, they still go to the agent. */
const ANUR_HAS = new Set([
  "model",
  "effort",
  "fast",
  "rename",
  "config",
  "output-style",
  "login",
  "logout",
  "remote-control",
]);

/** The agent's commands the chat's `/` list shows. */
export const offeredCommands = (commands: readonly AgentCommand[]): AgentCommand[] =>
  commands.filter((c) => !ANUR_HAS.has(c.name) || isSkill(c));

/** Whether it is a skill someone installed, rather than one of the agent's own commands. */
export const isSkill = (c: Pick<AgentCommand, "kind" | "from">): boolean =>
  c.kind === "skill" || (c.kind === null && c.from !== null);

/**
 * The agent's command a message runs, and the words it is given: only when the message starts
 * with a slash and the name of one it offers, so "and/or", a path and a date stay words. A name
 * that is Anur's too, such as Codex's own /plan, is the agent's only when `picked` from its
 * part of the list (`invoke`).
 */
export function commandOf(
  message: string,
  commands: readonly AgentCommand[],
  picked?: string,
): { command: AgentCommand; input: string } | null {
  const m = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(message.trim());
  const name = m?.[1];
  if (!name) return null;
  const input = m[2] ?? "";
  const own = commands.filter((c) => c.name === name);
  const command = picked
    ? own.find((c) => c.invoke === picked)
    : ANUR_OWN.has(name.toLowerCase())
      ? undefined
      : own[0];
  return command ? { command, input } : null;
}
