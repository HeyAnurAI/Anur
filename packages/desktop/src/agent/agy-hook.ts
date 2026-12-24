import os from "node:os";
import path from "node:path";
import {
  globalHookGuarded,
  installGlobalHook,
  removeGlobalHook,
  type GlobalHook,
} from "./global-hook.ts";
import { ELECTRON_AS_NODE } from "./hookup-owner.ts";

/**
 * Anur's hook in Google's Antigravity CLI, `agy` (spike on 1.6.4, 2026-12-24):
 * agy loads every plugin in ~/.gemini/config/plugins/ for every session, so
 * Anur's guard is the hooks file of a plugin of its own there, as Kiro's is
 * one file in ~/.kiro/hooks/. The same folder holds what a terminal's agy
 * needs (`main/agents/agy-install.ts`).
 */

/** Where agy keeps what applies to every project on this computer. */
export const agyConfigDir = () => path.join(os.homedir(), ".gemini", "config");
/** Anur's plugin there: all of Anur that is in agy. */
export const agyPluginDir = () => path.join(agyConfigDir(), "plugins", "anur");
export const agyHookFile = () => path.join(agyPluginDir(), "hooks.json");

/** Anur's folder for agy, in the app's own data. */
export const agyDir = (userData: string) => path.join(userData, "agy");

/** What makes the folder a plugin: without it agy loads none of it. */
export const AGY_MANIFEST = `${JSON.stringify({ name: "anur" }, null, 2)}\n`;

/** agy's form: one named hook, its start a list of handlers, its tool calls under a matcher. */
export const AGY_HOOK: GlobalHook = {
  name: "Antigravity",
  marker: "ANUR_AGY",
  flag: "--agy",
  file: agyHookFile,
  // The marker is checked in the file itself, so the person's sessions never
  // depend on Anur's script being there.
  hooks: (command) => {
    const run = { type: "command", command: `[ -z "$ANUR_AGY" ] || exec ${command}`, timeout: 10 };
    return `${JSON.stringify(
      { anur: { SessionStart: [run], PreToolUse: [{ matcher: "*", hooks: [run] }] } },
      null,
      2,
    )}\n`;
  },
  commandOf: (text) => {
    const command = (
      JSON.parse(text) as { anur?: { PreToolUse?: { hooks?: { command?: string }[] }[] } }
    ).anur?.PreToolUse?.[0]?.hooks?.[0]?.command;
    return /\|\| exec ('(?:[^']|'\\'')*')$/.exec(command ?? "")?.[1] ?? null;
  },
  beside: () => ({ [path.join(agyPluginDir(), "plugin.json")]: AGY_MANIFEST }),
};

type Env = Readonly<Record<string, string>>;

/** Whether agy's threads are guarded: by this app's hook, or the one a dev build leaves in place. */
export const agyGuarded = (
  dir: string,
  node: string,
  hook: string,
  release: boolean,
  env: Env = ELECTRON_AS_NODE,
) => globalHookGuarded(AGY_HOOK, dir, node, hook, release, env);

export const installAgyHook = (
  dir: string,
  node: string,
  hook: string,
  env: Env = ELECTRON_AS_NODE,
) => installGlobalHook(AGY_HOOK, dir, node, hook, env);

export const removeAgyHook = () => removeGlobalHook(AGY_HOOK);
