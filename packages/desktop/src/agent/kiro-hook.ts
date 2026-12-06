import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ELECTRON_AS_NODE, appRunBy, envWords, leftToAnother, unquoted } from "./hookup-owner.ts";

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

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** The script Kiro runs, and the hook file naming it. */
export function kiroHookFiles(
  dir: string,
  node: string,
  hook: string,
  /** What `node` needs to run `hook` as Node: Electron's by default. */
  env: Readonly<Record<string, string>> = ELECTRON_AS_NODE,
) {
  const script = path.join(dir, "guard.sh");
  const body = [
    "#!/bin/sh",
    "# Anur's guard for Kiro: only Anur's own sessions carry ANUR_KIRO.",
    '[ -n "$ANUR_KIRO" ] || exit 0',
    `${[envWords(env), "exec"].filter(Boolean).join(" ")} ${q(node)} ${q(hook)} --kiro`,
    "",
  ].join("\n");
  const hooks = {
    version: "v1",
    hooks: [
      {
        name: "anur-thread-start",
        description: "Anur: marks the start of an Anur thread's session. Does nothing elsewhere.",
        trigger: "SessionStart",
        action: { type: "command", command: q(script) },
        timeout: 10,
      },
      {
        name: "anur-thread-guard",
        description: "Anur: keeps an Anur thread out of other threads. Does nothing elsewhere.",
        trigger: "PreToolUse",
        matcher: "*",
        action: { type: "command", command: q(script) },
        timeout: 10,
      },
    ],
  };
  return { script, body, hooks: `${JSON.stringify(hooks, null, 2)}\n` };
}

/** Whether Kiro has Anur's hook, pointing at this app's script as it is now. */
export async function kiroHookInstalled(
  dir: string,
  node: string,
  hook: string,
  env: Readonly<Record<string, string>> = ELECTRON_AS_NODE,
): Promise<boolean> {
  const want = kiroHookFiles(dir, node, hook, env);
  const [hooks, body] = await Promise.all([
    readFile(kiroHookFile(), "utf8").catch(() => null),
    readFile(want.script, "utf8").catch(() => null),
  ]);
  return hooks === want.hooks && body === want.body;
}

/** The guard Kiro's hook file names, when it's Anur's whole hook, and the app that guard runs. */
async function kiroHookOwner(): Promise<{ script: string; app: string | null } | null> {
  try {
    const text = await readFile(kiroHookFile(), "utf8");
    const command = (JSON.parse(text) as { hooks?: { action?: { command?: string } }[] }).hooks?.[0]
      ?.action?.command;
    if (!command) return null;
    const script = unquoted(command.slice(1, -1));
    // Both triggers, as Anur writes them: anything less guards nothing.
    if (kiroHookFiles(path.dirname(script), "", "").hooks !== text) return null;
    return { script, app: appRunBy(await readFile(script, "utf8")) };
  } catch {
    return null;
  }
}

/** Whether another working Anur has Kiro's hook, so a dev build leaves it. */
export async function kiroHookLeft(dir: string, node: string, release: boolean): Promise<boolean> {
  const owner = await kiroHookOwner();
  if (!owner || owner.script === path.join(dir, "guard.sh")) return false;
  return leftToAnother(owner.app, node, release);
}

/** Whether Kiro threads are guarded: by this app's hook, or the one a dev build leaves in place. */
export async function kiroGuarded(
  dir: string,
  node: string,
  hook: string,
  release: boolean,
  env: Readonly<Record<string, string>> = ELECTRON_AS_NODE,
): Promise<boolean> {
  return (
    (await kiroHookInstalled(dir, node, hook, env)) || (await kiroHookLeft(dir, node, release))
  );
}

export async function installKiroHook(
  dir: string,
  node: string,
  hook: string,
  env: Readonly<Record<string, string>> = ELECTRON_AS_NODE,
): Promise<void> {
  const want = kiroHookFiles(dir, node, hook, env);
  await mkdir(path.join(dir, "sessions"), { recursive: true });
  await writeFile(want.script, want.body);
  await chmod(want.script, 0o755);
  await mkdir(kiroHooksDir(), { recursive: true });
  await writeFile(kiroHookFile(), want.hooks);
}

export async function removeKiroHook(): Promise<void> {
  await rm(kiroHookFile(), { force: true });
}
