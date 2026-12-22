import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { leftToAnother } from "../../agent/hookup-owner.ts";
import type { McpEntry } from "../claude-skill/install.ts";
import type { AgentInstall } from "./installs.ts";

/**
 * Anur in the person's Codex, all of it or none, as the Agents switch says:
 * the `anur` skill in ~/.codex/skills and Anur's MCP server, registered
 * through Codex's own CLI so Anur never edits its config. Threads need
 * neither (their guard comes in Codex's start-up flags, their tools per
 * session); a terminal's Codex does. A dev build leaves what another working
 * Anur has.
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

export class CodexInstall implements AgentInstall {
  constructor(
    private readonly d: {
      /** The person's `codex`, or null. */
      codex: () => Promise<string | null>;
      mcp: McpEntry;
      skillFiles: Readonly<Record<string, string>>;
      /** Codex's home (`$CODEX_HOME`), or a stand-in for checks: ~/.codex by default. */
      home?: string;
      /** The released app; a dev build leaves another working app's parts alone. */
      release: boolean;
    },
  ) {}

  private get home() {
    return this.d.home ?? process.env.CODEX_HOME ?? path.join(os.homedir(), ".codex");
  }

  private get skillDir() {
    return path.join(this.home, "skills", "anur");
  }

  /** Codex's CLI, run on this install's home. */
  private async codex(args: string[]): Promise<string> {
    const codex = await this.d.codex();
    if (!codex) throw new Error("Codex isn't installed on this computer.");
    return run(codex, args, this.d.home ? { CODEX_HOME: this.d.home } : undefined);
  }

  /** The command Codex's own `anur` server runs, or null when it has none. */
  private async registered(): Promise<string | null> {
    try {
      const server = JSON.parse(await this.codex(["mcp", "get", "anur", "--json"])) as {
        transport?: { command?: string };
      };
      return server.transport?.command ?? null;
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
    // `add` replaces a server of the same name, so the app may move or update.
    await this.codex([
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
    // The skill has no app in it: it goes with whoever has the server.
    if (await this.mcpLeft()) return;
    await this.writeSkill();
    await this.register();
  }

  async remove(): Promise<void> {
    if (await this.mcpLeft()) return;
    await rm(this.skillDir, { recursive: true, force: true });
    if (await this.registered()) await this.codex(["mcp", "remove", "anur"]).catch(() => undefined);
  }

  /** On launch, for Codex switched on: put back what no longer matches; returns what it fixed. */
  async check(): Promise<string[]> {
    if (await this.mcpLeft()) return [];
    const fixed: string[] = [];
    if (!(await this.skillCurrent())) {
      await this.writeSkill();
      fixed.push("skill");
    }
    if ((await this.registered()) !== this.d.mcp.command) {
      await this.register().catch(() => undefined);
      fixed.push("server");
    }
    return fixed;
  }
}
