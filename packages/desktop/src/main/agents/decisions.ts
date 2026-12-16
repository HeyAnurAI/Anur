import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { CommittedEntry } from "@anur/core";
import { writeEverywhere, type UserFile } from "@anur/system";
import {
  AGENT_IDS,
  decisionsOf,
  runsThreads,
  type AgentHome,
  type AgentId,
} from "../../shared/agents.ts";

/**
 * Decisions kept for everywhere (18.3), in the user-level file of each agent
 * switched on, read from its entry in `AGENTS` (2026-12-11): an agent added
 * there gets them with no line here.
 */

/** Where the person's agents live; a test passes stand-ins. */
export type Where = { env: NodeJS.ProcessEnv; home: string };

const here = (): Where => ({ env: process.env, home: os.homedir() });

export function homeOf(h: AgentHome, w: Where): string {
  const set = h.env ? w.env[h.env] : undefined;
  if (set) return set;
  const base =
    h.under === "xdg-config" ? (w.env.XDG_CONFIG_HOME ?? path.join(w.home, ".config")) : w.home;
  return path.join(base, h.dir);
}

/** The agent's user-level file, or null when it has none. */
export function userFileOf(id: AgentId, w: Where = here()): UserFile | null {
  const e = decisionsOf(id).everywhere;
  if ("none" in e) return null;
  const home = homeOf(e.home, w);
  return { home, file: path.join(home, e.file), kind: e.kind, ...(e.head ? { head: e.head } : {}) };
}

/**
 * The files the agents switched on read: each one's own, or, for one that
 * reads only a file the person has, the agent's it falls back on without it.
 */
export function wantedFiles(on: readonly AgentId[], w: Where = here()): UserFile[] {
  const out: UserFile[] = [];
  for (const id of on) {
    if (!runsThreads(id)) continue;
    const e = decisionsOf(id).everywhere;
    const f = userFileOf(id, w);
    if ("none" in e || !f) continue;
    if (e.onlyIfExists && !existsSync(f.file)) {
      const other = e.otherwise ? userFileOf(e.otherwise, w) : null;
      if (other) out.push(other);
    } else out.push(f);
  }
  return out;
}

/** Every agent's file, so one switched off loses Anur's lines. */
export const knownFiles = (w: Where = here()): UserFile[] =>
  AGENT_IDS.flatMap((id) => userFileOf(id, w) ?? []);

/**
 * The decisions kept for everywhere in what each agent switched on reads, and
 * out of every other agent's file; the files changed.
 */
export function wireEverywhere(
  entries: readonly CommittedEntry[],
  on: readonly AgentId[],
  w: Where = here(),
): string[] {
  return writeEverywhere(entries, wantedFiles(on, w), knownFiles(w));
}

/**
 * The same, into these agents' files alone, taking it out of none: Anur Connect runs
 * Claude Code only, and which other agents are on is the Mac app's to say.
 */
export function wireEverywhereInto(
  entries: readonly CommittedEntry[],
  into: readonly AgentId[],
  w: Where = here(),
): string[] {
  const files = wantedFiles(into, w);
  return writeEverywhere(entries, files, files);
}
