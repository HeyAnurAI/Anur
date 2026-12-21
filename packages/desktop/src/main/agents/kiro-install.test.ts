import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentId } from "../../shared/agents.ts";
import { KiroInstall } from "./kiro-install.ts";
import { switchAgent, type AgentInstall, type Installs } from "./installs.ts";

// Every path under the home is a stand-in's: Kiro's hooks, skills and MCP config.
const home = mkdtempSync(path.join(tmpdir(), "anur-kiro-home-"));
process.env.HOME = home;

/**
 * A stand-in for `kiro-cli` at its boundary: `mcp add` and `mcp remove` as the
 * real one takes them, writing `~/.kiro/settings/mcp.json`; or, logged out, the
 * error the real one gave under a stand-in home (2026-12-11).
 */
function fakeKiro(loggedIn: boolean): string {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "anur-kiro-cli-")), "kiro-cli");
  const config = path.join(home, ".kiro", "settings", "mcp.json");
  writeFileSync(
    file,
    loggedIn
      ? `#!/bin/sh
mkdir -p "${path.dirname(config)}"
if [ "$2" = "add" ]; then
  while [ $# -gt 0 ]; do [ "$1" = "--command" ] && cmd="$2"; shift; done
  printf '{"mcpServers":{"anur":{"command":"%s"}}}' "$cmd" > "${config}"
else
  printf '{"mcpServers":{}}' > "${config}"
fi
`
      : `#!/bin/sh
echo "error: You are not logged in, please log in with kiro-cli login" >&2
exit 1
`,
  );
  chmodSync(file, 0o755);
  return file;
}

function kiro(loggedIn: boolean) {
  return new KiroInstall({
    dir: mkdtempSync(path.join(tmpdir(), "anur-kiro-data-")),
    node: "/Applications/Anur.app/Contents/MacOS/Anur",
    hook: "/Applications/Anur.app/Contents/Resources/hook.js",
    kiro: () => Promise.resolve(fakeKiro(loggedIn)),
    mcp: {
      type: "stdio",
      command: "/Applications/Anur.app/Contents/MacOS/Anur",
      args: [],
      env: {},
    },
    skillFiles: { "SKILL.md": "# anur\n" },
    release: true,
  });
}

const hookFile = path.join(home, ".kiro", "hooks", "anur.json");
const skill = path.join(home, ".kiro", "skills", "anur", "SKILL.md");
const config = path.join(home, ".kiro", "settings", "mcp.json");

const only = (id: AgentId, install: AgentInstall) => ({ [id]: install }) as unknown as Installs;

describe("Kiro switched on and off, at kiro-cli's edge (2026-12-11)", () => {
  it("on: the guard, the skill and Anur's server; off: none of them", async () => {
    const install = kiro(true);
    let on: AgentId[] = [];
    const rewire = (now: AgentId[]) => {
      on = now;
    };
    await switchAgent({ installs: only("kiro", install), was: [], rewire }, "kiro", true);
    expect(existsSync(hookFile)).toBe(true);
    expect(existsSync(skill)).toBe(true);
    expect(readFileSync(config, "utf8")).toContain('"anur"');
    expect(on).toEqual(["kiro"]);
    await switchAgent({ installs: only("kiro", install), was: ["kiro"], rewire }, "kiro", false);
    expect(existsSync(hookFile)).toBe(false);
    expect(existsSync(skill)).toBe(false);
    expect(readFileSync(config, "utf8")).not.toContain('"anur"');
    expect(on).toEqual([]);
  });

  it("a switch-on kiro-cli refuses leaves nothing of Anur's, and writes no decisions", async () => {
    let rewired = false;
    const rewire = () => {
      rewired = true;
    };
    await expect(
      switchAgent({ installs: only("kiro", kiro(false)), was: [], rewire }, "kiro", true),
    ).rejects.toThrow(/not logged in/);
    expect(existsSync(hookFile)).toBe(false);
    expect(existsSync(skill)).toBe(false);
    expect(rewired).toBe(false);
  });
});

describe("a launch re-registers Anur's server in Kiro once", () => {
  it("a second refresh joins the launch's, so two kiro-cli runs never write mcp.json at once", async () => {
    // Logs each run; the sleep holds the launch's run open while the second call comes.
    const dir = mkdtempSync(path.join(tmpdir(), "anur-kiro-slow-"));
    const log = path.join(dir, "runs");
    const cli = path.join(dir, "kiro-cli");
    writeFileSync(cli, `#!/bin/sh\necho "$2" >> "${log}"\nsleep 0.3\n`);
    chmodSync(cli, 0o755);
    const install = new KiroInstall({
      dir: mkdtempSync(path.join(tmpdir(), "anur-kiro-data-")),
      node: "/Applications/Anur.app/Contents/MacOS/Anur",
      hook: "/Applications/Anur.app/Contents/Resources/hook.js",
      kiro: () => Promise.resolve(cli),
      mcp: {
        type: "stdio",
        command: "/Applications/Anur.app/Contents/MacOS/Anur",
        args: [],
        env: {},
      },
      skillFiles: { "SKILL.md": "# anur\n" },
      release: true,
    });
    await install.check();
    await install.refreshMcp();
    expect(readFileSync(log, "utf8")).toBe("add\n");
  });
});

describe("any agent's switch-on that fails undoes itself (2026-12-11)", () => {
  it("takes back what it put in, then says why", async () => {
    const done: string[] = [];
    const failing: AgentInstall = {
      add: () => {
        done.push("skill written");
        return Promise.reject(new Error("server refused"));
      },
      remove: () => {
        done.push("removed");
        return Promise.resolve();
      },
      check: () => Promise.resolve([]),
    };
    for (const id of ["claude-code", "grok", "copilot", "opencode"] as const) {
      done.length = 0;
      await expect(
        switchAgent({ installs: only(id, failing), was: [], rewire: () => undefined }, id, true),
      ).rejects.toThrow("server refused");
      expect(done).toEqual(["skill written", "removed"]);
    }
  });
});
