import { expect, it } from "vitest";
import { SKILL_FILES } from "./skill-files.ts";

it("tells the terminal's agent about the map's commands, not cards or buttons (31.11)", () => {
  const skill = SKILL_FILES["SKILL.md"] ?? "";
  for (const command of ["/deeper", "/plan", "/check", "/execute"])
    expect(skill).toContain(`\`${command}\``);
  expect(skill).not.toMatch(/\bcards?\b|Fact-check button|Execute button/);
});

it("tells the terminal's agent it can start those runs itself (2026-12-12)", () => {
  const skill = SKILL_FILES["SKILL.md"] ?? "";
  expect(skill).toContain("`anur_run_action`");
  expect(skill).toContain("`box.execute`");
  expect(skill).not.toContain("tell them to type it on that box");
});
