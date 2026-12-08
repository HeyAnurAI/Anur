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
 * Anur's hook in GitHub Copilot CLI (spike, 2026-12-08): Copilot runs every
 * file in ~/.copilot/hooks/ for every session, and a scratch COPILOT_HOME
 * loses the person's sign-in, so Anur adds one file there, as for Kiro. The
 * hooks use Claude Code's event names, so Copilot sends Claude Code's fields.
 */

/** Copilot's folder: `$COPILOT_HOME`, else ~/.copilot. */
export const copilotHome = () => process.env.COPILOT_HOME ?? path.join(os.homedir(), ".copilot");
export const copilotHookFile = () => path.join(copilotHome(), "hooks", "anur.json");

/** Anur's folder for Copilot, in the app's own data. */
export const copilotDir = (userData: string) => path.join(userData, "copilot");

/** Copilot's form: a bash command under each Claude Code event name. */
export const COPILOT_HOOK: GlobalHook = {
  name: "Copilot",
  marker: "ANUR_COPILOT",
  flag: "--copilot",
  file: copilotHookFile,
  // The marker is checked in the file itself: Copilot blocks a call whose hook fails,
  // so the person's sessions never depend on Anur's script being there.
  hooks: (command) => {
    const run = {
      type: "command",
      bash: `[ -z "$ANUR_COPILOT" ] || exec ${command}`,
      timeoutSec: 10,
    };
    return `${JSON.stringify(
      { version: 1, hooks: { SessionStart: [run], PreToolUse: [run] } },
      null,
      2,
    )}\n`;
  },
  commandOf: (text) => {
    const bash = (JSON.parse(text) as { hooks?: { PreToolUse?: { bash?: string }[] } }).hooks
      ?.PreToolUse?.[0]?.bash;
    return /\|\| exec ('(?:[^']|'\\'')*')$/.exec(bash ?? "")?.[1] ?? null;
  },
};

type Env = Readonly<Record<string, string>>;

/** Whether Copilot threads are guarded: by this app's hook, or the one a dev build leaves in place. */
export const copilotGuarded = (
  dir: string,
  node: string,
  hook: string,
  release: boolean,
  env: Env = ELECTRON_AS_NODE,
) => globalHookGuarded(COPILOT_HOOK, dir, node, hook, release, env);

export const installCopilotHook = (
  dir: string,
  node: string,
  hook: string,
  env: Env = ELECTRON_AS_NODE,
) => installGlobalHook(COPILOT_HOOK, dir, node, hook, env);

export const removeCopilotHook = () => removeGlobalHook(COPILOT_HOOK);
