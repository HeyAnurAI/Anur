import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CodexInstall } from "./codex-install.ts";

/**
 * A stand-in `codex`: `mcp add` and `mcp remove` keep one server in a JSON file
 * in $CODEX_HOME, `mcp get --json` reads it as Codex 0.174 prints one, and every
 * call is logged.
 */
async function fakeCodex(dir: string): Promise<string> {
  const bin = path.join(dir, "codex");
  await writeFile(
    bin,
    `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const home = process.env.CODEX_HOME, file = path.join(home, "server.json");
const args = process.argv.slice(2);
fs.appendFileSync(path.join(home, "calls.log"), JSON.stringify(args) + "\\n");
const server = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
if (args[1] === "get") {
  if (!server) { process.stderr.write("Error: No MCP server named 'anur' found.\\n"); process.exit(1); }
  process.stdout.write(JSON.stringify(server));
}
if (args[1] === "add") {
  const dash = args.indexOf("--");
  fs.writeFileSync(file, JSON.stringify({ name: args[2], enabled: true, transport: { type: "stdio", command: args[dash + 1], args: args.slice(dash + 2) } }));
}
if (args[1] === "remove") fs.rmSync(file, { force: true });
`,
  );
  await chmod(bin, 0o755);
  return bin;
}

async function setup(release = true) {
  const home = await mkdtemp(path.join(tmpdir(), "anur-codex-home-"));
  const bin = await fakeCodex(home);
  const install = new CodexInstall({
    codex: () => Promise.resolve(bin),
    mcp: {
      type: "stdio",
      command: process.execPath,
      args: ["/app/mcp-server.js"],
      env: { ANUR_TERMINAL: "/t.json" },
    },
    skillFiles: { "SKILL.md": "# Anur\n" },
    home,
    release,
  });
  const server = async () =>
    JSON.parse(await readFile(path.join(home, "server.json"), "utf8").catch(() => "null")) as {
      transport: { command: string; args: string[] };
    } | null;
  return { home, install, server };
}

describe("Anur in the person's Codex", () => {
  it("adds the skill and the server through Codex's CLI, and takes both out", async () => {
    const { home, install, server } = await setup();
    await install.add();
    expect(await readFile(path.join(home, "skills", "anur", "SKILL.md"), "utf8")).toBe("# Anur\n");
    expect((await server())?.transport).toEqual({
      type: "stdio",
      command: process.execPath,
      args: ["/app/mcp-server.js"],
    });
    const calls = await readFile(path.join(home, "calls.log"), "utf8");
    expect(calls).toContain('"--env","ANUR_TERMINAL=/t.json"');
    await install.remove();
    expect(existsSync(path.join(home, "skills", "anur"))).toBe(false);
    expect(await server()).toBeNull();
  });

  it("puts back a skill or a server that no longer matches on launch", async () => {
    const { home, install, server } = await setup();
    await install.add();
    await writeFile(path.join(home, "skills", "anur", "SKILL.md"), "old\n");
    expect(await install.check()).toEqual(["skill"]);
    expect(await readFile(path.join(home, "skills", "anur", "SKILL.md"), "utf8")).toBe("# Anur\n");
    // The app moved: the server names where it was.
    await writeFile(
      path.join(home, "server.json"),
      JSON.stringify({
        name: "anur",
        transport: { type: "stdio", command: "/gone/Anur", args: [] },
      }),
    );
    expect(await install.check()).toEqual(["server"]);
    expect((await server())?.transport.command).toBe(process.execPath);
    expect(await install.check()).toEqual([]);
  });

  it("in a dev build, leaves another working Anur's server and skill alone", async () => {
    const { home, install, server } = await setup(false);
    // Another app, one that exists on this Mac, has Codex's anur server.
    await writeFile(
      path.join(home, "server.json"),
      JSON.stringify({ name: "anur", transport: { type: "stdio", command: "/bin/sh", args: [] } }),
    );
    await install.add();
    await install.remove();
    expect(existsSync(path.join(home, "skills", "anur"))).toBe(false);
    expect((await server())?.transport.command).toBe("/bin/sh");
  });
});
