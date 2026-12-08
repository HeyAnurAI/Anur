import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  copilotGuarded,
  copilotHookFile,
  installCopilotHook,
  removeCopilotHook,
} from "./copilot-hook.ts";

describe("Anur's hook in Copilot", () => {
  let home: string;
  let dir: string;
  const was = process.env.COPILOT_HOME;
  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), "anur-copilot-home-"));
    dir = await mkdtemp(path.join(tmpdir(), "anur-copilot-dir-"));
    process.env.COPILOT_HOME = home;
  });
  afterEach(() => {
    if (was === undefined) delete process.env.COPILOT_HOME;
    else process.env.COPILOT_HOME = was;
  });

  it("goes into Copilot's global hooks, guards while it points at this app, and comes out", async () => {
    await installCopilotHook(dir, "/app/node", "/app/hook.js");
    expect(copilotHookFile()).toBe(path.join(home, "hooks", "anur.json"));
    const hooks = JSON.parse(readFileSync(copilotHookFile(), "utf8")) as {
      hooks: Record<string, { bash: string }[]>;
    };
    expect(Object.keys(hooks.hooks)).toEqual(["SessionStart", "PreToolUse"]);
    expect(await copilotGuarded(dir, "/app/node", "/app/hook.js", true)).toBe(true);
    expect(await copilotGuarded(dir, "/other/node", "/app/hook.js", true)).toBe(false);
    await removeCopilotHook();
    expect(existsSync(copilotHookFile())).toBe(false);
  });

  it("leaves the person's own sessions alone even when Anur's script is gone", async () => {
    await installCopilotHook(dir, "/app/node", "/app/hook.js");
    const hooks = JSON.parse(readFileSync(copilotHookFile(), "utf8")) as {
      hooks: { PreToolUse: { bash: string }[] };
    };
    const bash = hooks.hooks.PreToolUse[0]?.bash ?? "";
    const gone = bash.replace(path.join(dir, "guard.sh"), path.join(dir, "missing.sh"));
    const run = (env: Record<string, string>) =>
      spawnSync("bash", ["-c", gone], { env: { PATH: process.env.PATH ?? "", ...env } }).status;
    // Copilot blocks a call whose hook fails: without the marker nothing may fail.
    expect(run({})).toBe(0);
    // In Anur's own session a missing guard fails, and the call is blocked.
    expect(run({ ANUR_COPILOT: dir })).not.toBe(0);
  });
});
