import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CommittedDecisions, decisionsHome, personIn } from "./committed-decisions.ts";

// Personal decisions live in the home folder: never the real one in a test.
process.env.HOME = mkdtempSync(path.join(tmpdir(), "anur-test-home-"));

const git = (dir: string, ...args: string[]) =>
  execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" });

function repo(dir: string) {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "sam@acme.com");
  git(dir, "config", "user.name", "Sam");
  writeFileSync(path.join(dir, "notes.md"), "# Checkout\n");
}
const commitAll = (dir: string) => {
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "x");
};
const read = (f: string) => readFileSync(f, "utf8").trim().split("\n").filter(Boolean);
const decision = {
  kind: "decision" as const,
  decision: "Three retries",
  quote: "three retries, not infinite",
  instead: "infinite",
  until: null,
  who: "Sam",
};

describe("committed decisions (18.9)", () => {
  it("adds a kept decision to the person's file, and an Undo before a commit takes it out", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(dir);
    const store = new CommittedDecisions(dir, "mac-a", () => Promise.resolve("sam"));
    await store.keep("notes.md", "Checkout", "fnd-00000001", decision);
    const file = path.join(dir, ".anur/decisions/sam.jsonl");
    const [first] = read(file).map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(first).toMatchObject({
      kind: "decision",
      scope: "section:notes.md#Checkout",
      ref: "fnd-00000001",
      decision: "Three retries",
    });
    // Kept twice: still one line.
    await store.keep("notes.md", "Checkout", "fnd-00000001", decision);
    expect(read(file)).toHaveLength(1);
    await store.drop("notes.md", "fnd-00000001");
    expect(read(file)).toHaveLength(0);
  });

  it("drops a committed decision with a line, so history keeps both, even one in another person's file", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(dir);
    const sam = new CommittedDecisions(dir, "mac-a", () => Promise.resolve("sam"));
    await sam.keep("notes.md", "Checkout", "fnd-00000001", decision);
    commitAll(dir);
    // Priya drops Sam's committed decision, as for someone who left.
    const priya = new CommittedDecisions(dir, "mac-b", () => Promise.resolve("priya"));
    await priya.drop("notes.md", "fnd-00000001");
    expect(read(path.join(dir, ".anur/decisions/sam.jsonl"))).toHaveLength(1);
    const [dropped] = read(path.join(dir, ".anur/decisions/priya.jsonl")).map(
      (l) => JSON.parse(l) as Record<string, unknown>,
    );
    expect(dropped?.kind).toBe("dropped");
    expect(await sam.current(dir)).toEqual([]);
  });

  it("puts a doc's decisions in the repo holding it, and keeps them committed in a folder that opts out", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    const api = path.join(folder, "api");
    repo(api);
    mkdirSync(path.join(api, "docs"));
    writeFileSync(path.join(api, "docs/design.md"), "# Retries\n");
    mkdirSync(path.join(api, ".anur"));
    writeFileSync(path.join(api, ".anur/.gitignore"), "*\n");
    mkdirSync(path.join(api, ".anur/docs"));
    writeFileSync(path.join(api, ".anur/docs/thread.jsonl"), "{}\n");
    expect(await decisionsHome(folder, "api/docs/design.md")).toBe(api);
    expect(await decisionsHome(folder, "notes.md")).toBe(path.resolve(folder));

    const store = new CommittedDecisions(folder, "mac-a", () => Promise.resolve("sam"));
    await store.keep("api/docs/design.md", "Retries", "fnd-00000002", {
      kind: "finding",
      claim: "The job runs at 2am",
      source: "cron.ts:4",
    });
    const [line] = read(path.join(api, ".anur/decisions/sam.jsonl")).map(
      (l) => JSON.parse(l) as Record<string, unknown>,
    );
    expect(line?.scope).toBe("section:docs/design.md#Retries");
    git(api, "add", "-A");
    const staged = git(api, "diff", "--cached", "--name-only").trim().split("\n");
    expect(staged).toContain(".anur/decisions/sam.jsonl");
    expect(staged).not.toContain(".anur/docs/thread.jsonl");
  });
});

describe("one person, one name (2026-11-19 review)", () => {
  it("joins a file kept under the person's email hash to their login's, on their next decision", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    mkdirSync(path.join(dir, ".anur/decisions"), { recursive: true });
    const old = path.join(dir, ".anur/decisions/e-5f56042a44fb.jsonl");
    const before = JSON.stringify({
      id: "11111111-1111-4111-8111-111111111111",
      at: "2026-11-18T10:00:00.000Z",
      seq: 0,
      dev: "mac-a",
      kind: "decision",
      scope: "section:notes.md#Checkout",
      ref: "fnd-00000000",
      decision: "Two retries",
      quote: null,
      instead: null,
      until: null,
      who: "Sam",
    });
    writeFileSync(old, `${before}\n`);
    const store = new CommittedDecisions(
      dir,
      "mac-a",
      () => Promise.resolve("sam"),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => Promise.resolve("e-5f56042a44fb"),
    );
    await store.keep("notes.md", "Checkout", "fnd-00000001", decision);
    expect(existsSync(old)).toBe(false);
    const mine = read(path.join(dir, ".anur/decisions/sam.jsonl"));
    expect(mine).toHaveLength(2);
    expect(mine[0]).toBe(before);
  });
});

describe("the opened folder's one reader (18.14)", () => {
  it("collects its own decisions and each repo's, saying which home each came from", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    writeFileSync(path.join(folder, "plan.md"), "# Plan\n");
    const api = path.join(folder, "api");
    repo(api);
    const store = new CommittedDecisions(folder, "mac-a", () => Promise.resolve("sam"));
    await store.keep("plan.md", "Plan", "fnd-00000003", decision);
    await store.keep("api/notes.md", "Checkout", "fnd-00000004", {
      ...decision,
      decision: "Use Stripe",
    });
    const all = await store.all(["api"]);
    expect(all.map((e) => [e.home, e.kind === "decision" ? e.decision : "", e.scope])).toEqual([
      ["", "Three retries", "section:plan.md#Plan"],
      ["api", "Use Stripe", "section:notes.md#Checkout"],
    ]);
  });
});

describe("the pre-commit hook comes with the first decision (23.6)", () => {
  it("puts Anur's lines in a repo's hook when a decision lands there, and in no plain folder", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    const api = path.join(folder, "api");
    repo(api);
    writeFileSync(path.join(folder, "plan.md"), "# Plan\n");
    const store = new CommittedDecisions(folder, "mac-a", () => Promise.resolve("sam"));
    await store.keep("api/notes.md", "Checkout", "fnd-00000010", decision);
    expect(readFileSync(path.join(api, ".git", "hooks", "pre-commit"), "utf8")).toContain(
      "# anur:pre-commit begin",
    );
    await store.keep("plan.md", "Plan", "fnd-00000011", decision);
    expect(existsSync(path.join(folder, ".git"))).toBe(false);
  });
});

describe("whose file, in an app opened from Finder (23.2)", () => {
  it("finds gh on the login shell's PATH, though the app's own PATH is bare", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-gh-"));
    repo(dir);
    git(dir, "remote", "add", "origin", "https://github.com/acme/api.git");
    const bin = mkdtempSync(path.join(tmpdir(), "anur-gh-bin-"));
    writeFileSync(path.join(bin, "gh"), "#!/bin/sh\necho octocat\n", { mode: 0o755 });
    const before = process.env.PATH;
    process.env.PATH = "/usr/bin:/bin:/usr/sbin:/sbin";
    try {
      expect(await personIn(dir, () => Promise.resolve(`${bin}:/usr/bin:/bin`))).toBe("octocat");
      // Where the login shell can't find gh either, the email hash, as before.
      expect(await personIn(dir, () => Promise.resolve("/usr/bin:/bin"))).toMatch(
        /^e-[0-9a-f]{12}$/,
      );
    } finally {
      process.env.PATH = before;
    }
  });
});

describe("one's next session sees a decision at once (23.9)", () => {
  it("writes the kept decision into CLAUDE.local.md, before any commit, and takes it out on Undo", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(dir);
    const store = new CommittedDecisions(dir, "mac-a", () => Promise.resolve("sam"));
    await store.keep("notes.md", "Checkout", "fnd-00000020", decision, "folder");
    const local = path.join(dir, "CLAUDE.local.md");
    expect(readFileSync(local, "utf8")).toContain("- Three retries. Instead of: infinite. (Sam");
    expect(git(dir, "status", "--porcelain")).not.toContain("CLAUDE.local.md");
    await store.drop("notes.md", "fnd-00000020");
    expect(existsSync(local)).toBe(false);
  });

  it("counts one kept on a single section there, as the team's block will (2026-12-11)", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(dir);
    const store = new CommittedDecisions(dir, "mac-a", () => Promise.resolve("sam"));
    await store.keep("notes.md", "Checkout", "fnd-00000020", decision);
    const local = path.join(dir, "CLAUDE.local.md");
    const block = readFileSync(local, "utf8");
    expect(block).not.toContain("- Three retries");
    expect(block).toContain("1 more is kept on single docs");
    expect(git(dir, "status", "--porcelain")).not.toContain("CLAUDE.local.md");
    await store.drop("notes.md", "fnd-00000020");
    expect(existsSync(local)).toBe(false);
  });
});

describe("how far a decision reaches (18.3)", () => {
  function stores() {
    const folder = mkdtempSync(path.join(tmpdir(), "anur-scope-"));
    repo(folder);
    const personal = mkdtempSync(path.join(tmpdir(), "anur-personal-"));
    const everywhere: string[][] = [];
    const store = new CommittedDecisions(
      folder,
      "mac-a",
      () => Promise.resolve("sam"),
      () => undefined,
      () => undefined,
      personal,
      (entries) => {
        everywhere.push(entries.map((e) => (e.kind === "decision" ? e.decision : "")));
      },
    );
    return { folder, personal, store, everywhere };
  }

  it("keeps a decision for its section, its doc, or its repo, as scopes readers know", async () => {
    const { folder, store } = stores();
    await store.keep("notes.md", "Checkout", "r-section", decision, "section");
    await store.keep("notes.md", "Checkout", "r-doc", decision, "doc");
    await store.keep("notes.md", "Checkout", "r-folder", decision, "folder");
    const scopes: Record<string, string> = Object.fromEntries(
      (await store.current(folder)).map((e) => [e.ref ?? "", e.scope]),
    );
    expect(scopes).toEqual({
      "r-section": "section:notes.md#Checkout",
      "r-doc": "section:notes.md#",
      "r-folder": "repo",
    });
  });

  it("moves a decision kept again at another scope, leaving one, not two", async () => {
    const { folder, store } = stores();
    await store.keep("notes.md", "Checkout", "r-1", decision, "section");
    await store.keep("notes.md", "Checkout", "r-1", decision, "doc");
    expect((await store.current(folder)).map((e) => [e.ref, e.scope])).toEqual([
      ["r-1", "section:notes.md#"],
    ]);
  });

  it("keeps an everywhere decision in the person's own file, out of the repo, and in their user CLAUDE.md", async () => {
    const { folder, personal, store, everywhere } = stores();
    await store.keep("notes.md", "Checkout", "r-e", decision, "everywhere");
    expect(await store.current(folder)).toEqual([]);
    expect(existsSync(path.join(personal, ".anur", "decisions", "sam.jsonl"))).toBe(true);
    const all = await store.all([]);
    expect(all.map((e) => [e.ref, e.scope, e.home])).toEqual([["r-e", "everywhere", "~"]]);
    // Written before keep answers, with no wait (2026-12-11).
    expect(everywhere.at(-1)).toEqual(["Three retries"]);
    // Moved to the repo, it leaves the personal file.
    await store.keep("notes.md", "Checkout", "r-e", decision, "folder");
    expect((await store.all([])).map((e) => [e.ref, e.home])).toEqual([["r-e", ""]]);
    expect(everywhere.at(-1)).toEqual([]);
  });

  it("answers only once the agents' files are written, even when writing them takes a while", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "anur-scope-"));
    repo(folder);
    const written: string[][] = [];
    const store = new CommittedDecisions(
      folder,
      "mac-a",
      () => Promise.resolve("sam"),
      () => undefined,
      () => undefined,
      mkdtempSync(path.join(tmpdir(), "anur-personal-")),
      async (entries) => {
        await new Promise((r) => setTimeout(r, 50));
        written.push(entries.map((e) => (e.kind === "decision" ? e.decision : "")));
      },
    );
    await store.keep("notes.md", "Checkout", "r-slow", decision, "everywhere");
    expect(written).toEqual([["Three retries"]]);
    expect(await store.drop("notes.md", "r-slow")).toBe(true);
    expect(written.at(-1)).toEqual([]);
  });

  it("says whether anything was taken back, and takes one back by its own ID too", async () => {
    const { store, everywhere } = stores();
    const id = await store.keep("notes.md", "Checkout", "r-e", decision, "everywhere");
    expect(await store.drop("notes.md", "no-such-ref")).toBe(false);
    expect((await store.all([])).map((e) => e.ref)).toEqual(["r-e"]);
    expect(await store.drop("notes.md", id ?? "")).toBe(true);
    expect(await store.all([])).toEqual([]);
    await new Promise((r) => setTimeout(r, 20));
    expect(everywhere.at(-1)).toEqual([]);
  });
});

describe("a decision on a call reaches the other end (23.10)", () => {
  it("asks for the other repo's list when one is kept or taken back, and not for a part's", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(path.join(dir, "web"));
    let asked = 0;
    const store = new CommittedDecisions(
      dir,
      "mac-a",
      () => Promise.resolve("sam"),
      () => undefined,
      () => undefined,
      dir,
      () => undefined,
      () => {
        asked++;
      },
    );
    await store.keepFor("web", "r-1", decision, {
      kind: "edge",
      scope: "edge:web/|api/|http|/v1/users",
      on: "web → api: /v1/users",
      repo: "api",
    });
    expect(asked).toBe(1);
    const [line] = read(path.join(dir, "web", ".anur", "decisions", "sam.jsonl"));
    expect(JSON.parse(line ?? "{}")).toMatchObject({
      scope: "edge:web/|api/|http|/v1/users",
      within: null,
    });
    await store.drop("web/.anur-here", "r-1");
    expect(asked).toBe(2);
    await store.keepFor("web", "r-2", decision, {
      kind: "part",
      scope: "part:p1",
      on: "web",
      repo: "web",
      dir: "web",
    });
    expect(asked).toBe(2);
  });
});

describe("a decision that needs a look (18.2)", () => {
  it("is kept again with no end date, moved to the doc, or dropped, and history keeps what was committed", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(dir);
    const store = new CommittedDecisions(dir, "mac-a", () => Promise.resolve("sam"));
    await store.keep("notes.md", "Checkout › Retries", "r-1", { ...decision, until: "2026-01-01" });
    const file = path.join(dir, ".anur", "decisions", "sam.jsonl");
    commitAll(dir);
    const [first] = await store.current(dir);
    await store.revise("", first?.id ?? "", { until: null });
    // Committed already: a "dropped" line, and the decision again with no "until".
    const now = await store.current(dir);
    expect(now.map((e) => [e.kind === "decision" ? e.until : "", e.ref, e.scope])).toEqual([
      [null, "r-1", "section:notes.md#Checkout › Retries"],
    ]);
    expect(read(file).map((l) => (JSON.parse(l) as { kind: string }).kind)).toEqual([
      "decision",
      "dropped",
      "decision",
    ]);
    // Not yet committed: moved to the whole doc, the line replaced.
    await store.revise("", now[0]?.id ?? "", { scope: "section:notes.md#" });
    expect((await store.current(dir)).map((e) => e.scope)).toEqual(["section:notes.md#"]);
    expect(read(file)).toHaveLength(3);
    const [moved] = await store.current(dir);
    await store.revise("", moved?.id ?? "", "drop");
    expect(await store.current(dir)).toEqual([]);
  });
});

describe("a decision reworded from the Decisions view", () => {
  it("is kept in the new words, as the one who reworded it, its old quote gone", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(dir);
    const store = new CommittedDecisions(dir, "mac-a", () => Promise.resolve("sam"));
    await store.keep("notes.md", "Checkout › Retries", "r-1", decision);
    commitAll(dir);
    const [first] = await store.current(dir);
    await store.revise("", first?.id ?? "", { decision: "Retry twice, then stop.", who: "Priya" });
    const now = await store.current(dir);
    expect(now).toHaveLength(1);
    expect(now[0]).toMatchObject({
      kind: "decision",
      decision: "Retry twice, then stop.",
      quote: null,
      who: "Priya",
      ref: "r-1",
      scope: "section:notes.md#Checkout › Retries",
    });
  });
});

describe("a rule for how the agent works (2026-12-11)", () => {
  const rule = { ...decision, decision: "pnpm check before reports", concerns: "work" as const };

  it("is kept in the person's own file, which git never takes, and read only for them", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(dir);
    const local: { home: string; rules: string[] }[] = [];
    const sam = new CommittedDecisions(
      dir,
      "mac-a",
      () => Promise.resolve("sam"),
      () => undefined,
      () => undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      (home, rules) => {
        local.push({
          home,
          rules: rules.flatMap((e) => (e.kind === "decision" ? [e.decision] : [])),
        });
      },
    );
    await sam.keep("notes.md", "Checkout", "fnd-00000001", rule, "doc");
    await sam.keep("notes.md", "Checkout", "fnd-00000002", decision, "doc");
    const own = path.join(dir, ".anur/personal/sam.jsonl");
    expect(read(own)).toHaveLength(1);
    expect(read(path.join(dir, ".anur/decisions/sam.jsonl"))).toHaveLength(1);
    // Git never takes it, not even with everything added.
    commitAll(dir);
    expect(git(dir, "ls-files", ".anur")).not.toContain("personal");
    expect(git(dir, "check-ignore", ".anur/personal/sam.jsonl").trim()).toBe(
      ".anur/personal/sam.jsonl",
    );
    // Sam reads it, at its reach; Priya, in the same folder, never does.
    expect((await sam.current(dir)).map((e) => [e.ref, e.scope])).toEqual([
      ["fnd-00000002", "section:notes.md#"],
      ["fnd-00000001", "section:notes.md#"],
    ]);
    const priya = new CommittedDecisions(dir, "mac-b", () => Promise.resolve("priya"));
    expect((await priya.current(dir)).map((e) => e.ref)).toEqual(["fnd-00000002"]);
    // Sam's own CLAUDE.local.md lists it, for terminal sessions here.
    expect(local.at(-1)).toEqual({ home: dir, rules: ["pnpm check before reports"] });
    // Dropped: it simply comes out, with nothing committed.
    expect(await sam.drop("notes.md", "fnd-00000001")).toBe(true);
    expect(read(own)).toHaveLength(0);
    expect(git(dir, "status", "--porcelain")).toBe("");
    expect(local.at(-1)?.rules).toEqual([]);
  });

  it("committed before rules were kept apart, is its person's own now and leaves the team's list", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(dir);
    mkdirSync(path.join(dir, ".anur/decisions"), { recursive: true });
    const old = {
      id: "old-00000001",
      at: "2026-12-01T10:00:00.000Z",
      seq: 0,
      dev: "mac-a",
      kind: "decision",
      scope: "repo",
      ref: "fnd-old",
      decision: "Tasks stay in Linear",
      quote: "keep tasks in Linear",
      instead: null,
      until: null,
      who: "Sam",
      concerns: "work",
    };
    writeFileSync(path.join(dir, ".anur/decisions/sam.jsonl"), `${JSON.stringify(old)}\n`);
    commitAll(dir);
    const sam = new CommittedDecisions(dir, "mac-a", () => Promise.resolve("sam"));
    const priya = new CommittedDecisions(dir, "mac-b", () => Promise.resolve("priya"));
    expect((await sam.current(dir)).map((e) => e.id)).toEqual(["old-00000001"]);
    expect(await priya.current(dir)).toEqual([]);
    // Kept again with no end, it moves to Sam's own file; the committed one gets a drop line.
    await sam.revise("", "old-00000001", { until: null });
    expect(read(path.join(dir, ".anur/personal/sam.jsonl"))).toHaveLength(1);
    expect(
      read(path.join(dir, ".anur/decisions/sam.jsonl")).map(
        (l) => (JSON.parse(l) as { kind: string }).kind,
      ),
    ).toEqual(["decision", "dropped"]);
    expect((await sam.current(dir)).map((e) => (e.kind === "decision" ? e.decision : ""))).toEqual([
      "Tasks stay in Linear",
    ]);
    expect(await priya.current(dir)).toEqual([]);
  });
});

describe("a decision kept in a private chat (2026-12-11)", () => {
  it("goes to the person's own file whatever it's about, and stays there when kept again", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(dir);
    const sam = new CommittedDecisions(dir, "mac-a", () => Promise.resolve("sam"));
    await sam.keep("notes.md", "Checkout", "fnd-p1", { ...decision, private: true }, "doc");
    await sam.keep("notes.md", "Checkout", "fnd-p2", {
      kind: "finding",
      claim: "Job runs at 2am",
      source: "cron.ts",
      private: true,
    });
    const own = path.join(dir, ".anur/personal/sam.jsonl");
    expect(read(own)).toHaveLength(2);
    expect(read(own).join("\n")).not.toContain('"private"');
    expect(existsSync(path.join(dir, ".anur/decisions/sam.jsonl"))).toBe(false);
    commitAll(dir);
    expect(git(dir, "ls-files", ".anur")).not.toContain("personal");
    const priya = new CommittedDecisions(dir, "mac-b", () => Promise.resolve("priya"));
    expect(await priya.current(dir)).toEqual([]);
    // Kept again with no end date: where it was, never moved into the team's file.
    const [kept] = (await sam.current(dir)).filter((e) => e.ref === "fnd-p1");
    await sam.revise("", kept?.id ?? "", { until: null });
    expect(read(own)).toHaveLength(2);
    expect(existsSync(path.join(dir, ".anur/decisions/sam.jsonl"))).toBe(false);
  });
});

describe("a person's own, kept from a repo's subfolder (2026-12-11, with 830)", () => {
  it("lands in personal/ at the repo's root, and the stray file's move carries none of it", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "anur-dec-"));
    repo(root);
    // A stray file an earlier version wrote where a terminal session ran, with one old work rule.
    mkdirSync(path.join(root, "api/.anur/decisions"), { recursive: true });
    const old = {
      id: "old-00000001",
      at: "2026-12-01T10:00:00.000Z",
      seq: 0,
      dev: "mac-a",
      kind: "decision",
      scope: "repo",
      ref: "fnd-old",
      decision: "Tasks stay in Linear",
      quote: "keep tasks in Linear",
      instead: null,
      until: null,
      who: "Sam",
      concerns: "work",
    };
    writeFileSync(path.join(root, "api/.anur/decisions/sam.jsonl"), `${JSON.stringify(old)}\n`);
    const sam = new CommittedDecisions(root, "mac-a", () => Promise.resolve("sam"));
    const rule = { ...decision, decision: "pnpm check before reports", concerns: "work" as const };
    await sam.keepFor("api", "fnd-w1", rule);
    await sam.keepFor("api", "fnd-p1", { ...decision, private: true });
    // Both at the root's personal file, none in the subfolder.
    const own = read(path.join(root, ".anur/personal/sam.jsonl")).map(
      (l) => JSON.parse(l) as { ref: string; scope: string },
    );
    expect(own.map((l) => [l.ref, l.scope])).toEqual([
      ["fnd-w1", "folder:api"],
      ["fnd-p1", "folder:api"],
    ]);
    expect(existsSync(path.join(root, "api/.anur/personal"))).toBe(false);
    // The stray file moved its own line only, rerooted; nothing personal is committed.
    const team = read(path.join(root, ".anur/decisions/sam.jsonl")).join("\n");
    expect(team).toContain("old-00000001");
    expect(team).not.toContain("fnd-w1");
    expect(team).not.toContain("fnd-p1");
    commitAll(root);
    expect(git(root, "ls-files")).not.toContain("personal");
    // Sam's own, the moved old rule included; a teammate reads none of them.
    expect((await sam.current(root)).map((e) => e.ref).sort()).toEqual([
      "fnd-old",
      "fnd-p1",
      "fnd-w1",
    ]);
    const priya = new CommittedDecisions(root, "mac-b", () => Promise.resolve("priya"));
    expect(await priya.current(root)).toEqual([]);
  });
});
