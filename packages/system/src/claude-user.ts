import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderBlock, withBlock, type CommittedEntry } from "@anur/core";

/**
 * Decisions a person kept for everywhere (18.3), in Claude Code's own user
 * `CLAUDE.md` (`~/.claude/CLAUDE.md`, or inside `CLAUDE_CONFIG_DIR`), which
 * every session reads in every folder: the same block markers, so the
 * person's own text there is never touched. Nothing is written when Claude
 * Code isn't set up on this Mac. Whether it changed.
 */
export function writeUserClaudeMd(
  entries: readonly CommittedEntry[],
  claudeDir: string = process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"),
): boolean {
  if (!existsSync(claudeDir)) return false;
  const file = path.join(claudeDir, "CLAUDE.md");
  let now: string | null;
  try {
    now = readFileSync(file, "utf8");
  } catch {
    now = null;
  }
  const next = withBlock(now, renderBlock(entries, "everywhere"));
  if (next === null || next === now) return false;
  writeFileSync(file, next);
  return true;
}

/** Where each other agent keeps its user-level instructions; a test passes its own. */
export type AgentHomes = { copilot: string; opencode: string; kiro: string };

export const agentHomes = (env = process.env, home = os.homedir()): AgentHomes => ({
  copilot: env.COPILOT_HOME ?? path.join(home, ".copilot"),
  opencode: path.join(env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "opencode"),
  kiro: path.join(home, ".kiro"),
});

/** The block put in a file of the person's, their own text kept; whether it changed. */
function blockIn(file: string, block: string | null): boolean {
  let now: string | null;
  try {
    now = readFileSync(file, "utf8");
  } catch {
    now = null;
  }
  const next = withBlock(now, block, "everywhere");
  if (next === null || next === now) return false;
  writeFileSync(file, next);
  return true;
}

/**
 * The same decisions for every other agent that reads a user-level file of
 * its own (2026-12-10), only where that agent is set up on this Mac:
 * - Copilot CLI: `~/.copilot/copilot-instructions.md` (or in `COPILOT_HOME`).
 * - OpenCode: its `AGENTS.md`, only when the person has one; without it
 *   OpenCode reads `~/.claude/CLAUDE.md`, which has them already, and making
 *   one would stop that.
 * - Kiro: a global steering file of Anur's own, `~/.kiro/steering/anur-decisions.md`,
 *   taken away when none are left.
 * Grok's user-level files aren't documented, so it has none. The files changed.
 */
export function writeUserAgentFiles(
  entries: readonly CommittedEntry[],
  homes: AgentHomes = agentHomes(),
): string[] {
  const block = renderBlock(entries, "everywhere");
  const changed: string[] = [];
  const copilot = path.join(homes.copilot, "copilot-instructions.md");
  if (existsSync(homes.copilot) && blockIn(copilot, block)) changed.push(copilot);
  const opencode = path.join(homes.opencode, "AGENTS.md");
  if (existsSync(opencode) && blockIn(opencode, block)) changed.push(opencode);
  if (existsSync(homes.kiro)) {
    const kiro = path.join(homes.kiro, "steering", "anur-decisions.md");
    const want = block ? `---\ninclusion: always\n---\n\n${block}\n` : null;
    const now = existsSync(kiro) ? readFileSync(kiro, "utf8") : null;
    if (want !== now) {
      if (want === null) rmSync(kiro, { force: true });
      else {
        mkdirSync(path.dirname(kiro), { recursive: true });
        writeFileSync(kiro, want);
      }
      changed.push(kiro);
    }
  }
  return changed;
}

/** Decisions kept for everywhere, in every agent's user-level file this Mac has. */
export function writeEverywhere(entries: readonly CommittedEntry[]): void {
  // Each on its own: one agent's file that can't be written never holds back another's.
  for (const write of [writeUserClaudeMd, writeUserAgentFiles])
    try {
      write(entries);
    } catch {
      // Caught up on the next change.
    }
}
