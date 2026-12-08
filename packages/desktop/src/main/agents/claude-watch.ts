import type { ClaudeLook } from "../../agent/find-claude.ts";

export type ClaudeWatchDeps = {
  log: (level: "info" | "warn", line: string) => void;
  /** Every window's chat card and status bar read the agents again. */
  changed: () => void;
  /** Whether Claude Code is switched on in Settings. */
  on: () => boolean;
  /** Puts Anur into Claude Code, as a launch would. */
  sync: () => Promise<void>;
  /** Connects again when the last try failed for want of Claude Code. */
  reconnect: () => void;
};

/**
 * Every look for Claude Code passes through the function this returns. The log
 * names where it was found, or every place looked, once per change. One
 * installed while Anur is open gets what a launch would have given it.
 */
export function claudeWatch(d: ClaudeWatchDeps): (look: ClaudeLook) => void {
  let said: string | null = null;
  let here: boolean | null = null;
  return (look) => {
    const line = look.claude
      ? `Claude Code found at ${look.claude}`
      : `Claude Code not found${look.npm ? `; an npm copy Anur can't start is at ${look.npm}` : ""}; looked in ${look.looked.join("; ")}`;
    if (line !== said) d.log("info", line);
    said = line;
    const was = here;
    here = look.claude !== null;
    if (was !== null && was !== here) d.changed();
    if (was !== false || !here || !d.on()) return;
    void d.sync().catch((e: unknown) => {
      d.log("warn", `Claude Code: ${(e as Error).message}`);
    });
    d.reconnect();
  };
}
