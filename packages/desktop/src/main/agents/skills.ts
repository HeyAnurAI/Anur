import { lstat, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isSkill, type AgentCommand } from "@anur/core";
import { copilotHome } from "../../agent/copilot-hook.ts";
import type { AgentId } from "../../shared/agents.ts";
import type { AgentSkill } from "../../shared/ipc-contract.ts";
import { claudeHome } from "../claude-skill/install.ts";
import { opencodeHome } from "./opencode-install.ts";

/**
 * An agent's skills for Settings → Agents (mock: AnurObsidian `engineering/mocks/Mock - Slash
 * List and Agent Skills.html`). What there is comes from the agent itself; which of them the
 * person may remove is read here, from the folders each agent keeps a person's own skills in.
 */
export function skillFolders(agent: AgentId): string[] {
  const home = os.homedir();
  switch (agent) {
    case "claude-code":
      return [path.join(claudeHome().claudeDir, "skills")];
    case "codex":
      return [
        path.join(process.env.CODEX_HOME ?? path.join(home, ".codex"), "skills"),
        path.join(home, ".agents", "skills"),
      ];
    case "kiro":
      return [path.join(home, ".kiro", "skills")];
    case "grok":
      return [path.join(process.env.GROK_HOME ?? path.join(home, ".grok"), "skills")];
    case "copilot":
      return [path.join(copilotHome(), "skills")];
    case "opencode":
      return [path.join(opencodeHome(), "skills")];
    // Not known for the others: theirs are listed, with nothing to remove.
    default:
      return [];
  }
}

/** Anur's own, put back whenever it is missing: switching the agent off takes it out. */
const ANUR_SKILL = /^anur$/i;
/** One folder's name, never a path; a plugin's skill is "plugin:skill", which is no folder's name. */
const FOLDER_NAME = /^(?!\.)[\w.-]+$/;

/** The person's own copy of a skill: its folder, or the link to it. Null when it isn't there. */
async function ownSkill(
  name: string,
  folders: readonly string[],
): Promise<{ at: string; link: boolean } | null> {
  if (!FOLDER_NAME.test(name) || ANUR_SKILL.test(name)) return null;
  for (const folder of folders) {
    const at = path.join(folder, name);
    const entry = await lstat(at).catch(() => null);
    if (!entry) continue;
    const link = entry.isSymbolicLink();
    if (!link && !entry.isDirectory()) continue;
    const skill = await stat(path.join(at, "SKILL.md")).catch(() => null);
    if (skill?.isFile()) return { at, link };
  }
  return null;
}

/** Said by the agent to be from somewhere that isn't the person's own folder. */
const elsewhere = (from: string | null) => from !== null && from !== "user";

const FROM: Record<string, string> = {
  user: "Yours",
  project: "Project",
  workspace: "Project",
  local: "Project",
  plugin: "Plugin",
  "claude.ai sync": "claude.ai",
  bundled: "Built in",
};

/** The skills among what an agent offers, by name, each with where it's from and whether it can go. */
export async function skillsOf(
  commands: readonly AgentCommand[],
  folders: readonly string[],
): Promise<AgentSkill[]> {
  const skills = await Promise.all(
    commands.filter(isSkill).map(async (c): Promise<AgentSkill> => {
      const own = elsewhere(c.from) ? null : await ownSkill(c.name, folders);
      return {
        name: c.name,
        description: c.description,
        from: own ? "Yours" : c.from === null ? null : (FROM[c.from] ?? c.from),
        remove: own ? (own.link ? "link" : "trash") : null,
      };
    }),
  );
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Take one of the person's own skills out: its folder goes to the Trash, and a link goes alone,
 * its folder left where it is. Returns why not, or null once it's gone.
 */
export async function removeSkill(
  name: string,
  folders: readonly string[],
  trash: (at: string) => Promise<void>,
): Promise<string | null> {
  const own = await ownSkill(name, folders);
  if (!own) return "That skill isn't in your own skills folder any more.";
  try {
    if (own.link) await rm(own.at);
    else await trash(own.at);
    return null;
  } catch (e) {
    return `It couldn't be removed: ${e instanceof Error ? e.message : String(e)}`;
  }
}
