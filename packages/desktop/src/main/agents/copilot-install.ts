import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { COPILOT_HOOK, copilotHome } from "../../agent/copilot-hook.ts";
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
 * Anur in the person's GitHub Copilot CLI, all of it or none, as the Agents
 * switch says: the guard hook that lets Copilot run threads, the `anur` skill
 * in ~/.copilot/skills, and Anur's MCP server, registered through Copilot's
 * own CLI so Anur never edits its config. Each launch rewrites whatever no
 * longer matches the app; a dev build leaves what another working Anur has.
 */

const run = (file: string, args: string[], env?: Record<string, string>) =>
  new Promise<string>((resolve, reject) => {
    execFile(
      file,
      args,
      { timeout: 20_000, encoding: "utf8", env: { ...process.env, ...env } },
      (err, stdout, stderr) => {
        if (err) reject(new Error((stderr || err.message).trim()));
        else resolve(stdout);
      },
    );
  });

export class CopilotInstall implements AgentInstall {
  constructor(
    private readonly d: {
      /** Anur's folder for Copilot, in the app's data. */
      dir: string;
      node: string;
      hook: string;
      /** The person's `copilot`, or null. */
      copilot: () => Promise<string | null>;
      mcp: McpEntry;
      skillFiles: Readonly<Record<string, string>>;
      /** The released app; a dev build leaves another working app's parts alone. */
      release: boolean;
    },
  ) {}

  private hookLeft() {
    return globalHookLeft(COPILOT_HOOK, this.d.dir, this.d.node, this.d.release);
  }

  /** The command Copilot's own `anur` server runs, or null when it has none. */
  private async registered(): Promise<string | null> {
    try {
      const config = JSON.parse(
        await readFile(path.join(copilotHome(), "mcp-config.json"), "utf8"),
      ) as { mcpServers?: { anur?: { command?: string } } };
      return config.mcpServers?.anur?.command ?? null;
    } catch {
      return null;
    }
  }

  private async mcpLeft(): Promise<boolean> {
    return leftToAnother(await this.registered(), this.d.mcp.command, this.d.release);
  }

  /** The skill has no app in it: it goes with whoever has the hook or the server. */
  private async skillLeft(): Promise<boolean> {
    return (await this.hookLeft()) || (await this.mcpLeft());
  }

  private get skillDir() {
    return path.join(copilotHome(), "skills", "anur");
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

  private async register(): Promise<void> {
    const copilot = await this.d.copilot();
    if (!copilot) throw new Error("GitHub Copilot CLI isn't installed on this computer.");
    const { command, args, env } = this.d.mcp;
    // `add` refuses a name it has: the old one goes first, as the app may have moved.
    await run(copilot, ["mcp", "remove", "anur"]).catch(() => undefined);
    await run(copilot, [
      "mcp",
      "add",
      "anur",
      ...Object.entries(env).flatMap(([k, v]) => ["--env", `${k}=${v}`]),
      "--",
      command,
      ...args,
    ]);
  }

  async add(): Promise<void> {
    // Read before any write: writing one part changes who has the rest.
    const [hook, mcp, skill] = [
      await this.hookLeft(),
      await this.mcpLeft(),
      await this.skillLeft(),
    ];
    if (!hook) await installGlobalHook(COPILOT_HOOK, this.d.dir, this.d.node, this.d.hook);
    if (!skill) await this.writeSkill();
    if (!mcp) await this.register();
  }

  async remove(): Promise<void> {
    const [hook, mcp, skill] = [
      await this.hookLeft(),
      await this.mcpLeft(),
      await this.skillLeft(),
    ];
    if (!hook) await removeGlobalHook(COPILOT_HOOK);
    if (!skill) await rm(this.skillDir, { recursive: true, force: true });
    const copilot = mcp || !(await this.registered()) ? null : await this.d.copilot();
    if (copilot) await run(copilot, ["mcp", "remove", "anur"]).catch(() => undefined);
  }

  /** On launch, for Copilot switched on: put back what no longer matches; returns what it fixed. */
  async check(): Promise<string[]> {
    const fixed: string[] = [];
    if (
      !(await this.hookLeft()) &&
      !(await globalHookInstalled(COPILOT_HOOK, this.d.dir, this.d.node, this.d.hook))
    ) {
      await installGlobalHook(COPILOT_HOOK, this.d.dir, this.d.node, this.d.hook);
      fixed.push("hook");
    }
    if (!(await this.skillLeft()) && !(await this.skillCurrent())) {
      await this.writeSkill();
      fixed.push("skill");
    }
    if (!(await this.mcpLeft()) && (await this.registered()) !== this.d.mcp.command) {
      await this.register().catch(() => undefined);
      fixed.push("server");
    }
    return fixed;
  }
}
