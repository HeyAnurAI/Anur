import { chmod, mkdir, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ELECTRON_AS_NODE, appRunBy, envWords, leftToAnother, unquoted } from "./hookup-owner.ts";

/**
 * Anur's hook in an agent that runs every hook file in one global folder for
 * every session (Kiro, Copilot, Antigravity), so Anur adds one file there. Its command is
 * a small script that exits at once unless the session carries the agent's
 * marker, which only Anur's own process sets: the person's sessions pay
 * nothing and are never touched. Each session's thread is found from the
 * file the adapter writes under the marker's folder once the agent names it.
 */
export type GlobalHook = {
  /** The agent, as the script's comment names it. */
  name: string;
  /** The environment variable only Anur's own process sets, naming Anur's folder for the agent. */
  marker: string;
  /** What the script passes the hook program, so it reads the agent's own form. */
  flag: string;
  /** The hook file Anur writes in the agent's global folder. */
  file: () => string;
  /** That file's text, naming `command` for both the start and every tool call. */
  hooks: (command: string) => string;
  /** The script the file names, single-quoted as Anur writes it, when the file reads as Anur's. */
  commandOf: (text: string) => string | null;
  /** What the agent needs beside the file to load it, each path with its text (Antigravity's plugin manifest). */
  beside?: () => Readonly<Record<string, string>>;
};

const besideOf = (spec: GlobalHook) => Object.entries(spec.beside?.() ?? {});

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** The script the agent runs, and the hook file naming it. */
export function globalHookFiles(
  spec: GlobalHook,
  dir: string,
  node: string,
  hook: string,
  /** What `node` needs to run `hook` as Node: Electron's by default. */
  env: Readonly<Record<string, string>> = ELECTRON_AS_NODE,
) {
  const script = path.join(dir, "guard.sh");
  const body = [
    "#!/bin/sh",
    `# Anur's guard for ${spec.name}: only Anur's own sessions carry ${spec.marker}.`,
    `[ -n "$${spec.marker}" ] || exit 0`,
    `${[envWords(env), "exec"].filter(Boolean).join(" ")} ${q(node)} ${q(hook)} ${spec.flag}`,
    "",
  ].join("\n");
  return { script, body, hooks: spec.hooks(q(script)) };
}

/** Whether the agent has Anur's hook, pointing at this app's script as it is now. */
export async function globalHookInstalled(
  spec: GlobalHook,
  dir: string,
  node: string,
  hook: string,
  env: Readonly<Record<string, string>> = ELECTRON_AS_NODE,
): Promise<boolean> {
  const want = globalHookFiles(spec, dir, node, hook, env);
  const [hooks, body] = await Promise.all([
    readFile(spec.file(), "utf8").catch(() => null),
    readFile(want.script, "utf8").catch(() => null),
  ]);
  if (hooks !== want.hooks || body !== want.body) return false;
  for (const [file, text] of besideOf(spec))
    if ((await readFile(file, "utf8").catch(() => null)) !== text) return false;
  return true;
}

/** The guard the agent's hook file names, when it's Anur's whole hook, and the app that guard runs. */
async function globalHookOwner(
  spec: GlobalHook,
): Promise<{ script: string; app: string | null } | null> {
  try {
    const text = await readFile(spec.file(), "utf8");
    const command = spec.commandOf(text);
    if (!command) return null;
    const script = unquoted(command.slice(1, -1));
    // Both triggers, as Anur writes them: anything less guards nothing.
    if (spec.hooks(q(script)) !== text) return null;
    return { script, app: appRunBy(await readFile(script, "utf8")) };
  } catch {
    return null;
  }
}

/** Whether another working Anur has the agent's hook, so a dev build leaves it. */
export async function globalHookLeft(
  spec: GlobalHook,
  dir: string,
  node: string,
  release: boolean,
): Promise<boolean> {
  const owner = await globalHookOwner(spec);
  if (!owner || owner.script === path.join(dir, "guard.sh")) return false;
  return leftToAnother(owner.app, node, release);
}

/** Whether the agent's threads are guarded: by this app's hook, or the one a dev build leaves in place. */
export async function globalHookGuarded(
  spec: GlobalHook,
  dir: string,
  node: string,
  hook: string,
  release: boolean,
  env: Readonly<Record<string, string>> = ELECTRON_AS_NODE,
): Promise<boolean> {
  return (
    (await globalHookInstalled(spec, dir, node, hook, env)) ||
    (await globalHookLeft(spec, dir, node, release))
  );
}

export async function installGlobalHook(
  spec: GlobalHook,
  dir: string,
  node: string,
  hook: string,
  env: Readonly<Record<string, string>> = ELECTRON_AS_NODE,
): Promise<void> {
  const want = globalHookFiles(spec, dir, node, hook, env);
  await mkdir(path.join(dir, "sessions"), { recursive: true });
  await writeFile(want.script, want.body);
  await chmod(want.script, 0o755);
  await mkdir(path.dirname(spec.file()), { recursive: true });
  for (const [file, text] of besideOf(spec)) await writeFile(file, text);
  await writeFile(spec.file(), want.hooks);
}

export async function removeGlobalHook(spec: GlobalHook): Promise<void> {
  await rm(spec.file(), { force: true });
  const beside = besideOf(spec);
  for (const [file] of beside) await rm(file, { force: true });
  // A folder made for the hook alone goes with it, once empty.
  if (beside.length > 0) await rmdir(path.dirname(spec.file())).catch(() => undefined);
}
