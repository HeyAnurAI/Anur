import os from "node:os";
import path from "node:path";
import {
  globalHookFiles,
  globalHookGuarded,
  globalHookInstalled,
  globalHookLeft,
  installGlobalHook,
  removeGlobalHook,
  type GlobalHook,
} from "./global-hook.ts";
import { ELECTRON_AS_NODE } from "./hookup-owner.ts";

/**
 * Anur's hook in Kiro (spike, 2026-11-19): Kiro V3 runs every file in
 * ~/.kiro/hooks/ for every session, so Anur adds one file there. Its command
 * is a small script that exits at once unless the session carries ANUR_KIRO,
 * which only Anur's own Kiro process does: the person's sessions pay nothing
 * and are never touched.
 */

export const kiroHooksDir = () => path.join(os.homedir(), ".kiro", "hooks");
export const kiroHookFile = () => path.join(kiroHooksDir(), "anur.json");

/** Anur's folder for Kiro, in the app's own data. */
export const kiroDir = (userData: string) => path.join(userData, "kiro");

/** Kiro's form: V3 hooks, each trigger an entry with an action. */
export const KIRO_HOOK: GlobalHook = {
  name: "Kiro",
  marker: "ANUR_KIRO",
  flag: "--kiro",
  file: kiroHookFile,
  hooks: (command) =>
    `${JSON.stringify(
      {
        version: "v1",
        hooks: [
          {
            name: "anur-thread-start",
            description:
              "Anur: marks the start of an Anur thread's session. Does nothing elsewhere.",
            trigger: "SessionStart",
            action: { type: "command", command },
            timeout: 10,
          },
          {
            name: "anur-thread-guard",
            description: "Anur: keeps an Anur thread out of other threads. Does nothing elsewhere.",
            trigger: "PreToolUse",
            matcher: "*",
            action: { type: "command", command },
            timeout: 10,
          },
        ],
      },
      null,
      2,
    )}\n`,
  commandOf: (text) =>
    (JSON.parse(text) as { hooks?: { action?: { command?: string } }[] }).hooks?.[0]?.action
      ?.command ?? null,
};

type Env = Readonly<Record<string, string>>;

/** The script Kiro runs, and the hook file naming it. */
export const kiroHookFiles = (
  dir: string,
  node: string,
  hook: string,
  env: Env = ELECTRON_AS_NODE,
) => globalHookFiles(KIRO_HOOK, dir, node, hook, env);

/** Whether Kiro has Anur's hook, pointing at this app's script as it is now. */
export const kiroHookInstalled = (
  dir: string,
  node: string,
  hook: string,
  env: Env = ELECTRON_AS_NODE,
) => globalHookInstalled(KIRO_HOOK, dir, node, hook, env);

/** Whether another working Anur has Kiro's hook, so a dev build leaves it. */
export const kiroHookLeft = (dir: string, node: string, release: boolean) =>
  globalHookLeft(KIRO_HOOK, dir, node, release);

/** Whether Kiro threads are guarded: by this app's hook, or the one a dev build leaves in place. */
export const kiroGuarded = (
  dir: string,
  node: string,
  hook: string,
  release: boolean,
  env: Env = ELECTRON_AS_NODE,
) => globalHookGuarded(KIRO_HOOK, dir, node, hook, release, env);

export const installKiroHook = (
  dir: string,
  node: string,
  hook: string,
  env: Env = ELECTRON_AS_NODE,
) => installGlobalHook(KIRO_HOOK, dir, node, hook, env);

export const removeKiroHook = () => removeGlobalHook(KIRO_HOOK);
