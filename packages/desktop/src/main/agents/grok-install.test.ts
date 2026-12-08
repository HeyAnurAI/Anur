import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GrokInstall } from "./grok-install.ts";

/**
 * A stand-in `grok`: `mcp add` and `mcp remove` keep one server in a JSON file
 * in $GROK_HOME, `mcp list --json` reads it, and every call is logged.
 */
async function fakeGrok(dir: string): Promise<string> {
  const bin = path.join(dir, "grok");
  await writeFile(
    bin,
    `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const home = process.env.GROK_HOME, file = path.join(home, "servers.json");
const args = process.argv.slice(2);
fs.appendFileSync(path.join(home, "calls.log"), JSON.stringify(args) + "\\n");
const servers = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
if (args[1] === "list") process.stdout.write(JSON.stringify(servers));
if (args[1] === "add") {
  const dash = args.indexOf("--");
  fs.writeFileSync(file, JSON.stringify([{ name: args[2], scope: "user", command: args[3], args: args.slice(dash + 1) }]));
}
if (args[1] === "remove") fs.writeFileSync(file, "[]");
`,
  );
  await chmod(bin, 0o755);
  return bin;
}

async function setup(release = true) {
  const home = await mkdtemp(path.join(tmpdir(), "anur-grok-home-"));
  const bin = await fakeGrok(home);
  const install = new GrokInstall({
    grok: () => Promise.resolve(bin),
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
  const servers = async () =>
    JSON.parse(await readFile(path.join(home, "servers.json"), "utf8").catch(() => "[]")) as {
      command: string;
      args: string[];
    }[];
  return { home, install, servers };
}

describe("Anur in the person's Grok", () => {
  it("adds the skill and the server through Grok's CLI, and takes both out", async () => {
    const { home, install, servers } = await setup();
    await install.add();
    expect(await readFile(path.join(home, "skills", "anur", "SKILL.md"), "utf8")).toBe("# Anur\n");
    expect(await servers()).toEqual([
      { name: "anur", scope: "user", command: process.execPath, args: ["/app/mcp-server.js"] },
    ]);
    const calls = await readFile(path.join(home, "calls.log"), "utf8");
    expect(calls).toContain('"--env","ANUR_TERMINAL=/t.json"');
    await install.remove();
    expect(existsSync(path.join(home, "skills", "anur"))).toBe(false);
    expect(await servers()).toEqual([]);
  });

  it("puts back a skill that no longer matches on launch", async () => {
    const { home, install } = await setup();
    await install.add();
    await writeFile(path.join(home, "skills", "anur", "SKILL.md"), "old\n");
    expect(await install.check()).toContain("skill");
    expect(await readFile(path.join(home, "skills", "anur", "SKILL.md"), "utf8")).toBe("# Anur\n");
    expect(await install.check()).toEqual([]);
  });

  it("in a dev build, leaves another working Anur's server and skill alone", async () => {
    const { home, install, servers } = await setup(false);
    // Another app, one that exists on this Mac, has Grok's anur server.
    await writeFile(
      path.join(home, "servers.json"),
      JSON.stringify([{ name: "anur", scope: "user", command: "/bin/sh", args: [] }]),
    );
    await install.add();
    await install.remove();
    expect(existsSync(path.join(home, "skills", "anur"))).toBe(false);
    expect((await servers())[0]?.command).toBe("/bin/sh");
  });
});
