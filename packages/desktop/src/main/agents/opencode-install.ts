import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { leftToAnother } from "../../agent/hookup-owner.ts";
import type { McpEntry } from "../claude-skill/install.ts";
import type { AgentInstall } from "./installs.ts";

/**
 * Anur in the person's OpenCode, all of it or none, as the Agents switch says:
 * the `anur` skill in OpenCode's skills folder and Anur's MCP server. Threads
 * need neither (their guard is a plugin in Anur's own config folder); a
 * terminal's OpenCode does. The server is added through OpenCode's own CLI;
 * it has no command to take one out, so that edits its config, and only one
 * that reads as plain JSON. A dev build leaves what another working Anur has.
 */

const run = (file: string, args: string[]) =>
  new Promise<string>((resolve, reject) => {
    execFile(file, args, { timeout: 20_000, encoding: "utf8" }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).trim()));
      else resolve(stdout);
    });
  });

/** OpenCode's own config folder: `$XDG_CONFIG_HOME/opencode`, else ~/.config/opencode. */
export const opencodeHome = () =>
  path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "opencode");

type Config = { mcp?: Record<string, { command?: string[] } | undefined> } & Record<
  string,
  unknown
>;

export class OpencodeInstall implements AgentInstall {
  constructor(
    private readonly d: {
      /** The person's `opencode`, or null. */
      opencode: () => Promise<string | null>;
      mcp: McpEntry;
      skillFiles: Readonly<Record<string, string>>;
      /** The released app; a dev build leaves another working app's parts alone. */
      release: boolean;
      /** Where problems are said: a config Anur won't rewrite. */
      warn?: (message: string) => void;
    },
  ) {}

  private get skillDir() {
    return path.join(opencodeHome(), "skills", "anur");
  }

  /** The person's global config, as its file and text, with what it says when it reads as JSON. */
  private async config(): Promise<{ file: string; text: string; json: Config | null } | null> {
    for (const name of ["opencode.jsonc", "opencode.json"]) {
      const file = path.join(opencodeHome(), name);
      const text = await readFile(file, "utf8").catch(() => null);
      if (text === null) continue;
      try {
        return { file, text, json: JSON.parse(text) as Config };
      } catch {
        return { file, text, json: null };
      }
    }
    return null;
  }

  /** The program OpenCode's `anur` server runs, or null when it has none. */
  private async registered(): Promise<string | null> {
    return (await this.config())?.json?.mcp?.anur?.command?.[0] ?? null;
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
    const opencode = await this.d.opencode();
    if (!opencode) throw new Error("OpenCode isn't installed on this computer.");
    const { command, args, env } = this.d.mcp;
    await run(opencode, [
      "mcp",
      "add",
      "anur",
      ...Object.entries(env).flatMap(([k, v]) => ["--env", `${k}=${v}`]),
      "--",
      command,
      ...args,
    ]);
  }

  /** Take Anur's server out of the config, when it reads as plain JSON; else say why not. */
  private async unregister(): Promise<void> {
    const c = await this.config();
    if (!c?.json?.mcp?.anur) return;
    const { anur: _gone, ...rest } = c.json.mcp;
    await writeFile(c.file, `${JSON.stringify({ ...c.json, mcp: rest }, null, 2)}\n`);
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
    const c = await this.config();
    if (c && !c.json && c.text.includes('"anur"'))
      this.d.warn?.(
        `Anur's MCP server is still in ${c.file}: it has comments, so Anur didn't rewrite it. Remove its "anur" entry under "mcp" yourself.`,
      );
    await this.unregister();
  }

  /** On launch, for OpenCode switched on: put back what no longer matches; returns what it fixed. */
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
