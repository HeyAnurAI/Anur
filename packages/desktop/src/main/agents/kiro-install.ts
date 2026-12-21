import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { leftToAnother } from "../../agent/hookup-owner.ts";
import {
  installKiroHook,
  kiroHookInstalled,
  kiroHookLeft,
  removeKiroHook,
} from "../../agent/kiro-hook.ts";
import type { McpEntry } from "../claude-skill/install.ts";
import type { AgentInstall } from "./installs.ts";

/**
 * Anur in the person's Kiro, all of it or none, as the Agents switch says:
 * the guard hook that lets Kiro run threads, the `anur` skill, and Anur's MCP
 * server, registered through Kiro's own CLI so Anur never edits its config.
 * Each launch rewrites whatever no longer matches the app; a dev build
 * leaves what another working Anur has.
 */

const run = (file: string, args: string[]) =>
  new Promise<string>((resolve, reject) => {
    execFile(file, args, { timeout: 20_000, encoding: "utf8" }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).trim()));
      else resolve(stdout);
    });
  });

export class KiroInstall implements AgentInstall {
  constructor(
    private readonly d: {
      /** Anur's folder for Kiro, in the app's data. */
      dir: string;
      node: string;
      hook: string;
      /** The person's `kiro-cli`, or null. */
      kiro: () => Promise<string | null>;
      mcp: McpEntry;
      skillFiles: Readonly<Record<string, string>>;
      /** `~/.kiro/skills`, or a stand-in for checks. */
      skillsDir?: string;
      /** The released app; a dev build leaves another working app's parts alone. */
      release: boolean;
    },
  ) {}

  private hookLeft() {
    return kiroHookLeft(this.d.dir, this.d.node, this.d.release);
  }

  private async mcpLeft(): Promise<boolean> {
    let named: string | null = null;
    try {
      const file = path.join(os.homedir(), ".kiro", "settings", "mcp.json");
      const config = JSON.parse(await readFile(file, "utf8")) as {
        mcpServers?: { anur?: { command?: string } };
      };
      named = config.mcpServers?.anur?.command ?? null;
    } catch {
      // No config yet, so nobody has it.
    }
    return leftToAnother(named, this.d.mcp.command, this.d.release);
  }

  /** The skill has no app in it: it goes with whoever has the hook or the server. */
  private async skillLeft(): Promise<boolean> {
    return (await this.hookLeft()) || (await this.mcpLeft());
  }

  private async writeSkill(): Promise<void> {
    await mkdir(this.skillDir, { recursive: true });
    for (const [rel, text] of Object.entries(this.d.skillFiles)) {
      await mkdir(path.dirname(path.join(this.skillDir, rel)), { recursive: true });
      await writeFile(path.join(this.skillDir, rel), text);
    }
  }

  private get skillDir() {
    return path.join(this.d.skillsDir ?? path.join(os.homedir(), ".kiro", "skills"), "anur");
  }

  private async skillCurrent(): Promise<boolean> {
    for (const [rel, text] of Object.entries(this.d.skillFiles))
      if ((await readFile(path.join(this.skillDir, rel), "utf8").catch(() => null)) !== text)
        return false;
    return true;
  }

  private async register(): Promise<void> {
    const kiro = await this.d.kiro();
    if (!kiro) throw new Error("Kiro CLI isn't installed on this computer.");
    const { command, args, env } = this.d.mcp;
    await run(kiro, [
      "mcp",
      "add",
      "--name",
      "anur",
      "--scope",
      "global",
      "--command",
      command,
      "--args",
      JSON.stringify(args),
      ...Object.entries(env).flatMap(([k, v]) => ["--env", `${k}=${v}`]),
      "--force",
    ]);
  }

  async add(): Promise<void> {
    // Read before any write: writing one part changes who has the rest.
    const [hook, mcp, skill] = [
      await this.hookLeft(),
      await this.mcpLeft(),
      await this.skillLeft(),
    ];
    if (!hook) await installKiroHook(this.d.dir, this.d.node, this.d.hook);
    if (!skill) await this.writeSkill();
    if (!mcp) await this.register();
  }

  async remove(): Promise<void> {
    const [hook, mcp, skill] = [
      await this.hookLeft(),
      await this.mcpLeft(),
      await this.skillLeft(),
    ];
    if (!hook) await removeKiroHook();
    if (!skill) await rm(this.skillDir, { recursive: true, force: true });
    const kiro = mcp ? null : await this.d.kiro();
    if (kiro)
      await run(kiro, ["mcp", "remove", "--name", "anur", "--scope", "global"]).catch(
        () => undefined,
      );
  }

  /** On launch, for Kiro switched on: put back what no longer matches; returns what it fixed. */
  async check(): Promise<string[]> {
    const fixed: string[] = [];
    const skillLeft = await this.skillLeft();
    if (
      !(await this.hookLeft()) &&
      !(await kiroHookInstalled(this.d.dir, this.d.node, this.d.hook))
    ) {
      await installKiroHook(this.d.dir, this.d.node, this.d.hook);
      fixed.push("hook");
    }
    if (!skillLeft && !(await this.skillCurrent())) {
      await this.writeSkill();
      fixed.push("skill");
    }
    // Re-registered every launch, as the app moves or updates; it doesn't hold the launch up.
    void this.refreshMcp();
    return fixed;
  }

  /** The re-registration under way, if any: a second call joins it rather than racing it. */
  private refreshing: Promise<void> | null = null;

  /** Re-register the MCP server, as the app moved or updated; failures wait for the next launch. */
  refreshMcp(): Promise<void> {
    this.refreshing ??= (async () => {
      if (await this.mcpLeft()) return;
      await this.register().catch(() => undefined);
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }
}
