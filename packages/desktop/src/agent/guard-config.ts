import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ANUR_DIR } from "@anur/core";
import { findHomes } from "../main/folder/homes.ts";
import { denyRulesOf, type DenyRule } from "./deny-rules.ts";
import type { HookConfig } from "./hook-rules.ts";

/**
 * What a thread's hook holds it to (docs/thread-context.md), built the same way
 * for the Mac app's threads and Anur Connect's web chats.
 */

/**
 * The person's own deny rules for Read and Edit, from their Claude Code settings
 * and the folder's, read fresh each turn (3.3).
 */
export async function ownDenyRules(folder: string, home = os.homedir()): Promise<DenyRule[]> {
  const files = [
    { file: path.join(home, ".claude", "settings.json"), project: home },
    { file: path.join(folder, ".claude", "settings.json"), project: folder },
    { file: path.join(folder, ".claude", "settings.local.json"), project: folder },
  ];
  const rules = await Promise.all(
    files.map(async ({ file, project }) => {
      try {
        const settings: unknown = JSON.parse(await readFile(file, "utf8"));
        return denyRulesOf(settings, { project, cwd: folder, home });
      } catch {
        return [];
      }
    }),
  );
  return rules.flat();
}

/** Every home's `.anur/` in `folder`, its own first (18.15.2). */
export async function homeAnurDirs(folder: string): Promise<string[]> {
  return ["", ...(await findHomes(folder))].map((h) => path.join(folder, h, ANUR_DIR));
}

/**
 * A web chat's guard in a folder the person chose in Connect (Design - Web Spaces):
 * every `.anur/` in it and the person's deny rules held, as on the Mac. Docs are
 * edited in place, since Connect has no previews to land a working copy; its
 * copies and the hook's files stay in Connect's own folder, never the person's.
 */
export async function connectGuard(options: {
  folder: string;
  thread: string;
  /** Connect's data folder. */
  dataDir: string;
}): Promise<{ config: string; log: string; anurDir: string; copies: string }> {
  const { folder, thread, dataDir } = options;
  const threads = path.join(dataDir, "threads");
  const copiesRoot = path.join(dataDir, "copies");
  const copies = path.join(copiesRoot, thread);
  await mkdir(threads, { recursive: true, mode: 0o700 });
  await mkdir(copies, { recursive: true, mode: 0o700 });
  const anurDir = path.join(folder, ANUR_DIR);
  const config: HookConfig = {
    folder,
    anurDir,
    anurDirs: await homeAnurDirs(folder),
    thread,
    log: path.join(threads, `${thread}.log.jsonl`),
    copies,
    copiesRoot,
    denies: await ownDenyRules(folder),
    redirect: false,
  };
  const file = path.join(threads, `${thread}.json`);
  await writeFile(file, JSON.stringify(config), { mode: 0o600 });
  return { config: file, log: config.log, anurDir, copies };
}
