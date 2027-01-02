import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AgentCommand } from "@anur/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { removeSkill, skillsOf } from "./skills.ts";

let root = "";
let mine = "";
const skill = (at: string) => {
  mkdirSync(at, { recursive: true });
  writeFileSync(path.join(at, "SKILL.md"), "---\nname: x\n---\n");
};
const c = (name: string, more: Partial<AgentCommand> = {}): AgentCommand => ({
  name,
  invoke: `/${name}`,
  description: null,
  hint: null,
  kind: null,
  from: null,
  ...more,
});
const trash = (at: string) => rename(at, path.join(root, "trash"));

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "anur-skills-"));
  mine = path.join(root, "skills");
  skill(path.join(mine, "tidy"));
  skill(path.join(mine, "anur"));
  skill(path.join(root, "elsewhere", "linked"));
  symlinkSync(path.join(root, "elsewhere", "linked"), path.join(mine, "linked"), "junction");
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("an agent's skills", () => {
  it("say where each is from, and only the person's own can go", async () => {
    const listed = await skillsOf(
      [
        c("compact"),
        c("tidy", { from: "user" }),
        c("linked", { from: "user" }),
        c("anur", { from: "user" }),
        c("review", { from: "project" }),
        c("docs:write", { from: "claude.ai sync" }),
        c("pdf", { invoke: "$pdf", kind: "skill" }),
        c("worker", { kind: "agent", from: "user" }),
      ],
      [mine],
    );
    expect(listed.map((s) => [s.name, s.from, s.remove])).toEqual([
      ["anur", "Yours", null],
      ["docs:write", "claude.ai", null],
      ["linked", "Yours", "link"],
      ["pdf", null, null],
      ["review", "Project", null],
      ["tidy", "Yours", "trash"],
    ]);
  });

  it("never offers to remove the person's own in place of a project's of the same name", async () => {
    const [tidy] = await skillsOf([c("tidy", { from: "project" })], [mine]);
    expect(tidy).toMatchObject({ from: "Project", remove: null });
  });

  it("go to the Trash by their folder, and a link alone", async () => {
    expect(await removeSkill("tidy", [mine], trash)).toBeNull();
    expect(existsSync(path.join(mine, "tidy"))).toBe(false);
    expect(existsSync(path.join(root, "trash", "SKILL.md"))).toBe(true);
    expect(await removeSkill("linked", [mine], trash)).toBeNull();
    expect(existsSync(path.join(mine, "linked"))).toBe(false);
    expect(existsSync(path.join(root, "elsewhere", "linked", "SKILL.md"))).toBe(true);
  });

  it("refuses a path, Anur's own, and one that isn't there", async () => {
    for (const name of ["../elsewhere/linked", "..", ".", "", "anur", "nope", "a/b", "a\\b"])
      expect(await removeSkill(name, [mine], trash), name).not.toBeNull();
    expect(existsSync(path.join(root, "elsewhere", "linked", "SKILL.md"))).toBe(true);
    expect(existsSync(path.join(mine, "anur", "SKILL.md"))).toBe(true);
  });
});
