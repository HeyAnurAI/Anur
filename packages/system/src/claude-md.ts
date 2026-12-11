import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { currentEntries, renderBlock, teamFiles } from "@anur/core";
import { writeLocalMd } from "./claude-local.ts";

/**
 * The team's block for one repo (23.5), in its `CLAUDE.md` and `AGENTS.md`
 * (2026-12-10; `teamFiles` in core says which gets what), from its `.anur/decisions/`
 * files: as they are in the working tree, or, with `staged`, as they are
 * about to be committed, so the pre-commit hook (23.6) writes what the
 * commit holds and every Mac writes the same bytes.
 */

const DIR = ".anur/decisions";

function git(repo: string, ...args: string[]): string | null {
  try {
    return execFileSync("git", ["-C", repo, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

/**
 * The day the commit is made, for an "until" that has passed (23.3): git's
 * own GIT_COMMITTER_DATE when it's set, as in a rebase or a scripted commit,
 * else now.
 */
function commitDay(): Date {
  const given = process.env.GIT_COMMITTER_DATE;
  const at = given ? new Date(given) : new Date();
  return Number.isNaN(at.getTime()) ? new Date() : at;
}

/** Each person's decisions file, by whose it is. */
export function decisionFiles(repo: string, staged = false): { person: string; text: string }[] {
  const person = (f: string) => path.basename(f, ".jsonl");
  if (staged) {
    const listed = (git(repo, "ls-files", "--cached", "--", `${DIR}/*.jsonl`) ?? "")
      .split("\n")
      .filter(Boolean);
    return listed.map((f) => ({ person: person(f), text: git(repo, "show", `:${f}`) ?? "" }));
  }
  let names: string[];
  try {
    names = readdirSync(path.join(repo, DIR)).filter((n) => n.endsWith(".jsonl"));
  } catch {
    return [];
  }
  return names.sort().map((n) => ({
    person: person(n),
    text: (() => {
      try {
        return readFileSync(path.join(repo, DIR, n), "utf8");
      } catch {
        return "";
      }
    })(),
  }));
}

/** The instruction files the team's block goes in (2026-12-10): Claude Code's, and every other agent's. */
export const TEAM_FILES = ["CLAUDE.md", "AGENTS.md"] as const;
export type TeamFile = (typeof TEAM_FILES)[number];

type Texts = Record<TeamFile, string | null>;

function readOrNull(file: string): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/** Both files with the block brought up to date; null for a file that shouldn't exist. */
function nextTexts(now: Texts, block: string | null): Texts {
  const next = teamFiles({ claude: now["CLAUDE.md"], agents: now["AGENTS.md"] }, block);
  return { "CLAUDE.md": next.claude, "AGENTS.md": next.agents };
}

/**
 * The repo's `CLAUDE.md` and `AGENTS.md` with the block brought up to date:
 * each file's text now and next (null when it needn't exist), and whether
 * either changed.
 */
export function teamMdFor(
  repo: string,
  opts: { staged?: boolean } = {},
): {
  files: { name: TeamFile; file: string; now: string | null; next: string | null }[];
  changed: boolean;
} {
  const now = Object.fromEntries(
    TEAM_FILES.map((n) => [n, readOrNull(path.join(repo, n))]),
  ) as Texts;
  const next = nextTexts(
    now,
    renderBlock(currentEntries(decisionFiles(repo, opts.staged)), "team", commitDay()),
  );
  const files = TEAM_FILES.map((name) => ({
    name,
    file: path.join(repo, name),
    now: now[name],
    next: next[name],
  }));
  return { files, changed: files.some((f) => f.next !== f.now) };
}

/** Put each file as it should be in the working tree; whether any changed. */
function writeWorking(repo: string, want: (now: Texts) => Texts): boolean {
  const now = Object.fromEntries(
    TEAM_FILES.map((n) => [n, readOrNull(path.join(repo, n))]),
  ) as Texts;
  const next = want(now);
  let changed = false;
  for (const name of TEAM_FILES) {
    if (next[name] === now[name]) continue;
    const file = path.join(repo, name);
    // Taken away only when Anur's block was all it held.
    if (next[name] === null) rmSync(file, { force: true });
    else writeFileSync(file, next[name]);
    changed = true;
  }
  return changed;
}

/** Write the block into the repo's `CLAUDE.md` and `AGENTS.md` when it changed; whether it did. */
export function writeClaudeMd(repo: string, opts: { staged?: boolean } = {}): boolean {
  const block = renderBlock(currentEntries(decisionFiles(repo, opts.staged)), "team", commitDay());
  return writeWorking(repo, (now) => nextTexts(now, block));
}

/**
 * For the pre-commit hook (23.6): the block from the staged decisions,
 * written into git's index as `CLAUDE.md` and `AGENTS.md` with the rest of
 * each staged file as it was, so only the block is staged and none of the
 * person's own unstaged edits; then the same block in the working files, so
 * they match. Whether the commit's files changed.
 */
export function stageClaudeMd(repo: string): boolean {
  const block = renderBlock(currentEntries(decisionFiles(repo, true)), "team", commitDay());
  const staged = Object.fromEntries(
    TEAM_FILES.map((n) => [
      n,
      git(repo, "cat-file", "-e", `:${n}`) === null ? null : git(repo, "show", `:${n}`),
    ]),
  ) as Texts;
  const next = nextTexts(staged, block);
  let changed = false;
  for (const name of TEAM_FILES) {
    const text = next[name];
    if (text === staged[name]) continue;
    if (text === null) {
      execFileSync("git", ["-C", repo, "update-index", "--force-remove", "--", name]);
    } else {
      const sha = execFileSync("git", ["-C", repo, "hash-object", "-w", "--stdin"], {
        input: text,
        encoding: "utf8",
      }).trim();
      execFileSync("git", [
        "-C",
        repo,
        "update-index",
        "--add",
        "--cacheinfo",
        `100644,${sha},${name}`,
      ]);
    }
    changed = true;
  }
  writeWorking(repo, (now) => nextTexts(now, block));
  // The person's own not-yet-merged list catches up too (23.9).
  try {
    writeLocalMd(repo);
  } catch {
    // Never in the way of a commit.
  }
  return changed;
}
