import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  agyGuarded,
  agyHookFile,
  agyPluginDir,
  installAgyHook,
  removeAgyHook,
} from "./agy-hook.ts";

// Every path under the home is a stand-in's: agy's plugins.
const home = mkdtempSync(path.join(tmpdir(), "anur-agy-home-"));
process.env.HOME = home;

describe("Anur's hook in Antigravity", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "anur-agy-dir-"));
  });

  it("is a plugin of Anur's own, guards while it points at this app, and comes out whole", async () => {
    await installAgyHook(dir, "/app/node", "/app/hook.js");
    expect(agyHookFile()).toBe(
      path.join(home, ".gemini", "config", "plugins", "anur", "hooks.json"),
    );
    const hooks = JSON.parse(readFileSync(agyHookFile(), "utf8")) as {
      anur: Record<string, unknown[]>;
    };
    expect(Object.keys(hooks.anur)).toEqual(["SessionStart", "PreToolUse"]);
    expect(await agyGuarded(dir, "/app/node", "/app/hook.js", true)).toBe(true);
    expect(await agyGuarded(dir, "/other/node", "/app/hook.js", true)).toBe(false);
    await removeAgyHook();
    expect(existsSync(agyPluginDir())).toBe(false);
  });

  it("guards nothing without its manifest, which agy needs to load the folder", async () => {
    await installAgyHook(dir, "/app/node", "/app/hook.js");
    rmSync(path.join(agyPluginDir(), "plugin.json"));
    expect(await agyGuarded(dir, "/app/node", "/app/hook.js", true)).toBe(false);
  });

  it("leaves the person's own sessions alone even when Anur's script is gone", async () => {
    await installAgyHook(dir, "/app/node", "/app/hook.js");
    const hooks = JSON.parse(readFileSync(agyHookFile(), "utf8")) as {
      anur: { PreToolUse: { hooks: { command: string }[] }[] };
    };
    const command = hooks.anur.PreToolUse[0]?.hooks[0]?.command ?? "";
    const gone = command.replace(path.join(dir, "guard.sh"), path.join(dir, "missing.sh"));
    const run = (env: Record<string, string>) =>
      spawnSync("sh", ["-c", gone], { env: { PATH: process.env.PATH ?? "", ...env } });
    // Without the marker the command ends well and says nothing.
    expect(run({}).status).toBe(0);
    expect(run({}).stdout.toString()).toBe("");
    expect(run({ ANUR_AGY: dir }).status).not.toBe(0);
  });
});
