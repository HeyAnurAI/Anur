import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CommittedDecisions } from "../committed-decisions.ts";
import { closedApp } from "./offline.ts";

process.env.HOME = mkdtempSync(path.join(tmpdir(), "anur-test-home-"));

const said = (text: string) =>
  JSON.stringify({ type: "user", uuid: "u0", message: { role: "user", content: text } });

describe("decisions with Anur closed (2026-11-19)", () => {
  it("records into the session's repo with the same checks, and names no doc", async () => {
    const repo = mkdtempSync(path.join(tmpdir(), "anur-off-"));
    execFileSync("git", ["-C", repo, "init", "-q"]);
    const sub = path.join(repo, "src");
    mkdirSync(sub);
    const at = { cwd: sub, appSupport: mkdtempSync(path.join(tmpdir(), "anur-support-")) };
    const deps = {
      committed: (base: string) =>
        new CommittedDecisions(base, "mac-a", () => Promise.resolve("sam")),
      me: () => Promise.resolve("Sam"),
      transcript: () => Promise.resolve(said("no, three retries, not infinite")),
    };
    const long = await closedApp(
      "anur_note_decision",
      {
        quote: "three retries, not infinite",
        decision: "We always retry three times and never retry forever.",
        confidence: 0.9,
      },
      at,
      deps,
    );
    expect("error" in long && long.error).toMatch(/someone's voice|at most 7 words/);
    const ok = await closedApp(
      "anur_note_decision",
      {
        quote: "three retries, not infinite",
        decision: "Three retries, not infinite.",
        confidence: 0.9,
      },
      at,
      deps,
    );
    expect("text" in ok && ok.text).toMatch(/Anur is closed/);
    const line = JSON.parse(
      readFileSync(path.join(repo, ".anur/decisions/sam.jsonl"), "utf8").trim(),
    ) as Record<string, unknown>;
    expect(line).toMatchObject({
      kind: "decision",
      decision: "Three retries, not infinite.",
      scope: "folder:src",
    });
    const doc = await closedApp(
      "anur_note_decision",
      { quote: "x", decision: "X.", confidence: 0.9, doc: "plan.md" },
      at,
      deps,
    );
    expect("error" in doc && doc.error).toMatch(/There's no plan.md in/);
  });
});

describe("a decision for everywhere with Anur closed (2026-12-11)", () => {
  it("is in each switched-on agent's file before the tool answers, so a process that exits then loses nothing", async () => {
    const home = process.env.HOME ?? "";
    mkdirSync(path.join(home, ".claude"), { recursive: true });
    const repo = mkdtempSync(path.join(tmpdir(), "anur-off-"));
    execFileSync("git", ["-C", repo, "init", "-q"]);
    execFileSync("git", ["-C", repo, "config", "user.email", "sam@example.com"]);
    const at = { cwd: repo, appSupport: mkdtempSync(path.join(tmpdir(), "anur-support-")) };
    const r = await closedApp(
      "anur_note_decision",
      {
        quote: "for every project, answer in British English",
        decision: "Answers use British English.",
        confidence: 0.95,
        scope: "everywhere",
      },
      at,
      {
        me: () => Promise.resolve("Sam"),
        transcript: () => Promise.resolve(said("for every project, answer in British English")),
      },
    );
    expect("text" in r && r.text).toMatch(/every project/);
    // Read at once, as the moment the program could exit: Claude Code is on by default.
    expect(readFileSync(path.join(home, ".claude", "CLAUDE.md"), "utf8")).toContain(
      "- Answers use British English. (Sam)",
    );
  });
});

/** A repo with one doc, and Anur's support folder, as a closed Anur left them. */
function closedRepo() {
  const repo = mkdtempSync(path.join(tmpdir(), "anur-closed-"));
  execFileSync("git", ["-C", repo, "init", "-q"]);
  writeFileSync(
    path.join(repo, "plan.md"),
    "# Plan\n\n## Risks\n\nThe retry storm, see [[notes]].\n\n## Launch\n\nShip on Friday.\n",
  );
  writeFileSync(path.join(repo, "notes.md"), "# Notes\n\nRetry timing is three tries.\n");
  const appSupport = mkdtempSync(path.join(tmpdir(), "anur-support-"));
  const call = (tool: string, args: Record<string, unknown>) =>
    closedApp(tool, args, { cwd: repo, appSupport, meaning: null });
  const text = (r: Awaited<ReturnType<typeof call>>) => ("text" in r ? r.text : `ERROR ${r.error}`);
  return { repo, call, text };
}

describe("Anur's tools with Anur closed (P0.5)", () => {
  it("searches the repo by words, and says meaning needs Anur", async () => {
    const { call, text } = closedRepo();
    const r = text(await call("anur_search_sections", { words: "retry" }));
    expect(r).toMatch(/Plan.*Risks|Risks/);
    expect(r).toMatch(/notes\.md/);
    expect(r).toMatch(/words only/);
  });

  it("outlines a doc with each section's ID", async () => {
    const { call, text } = closedRepo();
    const r = text(await call("anur_outline", { doc: "plan" }));
    expect(r).toMatch(/- Risks \[/);
    expect(r).toMatch(/- Launch \[/);
  });

  it("gives a section's bundle", async () => {
    const { call, text } = closedRepo();
    expect(text(await call("anur_section_bundle", { doc: "plan", section: "Risks" }))).toMatch(
      /retry storm/,
    );
  });

  it("reads sections, several in one call", async () => {
    const { call, text } = closedRepo();
    const r = text(
      await call("anur_read_section", { doc: "plan", section: "Risks", more: ["Launch"] }),
    );
    expect(r).toMatch(/retry storm/);
    expect(r).toMatch(/Ship on Friday/);
  });

  it("follows a section's links out and in", async () => {
    const { call, text } = closedRepo();
    expect(text(await call("anur_links", { doc: "plan", section: "Risks" }))).toMatch(/notes\.md/);
    expect(text(await call("anur_links", { doc: "notes" }))).toMatch(/plan\.md › Risks/);
  });

  it("lists a doc's threads", async () => {
    const { call } = closedRepo();
    expect("text" in (await call("anur_list_threads", { doc: "plan" }))).toBe(true);
  });

  it("sets a mark in the heading, as Anur would", async () => {
    const { repo, call, text } = closedRepo();
    const r = text(await call("anur_set_mark", { doc: "plan", section: "Launch", status: "done" }));
    expect(r).toMatch(/Anur is closed/);
    expect(readFileSync(path.join(repo, "plan.md"), "utf8")).toMatch(/## Launch ✅/);
  });

  it("makes a doc, and says Anur shows it when opened", async () => {
    const { repo, call, text } = closedRepo();
    const r = text(
      await call("anur_create_doc", { name: "Retro", markdown: "# Retro\n\nWent well.\n" }),
    );
    expect(r).toMatch(/Made Retro\.md/);
    expect(r).not.toMatch(/opened it/);
    expect(readFileSync(path.join(repo, "Retro.md"), "utf8")).toMatch(/Went well/);
  });

  it("edits a section at once, as Anur's own edits land", async () => {
    const { repo, call, text } = closedRepo();
    expect(
      text(
        await call("anur_propose_preview", {
          doc: "plan",
          section: "Launch",
          text: "Ship Monday.",
        }),
      ),
    ).toMatch(/Changed "Plan > Launch"/);
    const after = readFileSync(path.join(repo, "plan.md"), "utf8");
    expect(after).toMatch(/## Launch\n\nShip Monday\./);
    expect(after).not.toMatch(/Ship on Friday/);
    expect(after).toMatch(/retry storm/);
  });

  it("says only showing a doc needs Anur", async () => {
    const { call } = closedRepo();
    const r = await call("anur_open", { doc: "plan" });
    expect("error" in r && r.error).toMatch(/Anur is closed/);
  });
});
