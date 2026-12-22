import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ELECTRON_AS_NODE, envWords } from "./hookup-owner.ts";

/**
 * Anur's hook in Codex (spike, 2026-12-22, on 0.174.0). Codex runs
 * the hooks named in its start-up flags, which only the Codex that Anur starts
 * carries: nothing of Anur's goes into ~/.codex, and the person's own sessions
 * never run it. Codex runs a hook only once its hash is trusted, and reads that
 * trust from the same flags, so Anur asks Codex for the hashes of its own
 * hooks and starts it once more with them (`codexTrust`).
 */

/** Anur's folder for Codex, in the app's own data: session bindings, start check-ins, the hashes. */
export const codexDir = (userData: string) => path.join(userData, "codex");

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * The line Codex's shell runs for both hooks: the hook program as Node, told
 * it's Codex's and where Anur's folder for it is. The folder is in the line,
 * not the environment, which Codex rebuilds before a hook runs.
 */
export function codexHookLine(
  node: string,
  hook: string,
  dir: string,
  env: Readonly<Record<string, string>> = ELECTRON_AS_NODE,
): string {
  return ["/usr/bin/env", envWords(env), q(node), q(hook), "--codex", q(dir)]
    .filter(Boolean)
    .join(" ");
}

/** A hook's trusted hash by its key, as Codex's config keeps them under `hooks.state`. */
export type CodexTrust = Readonly<Record<string, string>>;

/**
 * Codex's `hooks` table for a thread's process: the start hook and the one
 * before every tool call, which blocks the call if it fails, and the hashes
 * Codex is told to trust.
 */
export function codexHooks(line: string, trust: CodexTrust = {}): Record<string, unknown> {
  const run = { type: "command", command: line, timeout: 10 };
  return {
    SessionStart: [{ hooks: [run] }],
    PreToolUse: [{ matcher: "*", hooks: [{ ...run, onFailure: "block" }] }],
    ...(Object.keys(trust).length > 0
      ? {
          state: Object.fromEntries(
            Object.entries(trust).map(([key, hash]) => [key, { trusted_hash: hash }]),
          ),
        }
      : {}),
  };
}

/** One of Anur's hooks as Codex lists it (`_codex/hooks/list`). */
type Listed = {
  key?: unknown;
  eventName?: unknown;
  enabled?: unknown;
  currentHash?: unknown;
  trustStatus?: unknown;
  command?: unknown;
};

/**
 * What Codex says of Anur's two hooks: "ready" when it will run both, the
 * hashes to trust when it won't yet, or why it never will.
 */
export function codexTrust(
  listed: unknown,
  line: string,
): { ready: true } | { trust: CodexTrust } | { fail: string } {
  const hooks = ((listed as { hooks?: unknown } | null)?.hooks ?? []) as Listed[];
  const mine = Array.isArray(hooks) ? hooks.filter((h) => h.command === line) : [];
  const events = new Set(mine.map((h) => h.eventName));
  if (!events.has("sessionStart") || !events.has("preToolUse"))
    return {
      fail: "Codex didn't load Anur's hook, so a thread couldn't keep other threads out. A setting may allow managed hooks only.",
    };
  if (mine.some((h) => h.enabled === false))
    return { fail: "Anur's hook is switched off in Codex, so threads can't run on it." };
  if (mine.every((h) => h.trustStatus === "trusted" || h.trustStatus === "managed"))
    return { ready: true };
  const trust: Record<string, string> = {};
  for (const h of mine)
    if (typeof h.key === "string" && typeof h.currentHash === "string")
      trust[h.key] = h.currentHash;
  return Object.keys(trust).length === mine.length
    ? { trust }
    : { fail: "Codex didn't say how to trust Anur's hook, so threads can't run on it." };
}

const trustFile = (dir: string) => path.join(dir, "trust.json");

/** The hashes kept from the last start, for this very line; none for any other. */
export async function readCodexTrust(dir: string, line: string): Promise<CodexTrust> {
  try {
    const kept = JSON.parse(await readFile(trustFile(dir), "utf8")) as {
      line?: unknown;
      trust?: unknown;
    };
    if (kept.line !== line || typeof kept.trust !== "object" || kept.trust === null) return {};
    return Object.fromEntries(
      Object.entries(kept.trust).filter((e): e is [string, string] => typeof e[1] === "string"),
    );
  } catch {
    return {};
  }
}

export async function writeCodexTrust(dir: string, line: string, trust: CodexTrust): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(trustFile(dir), JSON.stringify({ line, trust }));
}
