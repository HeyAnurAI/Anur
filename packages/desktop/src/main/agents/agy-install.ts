import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AGY_HOOK, agyPluginDir } from "../../agent/agy-hook.ts";
import {
  globalHookInstalled,
  globalHookLeft,
  installGlobalHook,
  removeGlobalHook,
} from "../../agent/global-hook.ts";
import { leftToAnother } from "../../agent/hookup-owner.ts";
import type { McpEntry } from "../claude-skill/install.ts";
import type { AgentInstall } from "./installs.ts";

/**
 * Anur in the person's Antigravity CLI (`agy`), all of it or none, as the Agents
 * switch says: one plugin of Anur's own in ~/.gemini/config/plugins/, holding
 * the guard hook that lets it run threads, the `anur` skill and Anur's MCP
 * server (spike on agy 1.6.4, 2026-12-24). Nothing of the person's is edited:
 * switched off, the folder goes. Each launch rewrites whatever no longer
 * matches the app; a dev build leaves what another working Anur has.
 */
export class AgyInstall implements AgentInstall {
  constructor(
    private readonly d: {
      /** Anur's folder for Antigravity, in the app's data. */
      dir: string;
      node: string;
      hook: string;
      mcp: McpEntry;
      skillFiles: Readonly<Record<string, string>>;
      /** The released app; a dev build leaves another working app's parts alone. */
      release: boolean;
    },
  ) {}

  private get skillDir() {
    return path.join(agyPluginDir(), "skills", "anur");
  }

  private get mcpFile() {
    return path.join(agyPluginDir(), "mcp_config.json");
  }

  private get mcpText() {
    const { command, args, env } = this.d.mcp;
    return `${JSON.stringify({ mcpServers: { anur: { command, args, env } } }, null, 2)}\n`;
  }

  private hookLeft() {
    return globalHookLeft(AGY_HOOK, this.d.dir, this.d.node, this.d.release);
  }

  private async mcpLeft(): Promise<boolean> {
    let named: string | null = null;
    try {
      const config = JSON.parse(await readFile(this.mcpFile, "utf8")) as {
        mcpServers?: { anur?: { command?: string } };
      };
      named = config.mcpServers?.anur?.command ?? null;
    } catch {
      // No file yet, so nobody has it.
    }
    return leftToAnother(named, this.d.mcp.command, this.d.release);
  }

  /** The skill has no app in it: it goes with whoever has the hook or the server. */
  private async skillLeft(): Promise<boolean> {
    return (await this.hookLeft()) || (await this.mcpLeft());
  }

  private async writeSkill(): Promise<void> {
    for (const [rel, text] of Object.entries(this.d.skillFiles)) {
      await mkdir(path.dirname(path.join(this.skillDir, rel)), { recursive: true });
      await writeFile(path.join(this.skillDir, rel), text);
    }
  }

  private async skillCurrent(): Promise<boolean> {
    for (const [rel, text] of Object.entries(this.d.skillFiles))
      if ((await readFile(path.join(this.skillDir, rel), "utf8").catch(() => null)) !== text)
        return false;
    return true;
  }

  private async writeMcp(): Promise<void> {
    await mkdir(agyPluginDir(), { recursive: true });
    await writeFile(this.mcpFile, this.mcpText);
  }

  async add(): Promise<void> {
    // Read before any write: writing one part changes who has the rest.
    const [hook, mcp, skill] = [
      await this.hookLeft(),
      await this.mcpLeft(),
      await this.skillLeft(),
    ];
    if (!hook) await installGlobalHook(AGY_HOOK, this.d.dir, this.d.node, this.d.hook);
    if (!skill) await this.writeSkill();
    if (!mcp) await this.writeMcp();
  }

  async remove(): Promise<void> {
    const [hook, mcp] = [await this.hookLeft(), await this.mcpLeft()];
    // Nothing of another Anur's in it: the whole plugin goes, its rules with it.
    if (!hook && !mcp) {
      await rm(agyPluginDir(), { recursive: true, force: true });
      return;
    }
    if (!hook) await removeGlobalHook(AGY_HOOK);
    if (!mcp) await rm(this.mcpFile, { force: true });
  }

  /** On launch, for Antigravity switched on: put back what no longer matches; returns what it fixed. */
  async check(): Promise<string[]> {
    const fixed: string[] = [];
    const [hook, mcp, skill] = [
      await this.hookLeft(),
      await this.mcpLeft(),
      await this.skillLeft(),
    ];
    if (!hook && !(await globalHookInstalled(AGY_HOOK, this.d.dir, this.d.node, this.d.hook))) {
      await installGlobalHook(AGY_HOOK, this.d.dir, this.d.node, this.d.hook);
      fixed.push("hook");
    }
    if (!skill && !(await this.skillCurrent())) {
      await this.writeSkill();
      fixed.push("skill");
    }
    if (!mcp && (await readFile(this.mcpFile, "utf8").catch(() => null)) !== this.mcpText) {
      await this.writeMcp();
      fixed.push("server");
    }
    return fixed;
  }
}
