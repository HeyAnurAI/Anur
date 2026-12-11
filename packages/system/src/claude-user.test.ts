import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CommittedEntry } from "@anur/core";
import { writeEverywhere, type UserFile } from "./claude-user.ts";

const decision = {
  id: "d-1",
  at: "2026-11-18T10:00:00.000Z",
  dev: "m",
  seq: 0,
  kind: "decision",
  scope: "everywhere",
  ref: null,
  decision: "Answer in British English.",
  quote: "always British English",
  instead: null,
  until: null,
  who: "Sam",
  person: "sam",
} as CommittedEntry;

describe("decisions kept for everywhere, in agents' user files (18.3)", () => {
  const home = () => mkdtempSync(path.join(tmpdir(), "anur-agent-"));

  it("adds the block after the person's own text and takes it out when none are left", () => {
    const dir = home();
    const f: UserFile = { home: dir, file: path.join(dir, "CLAUDE.md"), kind: "block" };
    writeFileSync(f.file, "# Me\n\nPrefer short answers.\n");
    expect(writeEverywhere([decision], [f], [f])).toEqual([f.file]);
    const text = readFileSync(f.file, "utf8");
    expect(text.startsWith("# Me\n\nPrefer short answers.\n")).toBe(true);
    expect(text).toContain("## Decisions that apply everywhere");
    expect(text).toContain("- Answer in British English. (Sam)");
    expect(writeEverywhere([decision], [f], [f])).toEqual([]);
    expect(writeEverywhere([], [f], [f])).toEqual([f.file]);
    expect(readFileSync(f.file, "utf8")).toBe("# Me\n\nPrefer short answers.\n");
  });

  it("writes nothing where the agent isn't set up", () => {
    const dir = path.join(home(), "not-here");
    const f: UserFile = { home: dir, file: path.join(dir, "CLAUDE.md"), kind: "block" };
    expect(writeEverywhere([decision], [f], [f])).toEqual([]);
    expect(existsSync(dir)).toBe(false);
  });

  it("a known file not wanted loses Anur's lines, keeps the person's, and is never made", () => {
    const dir = home();
    const f: UserFile = { home: dir, file: path.join(dir, "AGENTS.md"), kind: "block" };
    writeFileSync(f.file, "Mine.\n");
    writeEverywhere([decision], [f], [f]);
    expect(writeEverywhere([decision], [], [f])).toEqual([f.file]);
    expect(readFileSync(f.file, "utf8")).toBe("Mine.\n");
    const g: UserFile = { home: dir, file: path.join(dir, "OTHER.md"), kind: "block" };
    expect(writeEverywhere([decision], [], [g])).toEqual([]);
    expect(existsSync(g.file)).toBe(false);
  });

  it("an own file: made with its head, removed with the last decision or when not wanted", () => {
    const dir = home();
    const f: UserFile = {
      home: dir,
      file: path.join(dir, "steering", "anur-decisions.md"),
      kind: "own",
      head: "---\ninclusion: always\n---\n\n",
    };
    writeEverywhere([decision], [f], [f]);
    expect(readFileSync(f.file, "utf8").startsWith("---\ninclusion: always\n---\n")).toBe(true);
    writeEverywhere([], [f], [f]);
    expect(existsSync(f.file)).toBe(false);
    writeEverywhere([decision], [f], [f]);
    writeEverywhere([decision], [], [f]);
    expect(existsSync(f.file)).toBe(false);
  });
});
