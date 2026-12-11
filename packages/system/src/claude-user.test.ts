import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CommittedEntry } from "@anur/core";
import { agentHomes, writeUserAgentFiles, writeUserClaudeMd } from "./claude-user.ts";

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

describe("decisions kept for everywhere, in Claude Code's user CLAUDE.md (18.3)", () => {
  it("adds the block after the person's own text, takes it out when none are left, and writes nothing without Claude Code", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-claude-"));
    writeFileSync(path.join(dir, "CLAUDE.md"), "# Me\n\nPrefer short answers.\n");
    expect(writeUserClaudeMd([decision], dir)).toBe(true);
    const text = readFileSync(path.join(dir, "CLAUDE.md"), "utf8");
    expect(text.startsWith("# Me\n\nPrefer short answers.\n")).toBe(true);
    expect(text).toContain("## Decisions that apply everywhere");
    expect(text).toContain("- Answer in British English. (Sam)");
    expect(writeUserClaudeMd([], dir)).toBe(true);
    expect(readFileSync(path.join(dir, "CLAUDE.md"), "utf8")).toBe(
      "# Me\n\nPrefer short answers.\n",
    );
    expect(writeUserClaudeMd([decision], path.join(dir, "no-claude-here"))).toBe(false);
  });
});

describe("decisions kept for everywhere, for the other agents' own user files (2026-12-10)", () => {
  function homes() {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-agents-"));
    return agentHomes({ XDG_CONFIG_HOME: path.join(dir, ".config") }, dir);
  }

  it("writes nothing for an agent this Mac doesn't have", () => {
    const h = homes();
    expect(writeUserAgentFiles([decision], h)).toEqual([]);
    expect(existsSync(h.copilot) || existsSync(h.kiro) || existsSync(h.opencode)).toBe(false);
  });

  it("Copilot: in its copilot-instructions.md, the person's text kept, and out again", () => {
    const h = homes();
    mkdirSync(h.copilot, { recursive: true });
    const file = path.join(h.copilot, "copilot-instructions.md");
    writeFileSync(file, "Be brief.\n");
    expect(writeUserAgentFiles([decision], h)).toEqual([file]);
    expect(readFileSync(file, "utf8")).toContain("- Answer in British English. (Sam)");
    expect(readFileSync(file, "utf8").startsWith("Be brief.\n")).toBe(true);
    expect(writeUserAgentFiles([decision], h)).toEqual([]);
    writeUserAgentFiles([], h);
    expect(readFileSync(file, "utf8")).toBe("Be brief.\n");
  });

  it("OpenCode: only in an AGENTS.md the person has, since without one it reads ~/.claude/CLAUDE.md", () => {
    const h = homes();
    mkdirSync(h.opencode, { recursive: true });
    expect(writeUserAgentFiles([decision], h)).toEqual([]);
    expect(existsSync(path.join(h.opencode, "AGENTS.md"))).toBe(false);
    writeFileSync(path.join(h.opencode, "AGENTS.md"), "Mine.\n");
    writeUserAgentFiles([decision], h);
    expect(readFileSync(path.join(h.opencode, "AGENTS.md"), "utf8")).toContain("British English");
  });

  it("Kiro: a global steering file of Anur's own, always included, gone with the last decision", () => {
    const h = homes();
    mkdirSync(h.kiro, { recursive: true });
    const file = path.join(h.kiro, "steering", "anur-decisions.md");
    writeUserAgentFiles([decision], h);
    const text = readFileSync(file, "utf8");
    expect(text.startsWith("---\ninclusion: always\n---\n")).toBe(true);
    expect(text).toContain("- Answer in British English. (Sam)");
    writeUserAgentFiles([], h);
    expect(existsSync(file)).toBe(false);
  });
});
