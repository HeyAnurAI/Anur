import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CommittedDecisions } from "../committed-decisions.ts";
import { closedApp } from "./offline.ts";
import { terminalHandler, type TerminalDeps } from "./terminal.ts";

// Personal decisions live in the home folder: never the real one in a test.
const HOME = realpathSync(mkdtempSync(path.join(tmpdir(), "anur-test-home-")));
process.env.HOME = HOME;

/**
 * Where a decision from a plain Claude Code session lands (docs/decisions.md,
 * "Decisions from Claude Code"): the folder open in Anur when the session is
 * inside it, else the session's own repo, found the same way with Anur open
 * and closed, and never a `.anur/` in a repo's subfolder.
 */

const QUOTE = "three retries, not infinite";
const said = (text: string) =>
  JSON.stringify({ type: "user", uuid: "u0", message: { role: "user", content: text } });

const tmp = (name: string) => realpathSync(mkdtempSync(path.join(tmpdir(), `anur-${name}-`)));
const git = (dir: string, ...args: string[]) =>
  execFileSync("git", ["-C", dir, ...args], { stdio: "pipe" })
    .toString()
    .trim();
function repo(dir: string) {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "sam@example.com");
  git(dir, "config", "user.name", "Sam");
  return dir;
}
const dirIn = (...parts: string[]) => {
  const d = path.join(...parts);
  mkdirSync(d, { recursive: true });
  return d;
};

const deps = (quote: string) => ({
  committed: (base: string) => new CommittedDecisions(base, "mac-a", () => Promise.resolve("sam")),
  me: () => Promise.resolve("Sam"),
  transcript: () => Promise.resolve(said(quote)),
});

type Mode = "open" | "closed";
async function record(
  mode: Mode,
  at: { front: string; cwd: string },
  extra: Record<string, unknown> = {},
  quote = QUOTE,
) {
  const args = { quote, decision: "Three retries, not infinite.", confidence: 0.9, ...extra };
  if (mode === "closed")
    return closedApp(
      "anur_note_decision",
      args,
      { cwd: at.cwd, appSupport: tmp("support"), meaning: null },
      deps(quote),
    );
  return windowsOpen([at.front], at.cwd, args, quote);
}

/** Anur open with these windows' folders, the first in front; none is Anur with no window. */
function windowsOpen(
  folders: readonly string[],
  cwd: string,
  args: Record<string, unknown>,
  quote = QUOTE,
  docs: string[] = [],
) {
  const open = folders.map((folder) => ({ folder, docs }));
  const call = terminalHandler({
    front: () => (open[0] ? { ...open[0], webContentsId: 1 } : null),
    openFolders: () => open,
    ...deps(quote),
  } as unknown as TerminalDeps);
  return call("anur_note_decision", {
    decision: "Three retries, not infinite.",
    confidence: 0.9,
    quote,
    ...args,
    _cwd: cwd,
  });
}

/** Every `.anur/decisions/` under a folder, as paths from it. */
function decisionDirs(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name === ".git") continue;
      const p = path.join(dir, e.name);
      if (e.name === ".anur" && existsSync(path.join(p, "decisions")))
        out.push(path.relative(root, path.join(p, "decisions")) || ".");
      walk(p);
    }
  };
  walk(root);
  return out.sort();
}
const linesIn = (home: string) =>
  readFileSync(path.join(home, ".anur/decisions/sam.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as Record<string, unknown>);

type Case = {
  name: string;
  /** Builds the folders: the folder open in Anur, where the session runs, where it should land. */
  make: () => { root: string; front: string; cwd: string; home: string; scope: string };
};

const cases: Case[] = [
  {
    name: "inside the folder open in Anur, at its repo's root",
    make: () => {
      const root = repo(tmp("in-root"));
      return { root, front: root, cwd: root, home: root, scope: "repo" };
    },
  },
  {
    name: "inside the folder open in Anur, in a subfolder of a repo inside it",
    make: () => {
      const root = tmp("in-sub");
      const api = repo(path.join(root, "api"));
      return { root, front: root, cwd: dirIn(api, "src"), home: api, scope: "folder:src" };
    },
  },
  {
    name: "outside the folder open in Anur, at its repo's root",
    make: () => {
      const root = repo(tmp("out-root"));
      return { root, front: tmp("elsewhere"), cwd: root, home: root, scope: "repo" };
    },
  },
  {
    name: "outside the folder open in Anur, in a subfolder of its repo",
    make: () => {
      const root = repo(tmp("out-sub"));
      const cwd = dirIn(root, "packages", "desktop");
      return { root, front: tmp("elsewhere"), cwd, home: root, scope: "folder:packages/desktop" };
    },
  },
  {
    name: "in a folder that is no git repo",
    make: () => {
      const root = tmp("no-git");
      return { root, front: tmp("elsewhere"), cwd: root, home: root, scope: "repo" };
    },
  },
  {
    name: "in a repo inside a repo, in the inner one's subfolder",
    make: () => {
      const root = repo(tmp("nested"));
      const inner = repo(path.join(root, "vendor", "lib"));
      const cwd = dirIn(inner, "src");
      return { root, front: tmp("elsewhere"), cwd, home: inner, scope: "folder:src" };
    },
  },
  {
    name: "in a subfolder of a git worktree",
    make: () => {
      const main = repo(tmp("wt-main"));
      git(main, "commit", "-q", "--allow-empty", "-m", "start");
      const root = path.join(tmp("wt"), "work");
      git(main, "worktree", "add", "-q", root);
      return {
        root,
        front: tmp("elsewhere"),
        cwd: dirIn(root, "src"),
        home: root,
        scope: "folder:src",
      };
    },
  },
  {
    name: "in a worktree inside the folder open in Anur",
    make: () => {
      const root = repo(tmp("wt-inside"));
      git(root, "commit", "-q", "--allow-empty", "-m", "start");
      const wt = path.join(root, ".claude", "worktrees", "x");
      git(root, "worktree", "add", "-q", wt);
      return { root, front: root, cwd: wt, home: wt, scope: "repo" };
    },
  },
];

describe("where a decision from a plain Claude Code session lands", () => {
  for (const mode of ["open", "closed"] as const)
    for (const c of cases)
      it(`${c.name}, Anur ${mode}`, async () => {
        const { root, front, cwd, home, scope } = c.make();
        const r = await record(mode, { front, cwd });
        expect("text" in r && r.text).toContain("Recorded on");
        expect(decisionDirs(root)).toEqual([
          path.join(path.relative(root, home), ".anur", "decisions"),
        ]);
        expect(linesIn(home)).toEqual([expect.objectContaining({ kind: "decision", scope })]);
        // What goes with a first decision is the repo's too, never a subfolder's.
        if (existsSync(path.join(home, ".git"))) {
          const hook = path.resolve(home, git(home, "rev-parse", "--git-path", "hooks"));
          expect(readFileSync(path.join(hook, "pre-commit"), "utf8")).toContain("anur");
          expect(existsSync(path.join(home, "CLAUDE.local.md"))).toBe(true);
          if (cwd !== home) expect(existsSync(path.join(cwd, "CLAUDE.local.md"))).toBe(false);
        }
      });

  for (const mode of ["open", "closed"] as const)
    it(`keeps one the person's words make hold everywhere in their own file, Anur ${mode}`, async () => {
      const root = repo(tmp("everywhere"));
      const cwd = dirIn(root, "src");
      const quote = "everywhere, three retries, not infinite";
      const r = await record(
        mode,
        { front: tmp("elsewhere"), cwd },
        { scope: "everywhere" },
        quote,
      );
      expect("text" in r && r.text).toContain("Recorded on every project");
      expect(decisionDirs(root)).toEqual([]);
      expect(linesIn(HOME).at(-1)).toMatchObject({ scope: "everywhere" });
    });

  for (const mode of ["open", "closed"] as const)
    it(`never files a repo's decision in the home folder, where everywhere's live, Anur ${mode}`, async () => {
      const before = existsSync(path.join(HOME, ".anur/decisions/sam.jsonl"))
        ? linesIn(HOME).length
        : 0;
      const r = await record(mode, { front: tmp("elsewhere"), cwd: HOME });
      expect("error" in r && r.error).toMatch(/isn't in a repo/);
      const after = existsSync(path.join(HOME, ".anur/decisions/sam.jsonl")) ? linesIn(HOME) : [];
      expect(after).toHaveLength(before);
    });
});

describe("which Anur window is in front never changes where it lands (2026-12-10)", () => {
  const both = async (
    folders: [string, string],
    cwd: string,
    args: Record<string, unknown> = {},
    docs: string[] = [],
  ) => {
    const [a, b] = folders;
    const one = await windowsOpen([a, b], cwd, args, QUOTE, docs);
    const two = await windowsOpen([b, a], cwd, args, QUOTE, docs);
    return [one, two];
  };

  it("a folder with no git, the session in a subfolder of it, either window in front", async () => {
    const notes = tmp("notes");
    const cwd = dirIn(notes, "drafts");
    const answers = await both([tmp("elsewhere"), notes], cwd);
    for (const r of answers) expect("text" in r && r.text).toContain("Recorded on");
    expect(decisionDirs(notes)).toEqual([path.join(".anur", "decisions")]);
    expect(linesIn(notes).map((l) => l.scope)).toEqual(["folder:drafts", "folder:drafts"]);
  });

  it("a repo open in one window, the session in its subfolder, either window in front", async () => {
    const root = repo(tmp("two-win"));
    const cwd = dirIn(root, "src");
    await both([tmp("elsewhere"), root], cwd);
    expect(decisionDirs(root)).toEqual([path.join(".anur", "decisions")]);
    expect(linesIn(root).map((l) => l.scope)).toEqual(["folder:src", "folder:src"]);
  });

  it("the deepest open folder that holds the session, either in front", async () => {
    const outer = tmp("outer");
    const inner = dirIn(outer, "notes");
    const cwd = dirIn(inner, "drafts");
    await both([outer, inner], cwd);
    expect(decisionDirs(outer)).toEqual([path.join("notes", ".anur", "decisions")]);
    expect(linesIn(inner).map((l) => l.scope)).toEqual(["folder:drafts", "folder:drafts"]);
  });

  it("a space in a repo's subfolder hands a decision about no doc to the repo's root", async () => {
    const root = repo(tmp("space-in-repo"));
    const space = dirIn(root, "packages", "desktop");
    writeFileSync(path.join(dirIn(space, ".anur"), "space.json"), "{}\n");
    const cwd = dirIn(space, "src");
    await both([tmp("elsewhere"), space], cwd);
    expect(decisionDirs(root)).toEqual([path.join(".anur", "decisions")]);
    expect(linesIn(root).map((l) => l.scope)).toEqual([
      "folder:packages/desktop/src",
      "folder:packages/desktop/src",
    ]);
  });

  it("a decision on a doc in that space stays with the space, where Anur reads it", async () => {
    const root = repo(tmp("space-doc"));
    const space = dirIn(root, "docs");
    writeFileSync(path.join(dirIn(space, ".anur"), "space.json"), "{}\n");
    writeFileSync(path.join(space, "plan.md"), "# Plan\n\nShip it.\n");
    const answers = await both([tmp("elsewhere"), space], space, { doc: "plan.md" }, ["plan.md"]);
    for (const r of answers) expect("text" in r && r.text).toContain("Recorded on plan.md");
    expect(decisionDirs(root)).toEqual([path.join("docs", ".anur", "decisions")]);
  });

  it("with Anur open and no window, it goes to the session's repo", async () => {
    const root = repo(tmp("no-window"));
    const r = await windowsOpen([], dirIn(root, "src"), {});
    expect("text" in r && r.text).toContain("Recorded on");
    expect(linesIn(root)).toEqual([expect.objectContaining({ scope: "folder:src" })]);
  });
});

describe("a decision an earlier version filed in a repo's subfolder", () => {
  it("joins the repo's file when the next one is recorded there, nothing lost", async () => {
    const root = repo(tmp("stray"));
    const sub = dirIn(root, "packages", "desktop");
    // As the version before this fix wrote it: the subfolder taken for the repo.
    const earlier = new CommittedDecisions(sub, "mac-a", () => Promise.resolve("sam"));
    const oldId = await earlier.keepFor("", "term-old", {
      kind: "decision",
      decision: "Two spaces, never tabs.",
      quote: "two spaces, never tabs",
      instead: null,
      until: null,
      who: "Sam",
    });
    const stray = path.join(sub, ".anur", "decisions");
    // A teammate's file there is theirs: left as it is.
    writeFileSync(path.join(stray, "kim.jsonl"), readFileSync(path.join(stray, "sam.jsonl")));
    const r = await record("open", { front: tmp("elsewhere"), cwd: sub });
    expect("text" in r && r.text).toContain("Recorded on");
    const kept = linesIn(root);
    expect(kept).toHaveLength(2);
    // Moved as it was meant from there: for that subfolder.
    expect(kept[0]).toMatchObject({ id: oldId, scope: "folder:packages/desktop" });
    expect(kept[1]).toMatchObject({ scope: "folder:packages/desktop" });
    expect(existsSync(path.join(stray, "sam.jsonl"))).toBe(false);
    expect(existsSync(path.join(stray, "kim.jsonl"))).toBe(true);
    // And it can still be taken back by its id from there.
    const call = terminalHandler({
      front: () => ({ folder: tmp("elsewhere"), docs: [], webContentsId: 1 }),
      ...deps(QUOTE),
    } as unknown as TerminalDeps);
    const took = await call("anur_drop_decision", { id: "term-old", _cwd: sub });
    expect("text" in took && took.text).toContain("Taken back");
  });

  it("leaves a subfolder that is a space on this Mac alone", async () => {
    const root = repo(tmp("stray-space"));
    const sub = dirIn(root, "docs");
    writeFileSync(path.join(dirIn(sub, ".anur"), "space.json"), "{}\n");
    const stray = dirIn(sub, ".anur", "decisions");
    writeFileSync(path.join(stray, "sam.jsonl"), "");
    await record("open", { front: tmp("elsewhere"), cwd: sub });
    expect(existsSync(path.join(stray, "sam.jsonl"))).toBe(true);
  });
});
