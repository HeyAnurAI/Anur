import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appRunBy } from "../agent/hookup-owner.ts";
import { kiroGuarded, kiroHookFile, kiroHookFiles } from "../agent/kiro-hook.ts";
import { KiroInstall } from "./agents/kiro-install.ts";
import { TaskHooks } from "./claude-plugin/task-hooks.ts";
import { ClaudeSkill } from "./claude-skill/install.ts";

// Every path is under a temporary home: the person's own settings are never read or written.
let home = "";
let bin = "";
beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "anur-hookups-"));
  vi.stubEnv("HOME", home);
  bin = path.join(home, "cli");
  writeFileSync(
    bin,
    `#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const home = ${JSON.stringify(home)};
const a = process.argv.slice(2);
const arg = (k) => a[a.indexOf(k) + 1];
const edit = (rel, f) => {
  const file = path.join(home, rel);
  let c = {};
  try { c = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  f(c);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(c));
};
if (a[0] === "mcp" && a.includes("global"))
  edit(".kiro/settings/mcp.json", (c) => {
    c.mcpServers ??= {};
    if (a[1] === "remove") delete c.mcpServers.anur;
    else c.mcpServers.anur = { command: arg("--command") };
  });
else if (a[0] === "mcp")
  edit(".claude.json", (c) => {
    c.mcpServers ??= {};
    if (a[1] === "remove") delete c.mcpServers.anur;
    else c.mcpServers.anur = JSON.parse(a[3]);
  });
else if (a[1] === "marketplace")
  edit(".claude/plugins/known_marketplaces.json", (c) => {
    if (a[2] === "remove") delete c["anur-app"];
    else c["anur-app"] = { installLocation: a[3] };
  });
`,
    { mode: 0o755 },
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

/** One app, installed in the temporary home, with everything it puts in the person's agents. */
function anApp(name: string, release: boolean) {
  const exec = path.join(home, "apps", name);
  mkdirSync(path.dirname(exec), { recursive: true });
  writeFileSync(exec, "#!/bin/sh\n", { mode: 0o755 });
  const data = path.join(home, "support", name);
  const cli = () => Promise.resolve(bin);
  const mcp = { type: "stdio" as const, command: exec, args: [`${exec}.js`], env: { A: name } };
  const skill = new ClaudeSkill({
    stateFile: path.join(data, "skill.json"),
    claudeDir: path.join(home, ".claude"),
    claudeConfig: path.join(home, ".claude.json"),
    claude: cli,
    entry: mcp,
    release,
  });
  const hooks = new TaskHooks({
    dir: path.join(data, "plugin"),
    stateFile: path.join(data, "hooks.json"),
    claude: cli,
    claudeDir: path.join(home, ".claude"),
    node: exec,
    cli: `${exec}-cli.js`,
    release,
  });
  const kiro = new KiroInstall({
    dir: path.join(data, "kiro"),
    node: exec,
    hook: `${exec}-hook.js`,
    kiro: cli,
    mcp,
    skillFiles: { "SKILL.md": `${name}'s skill` },
    release,
  });
  return {
    exec,
    data,
    skill,
    add: async () => {
      await skill.add();
      await hooks.add();
      await kiro.add();
    },
    launch: async () => {
      await skill.check();
      await hooks.check();
      await kiro.check();
      await kiro.refreshMcp();
    },
    remove: async () => {
      await skill.remove();
      await hooks.remove();
      await kiro.remove();
    },
  };
}

const text = (rel: string) => {
  const file = path.join(home, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
};
const settings = () => ({
  claude: text(".claude.json"),
  claudeSkill: text(".claude/skills/anur/SKILL.md"),
  plugin: text(".claude/plugins/known_marketplaces.json"),
  kiroHook: text(".kiro/hooks/anur.json"),
  kiroServer: text(".kiro/settings/mcp.json"),
  kiroSkill: text(".kiro/skills/anur/SKILL.md"),
});
/** A launch repairs all but the plugin's marketplace, which only an Add registers. */
function expectOwnedBy(app: { exec: string; data: string }) {
  const now = settings();
  expect(now.claude).toContain(`"command":"${app.exec}"`);
  expect(now.kiroHook).toContain(path.join(app.data, "kiro", "guard.sh"));
  expect(now.kiroServer).toContain(`"command":"${app.exec}"`);
}

// Each test starts 10-20 node processes (the fake CLI): 1-2 s alone, past 5 s in a busy full run.
describe("Anur in the person's agents, with a dev build beside the released app", () => {
  it("leaves every part of a working Anur alone: on Add, on launch and on Remove", async () => {
    const released = anApp("Anur", true);
    await released.add();
    // An older release's skill: still not the dev build's to rewrite.
    writeFileSync(path.join(home, ".claude/skills/anur/SKILL.md"), "an older release's");
    const before = settings();
    const dev = anApp("Anur Dev", false);
    await dev.add();
    expect(settings()).toEqual(before);
    expect(await dev.skill.status()).toMatchObject({ added: true, current: true });
    await dev.launch();
    expect(settings()).toEqual(before);
    await dev.remove();
    expect(settings()).toEqual(before);
  });

  it("takes empty ones", async () => {
    const dev = anApp("Anur Dev", false);
    await dev.add();
    expectOwnedBy(dev);
    expect(settings().plugin).toContain(path.join(dev.data, "plugin"));
  });

  it("takes them on a launch once the app they name is gone", async () => {
    const released = anApp("Anur", true);
    await released.add();
    const dev = anApp("Anur Dev", false);
    await dev.add();
    rmSync(released.exec);
    await dev.launch();
    expectOwnedBy(dev);
  });

  it("brings its own up to date, and removes its own", async () => {
    const dev = anApp("Anur Dev", false);
    await dev.add();
    writeFileSync(path.join(home, ".claude/skills/anur/SKILL.md"), "stale");
    await dev.launch();
    expect(settings().claudeSkill).not.toBe("stale");
    await dev.remove();
    const now = settings();
    expect(now.claude).not.toContain(dev.exec);
    expect(now.plugin).not.toContain("installLocation");
    expect(now.kiroHook).toBeNull();
    expect(now.kiroSkill).toBeNull();
  });

  it("gives them back to the released app when it starts", async () => {
    const dev = anApp("Anur Dev", false);
    await dev.add();
    const released = anApp("Anur", true);
    // Its own Add from before the dev build took them.
    mkdirSync(released.data, { recursive: true });
    writeFileSync(path.join(released.data, "skill.json"), '{"added":true}');
    writeFileSync(path.join(released.data, "hooks.json"), '{"added":true}');
    await released.launch();
    expectOwnedBy(released);
  });

  it("guards a dev build's Kiro threads through the released hook, never without one", async () => {
    const released = anApp("Anur", true);
    const dev = anApp("Anur Dev", false);
    const guarded = (release: boolean) =>
      kiroGuarded(path.join(dev.data, "kiro"), dev.exec, `${dev.exec}-hook.js`, release);
    expect(await guarded(false)).toBe(false);
    await released.add();
    expect(await guarded(false)).toBe(true);
    // The released app trusts only its own.
    expect(await guarded(true)).toBe(false);
    const whole = readFileSync(kiroHookFile(), "utf8");
    const half = JSON.parse(whole) as { hooks: unknown[] };
    half.hooks.pop();
    writeFileSync(kiroHookFile(), JSON.stringify(half));
    expect(await guarded(false)).toBe(false);
    writeFileSync(kiroHookFile(), whole);
    rmSync(released.exec);
    expect(await guarded(false)).toBe(false);
  });

  it("writes the released app's guard as it always was", () => {
    const { body } = kiroHookFiles("/data/kiro", "/app/Anur", "/app/hook.js");
    expect(body.split("\n").slice(2)).toEqual([
      '[ -n "$ANUR_KIRO" ] || exit 0',
      "ELECTRON_RUN_AS_NODE=1 exec '/app/Anur' '/app/hook.js' --kiro",
      "",
    ]);
  });

  it("writes Anur Connect's guard with its own runtime, and reads whose it is (34.9)", () => {
    const host = "/Applications/Anur Connect.app/Contents/Resources/anur-agent-host";
    const { body } = kiroHookFiles("/data/kiro", host, "/c/hook.js", { BUN_BE_BUN: "1" });
    expect(body.split("\n")[3]).toBe(`BUN_BE_BUN=1 exec '${host}' '/c/hook.js' --kiro`);
    expect(appRunBy(body)).toBe(host);
    expect(appRunBy(kiroHookFiles("/d", "/app/Anur", "/h.js").body)).toBe("/app/Anur");
  });
}, 30_000);
