import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OpencodeInstall } from "./opencode-install.ts";

/** A stand-in `opencode`: `mcp add` writes the server into its jsonc config, as the real one does. */
async function fakeOpencode(dir: string): Promise<string> {
  const bin = path.join(dir, "opencode");
  await writeFile(
    bin,
    `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const args = process.argv.slice(2);
if (args[0] !== "mcp" || args[1] !== "add") process.exit(0);
const home = path.join(process.env.XDG_CONFIG_HOME, "opencode");
fs.mkdirSync(home, { recursive: true });
const dash = args.indexOf("--");
const environment = {};
for (let i = 3; i < dash; i++) if (args[i] === "--env") { const [k, v] = args[++i].split("="); environment[k] = v; }
const file = path.join(home, "opencode.jsonc");
const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
config.mcp = { ...(config.mcp ?? {}), [args[2]]: { type: "local", command: args.slice(dash + 1), environment } };
fs.writeFileSync(file, JSON.stringify(config, null, 2));
`,
  );
  await chmod(bin, 0o755);
  return bin;
}

describe("Anur in the person's OpenCode", () => {
  let xdg: string;
  const was = process.env.XDG_CONFIG_HOME;
  const warned: string[] = [];
  let install: OpencodeInstall;
  beforeEach(async () => {
    xdg = await mkdtemp(path.join(tmpdir(), "anur-opencode-xdg-"));
    process.env.XDG_CONFIG_HOME = xdg;
    warned.length = 0;
    const bin = await fakeOpencode(await mkdtemp(path.join(tmpdir(), "anur-opencode-bin-")));
    install = new OpencodeInstall({
      opencode: () => Promise.resolve(bin),
      mcp: {
        type: "stdio",
        command: process.execPath,
        args: ["/app/mcp-server.js"],
        env: { ANUR_TERMINAL: "/t.json" },
      },
      skillFiles: { "SKILL.md": "# Anur\n" },
      release: true,
      warn: (m) => warned.push(m),
    });
  });
  afterEach(() => {
    if (was === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = was;
  });

  const config = async () =>
    JSON.parse(await readFile(path.join(xdg, "opencode", "opencode.jsonc"), "utf8")) as {
      mcp: Record<string, unknown>;
      theme?: string;
    };

  it("adds the skill and the server, and takes both out, keeping the rest of the config", async () => {
    await mkdir(path.join(xdg, "opencode"), { recursive: true });
    await writeFile(path.join(xdg, "opencode", "opencode.jsonc"), '{"theme": "dark"}');
    await install.add();
    expect(await readFile(path.join(xdg, "opencode", "skills", "anur", "SKILL.md"), "utf8")).toBe(
      "# Anur\n",
    );
    expect((await config()).mcp.anur).toEqual({
      type: "local",
      command: [process.execPath, "/app/mcp-server.js"],
      environment: { ANUR_TERMINAL: "/t.json" },
    });
    expect(await install.check()).toEqual([]);
    await install.remove();
    expect(existsSync(path.join(xdg, "opencode", "skills", "anur"))).toBe(false);
    expect(await config()).toEqual({ theme: "dark", mcp: {} });
  });

  it("leaves a config with comments as it is, and says what to take out", async () => {
    await install.add();
    const file = path.join(xdg, "opencode", "opencode.jsonc");
    const commented = `// mine\n${await readFile(file, "utf8")}`;
    await writeFile(file, commented);
    await install.remove();
    expect(await readFile(file, "utf8")).toBe(commented);
    expect(warned[0]).toMatch(/has comments, so Anur didn't rewrite it/);
  });
});
