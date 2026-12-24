import {
  AGY_MIN,
  atLeast,
  CODEX_MIN,
  COPILOT_MIN,
  GROK_MIN,
  KIRO_MIN,
  OPENCODE_MIN,
} from "../../agent/adapters.ts";
import {
  type ClaudeLook,
  agyVersion,
  claudeVersion,
  codexVersion,
  copilotVersion,
  findAgy,
  findCodex,
  findCopilot,
  findGrok,
  findKiro,
  findOpencode,
  opencodeVersion,
  grokVersion,
  kiroVersion,
  loginPath,
  lookForClaude,
} from "../../agent/find-claude.ts";
import {
  AGENT_IDS,
  AGENTS,
  CLAUDE_POWERSHELL_INSTALL,
  type AgentId,
  type Listed,
} from "../../shared/agents.ts";
import type { AgentRow } from "../../shared/ipc-contract.ts";

/**
 * Settings → Agents: every agent that can run threads, found on this Mac or
 * not, with its version and, when it can't run, the one thing to do about it.
 */
export async function agentRows(
  on: readonly AgentId[],
  /** Told what each look for Claude Code found, so the caller can log it. */
  note?: (look: ClaudeLook) => void,
): Promise<AgentRow[]> {
  const pathEnv = await loginPath();
  const rows = AGENT_IDS.filter((id) => AGENTS[id].listed === "available").map(async (id) => {
    const base = { id, name: AGENTS[id].name, on: on.includes(id), soon: false, install: null };
    if (id === "kiro") {
      const kiro = await findKiro(pathEnv);
      const version = kiro ? await kiroVersion(kiro) : null;
      if (!kiro)
        return { ...base, ready: false, version, fix: "Install Kiro CLI, then run kiro-cli login" };
      if (!version || !atLeast(version, KIRO_MIN))
        return {
          ...base,
          ready: false,
          version,
          fix: `Needs Kiro CLI ${KIRO_MIN} or later. Run kiro-cli update`,
        };
      return { ...base, ready: true, version, fix: null };
    }
    if (id === "opencode") {
      const opencode = await findOpencode(pathEnv);
      const version = opencode ? await opencodeVersion(opencode) : null;
      if (!opencode) return { ...base, ready: false, version, fix: "Install OpenCode" };
      if (!version || !atLeast(version, OPENCODE_MIN))
        return {
          ...base,
          ready: false,
          version,
          fix: `Needs OpenCode ${OPENCODE_MIN} or later. Run opencode upgrade`,
        };
      return { ...base, ready: true, version, fix: null };
    }
    if (id === "copilot") {
      const copilot = await findCopilot(pathEnv);
      const version = copilot ? await copilotVersion(copilot) : null;
      if (!copilot)
        return {
          ...base,
          ready: false,
          version,
          fix: "Install GitHub Copilot CLI, then run copilot login",
        };
      if (!version || !atLeast(version, COPILOT_MIN))
        return {
          ...base,
          ready: false,
          version,
          fix: `Needs GitHub Copilot CLI ${COPILOT_MIN} or later. Run copilot update`,
        };
      return { ...base, ready: true, version, fix: null };
    }
    if (id === "codex") {
      const codex = await findCodex(pathEnv);
      const version = codex ? await codexVersion(codex) : null;
      if (!codex)
        return { ...base, ready: false, version, fix: "Install Codex, then run codex login" };
      if (!version || !atLeast(version, CODEX_MIN))
        return {
          ...base,
          ready: false,
          version,
          fix: `Needs Codex ${CODEX_MIN} or later. Run codex update`,
        };
      return { ...base, ready: true, version, fix: null };
    }
    if (id === "antigravity") {
      const agy = await findAgy(pathEnv);
      const version = agy ? await agyVersion(agy) : null;
      if (!agy)
        return {
          ...base,
          ready: false,
          version,
          fix: "Install Google's Antigravity CLI, then run agy login",
        };
      if (!version || !atLeast(version, AGY_MIN))
        return {
          ...base,
          ready: false,
          version,
          fix: `Needs Antigravity CLI ${AGY_MIN} or later. Run agy update`,
        };
      return { ...base, ready: true, version, fix: null };
    }
    if (id === "grok") {
      const grok = await findGrok(pathEnv);
      const version = grok ? await grokVersion(grok) : null;
      if (!grok)
        return { ...base, ready: false, version, fix: "Install Grok, then run grok login" };
      if (!version || !atLeast(version, GROK_MIN))
        return {
          ...base,
          ready: false,
          version,
          fix: `Needs Grok ${GROK_MIN} or later. Run grok update`,
        };
      return { ...base, ready: true, version, fix: null };
    }
    const look = await lookForClaude(pathEnv);
    note?.(look);
    const version = look.claude ? await claudeVersion(look.claude) : null;
    return look.claude
      ? { ...base, ready: true, version, fix: null }
      : {
          ...base,
          ready: false,
          version,
          fix: look.npm
            ? "Anur can't run Claude Code installed with npm."
            : "You don't have Claude Code installed.",
          install: AGENTS[id].install,
          command: claudeInstallLine(),
        };
  });
  // Switched on but not here to run, such as Claude Code before it's installed: off, with its fix.
  const found = (await Promise.all(rows)).map((r) => ({ ...r, on: r.on && r.ready }));
  return [
    ...found,
    ...SOON.map((id) => ({
      id,
      name: AGENTS[id].name,
      on: false,
      ready: false,
      soon: true,
      version: null,
      fix: null,
      install: null,
    })),
  ];
}

/** The one line that installs Claude Code, where its maker gives one: Windows' PowerShell. */
export const claudeInstallLine = (platform: NodeJS.Platform = process.platform) =>
  platform === "win32" ? CLAUDE_POWERSHELL_INSTALL : null;

/** Agents listed as coming (shared/agents.ts says which). */
const SOON = AGENT_IDS.filter((id) => (AGENTS[id].listed as Listed) === "soon");

/** How long what was found of each agent is kept: each look runs every agent's --version. */
const FOUND_MS = 30_000;
let found: { at: number; key: string; rows: Promise<AgentRow[]> } | null = null;

/**
 * The agents as Settings lists them, looked for again at most every 30 s, so a window
 * can ask each time it comes back and see one removed or installed meanwhile.
 * `fresh` looks now, as after a switch.
 */
export function agentRowsKept(
  on: readonly AgentId[],
  fresh = false,
  /** Told what each look for Claude Code found (`agentRows`). */
  note?: (look: ClaudeLook) => void,
): Promise<AgentRow[]> {
  const key = on.join(",");
  if (!fresh && found && found.key === key && Date.now() - found.at < FOUND_MS) return found.rows;
  const rows = agentRows(on, note);
  found = { at: Date.now(), key, rows };
  // A look that failed is never kept.
  rows.catch(() => {
    if (found?.rows === rows) found = null;
  });
  return rows;
}
