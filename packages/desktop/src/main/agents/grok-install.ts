import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { leftToAnother } from "../../agent/hookup-owner.ts";
import type { McpEntry } from "../claude-skill/install.ts";
import type { AgentInstall } from "./installs.ts";

/**
 * Anur in the person's Grok, all of it or none, as the Agents switch says:
 * the `anur` skill in ~/.grok/skills and Anur's MCP server, registered
 * through Grok's own CLI so Anur never edits its config. Threads need
 * neither (their guard and tools come per session); a terminal's Grok does.
 * Grok's own copies win over Claude Code's of the same name, so the two
 * never clash. A dev build leaves what another working Anur has.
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

export class GrokInstall implements AgentInstall {
  constructor(
    private readonly d: {
      /** The person's `grok`, or null. */
      grok: () => Promise<string | null>;
      mcp: McpEntry;
      skillFiles: Readonly<Record<string, string>>;
      /** Grok's home (`$GROK_HOME`), or a stand-in for checks: ~/.grok by default. */
      home?: string;
      /** The released app; a dev build leaves another working app's parts alone. */
      release: boolean;
    },
  ) {}

  private get home() {
    return this.d.home ?? path.join(os.homedir(), ".grok");
  }

  private get skillDir() {
    return path.join(this.home, "skills", "anur");
  }

  /** Grok's CLI, run on this install's home. */
  private async grok(args: string[]): Promise<string> {
    const grok = await this.d.grok();
    if (!grok) throw new Error("Grok isn't installed on this computer.");
    return run(grok, args, this.d.home ? { GROK_HOME: this.d.home } : undefined);
  }

  /** The command Grok's own `anur` server runs, or null when it has none. */
  private async registered(): Promise<string | null> {
    try {
      const servers = JSON.parse(await this.grok(["mcp", "list", "--json"])) as {
        name?: string;
        scope?: string;
        command?: string;
      }[];
      return servers.find((s) => s.name === "anur" && s.scope === "user")?.command ?? null;
    } catch {
      return null;
    }
  }

  private async mcpLeft(): Promise<boolean> {
    return leftToAnother(await this.registered(), this.d.mcp.command, this.d.release);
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
    const { command, args, env } = this.d.mcp;
    await this.grok([
      "mcp",
      "add",
      "anur",
      command,
      "--scope",
      "user",
      ...Object.entries(env).flatMap(([k, v]) => ["--env", `${k}=${v}`]),
      "--",
      ...args,
    ]);
  }

  async add(): Promise<void> {
    // The skill has no app in it: it goes with whoever has the server.
    if (await this.mcpLeft()) return;
    await this.writeSkill();
    await this.register();
  }

  async remove(): Promise<void> {
    if (await this.mcpLeft()) return;
    await rm(this.skillDir, { recursive: true, force: true });
    if (await this.registered())
      await this.grok(["mcp", "remove", "anur", "--scope", "user"]).catch(() => undefined);
  }

  /** On launch, for Grok switched on: put back what no longer matches; returns what it fixed. */
  async check(): Promise<string[]> {
    if (await this.mcpLeft()) return [];
    const fixed: string[] = [];
    if (!(await this.skillCurrent())) {
      await this.writeSkill();
      fixed.push("skill");
    }
    // Re-registered every launch, as the app moves or updates; a failure waits for the next.
    const before = await this.registered();
    await this.register().catch(() => undefined);
    if (before !== this.d.mcp.command) fixed.push("server");
    return fixed;
  }
}
