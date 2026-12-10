import { describe, expect, it } from "vitest";
import { markedReport, marksFrom } from "./agent-marks.ts";

describe("an agent's issue mark", () => {
  it("takes new, none, or an issue's address, and refuses anything else", () => {
    const url = "https://linear.app/w/issue/PIC-9/risks";
    expect(marksFrom({ marks: [{ section: "Risks", issue: "new" }] })).toEqual([
      { section: "Risks", issue: "new" },
    ]);
    expect(marksFrom({ marks: [{ section: "Risks", issue: url }] })).toEqual([
      { section: "Risks", issue: url },
    ]);
    expect(marksFrom({ marks: [{ section: "Risks", issue: "none" }] })).toEqual([
      { section: "Risks", issue: null },
    ]);
    expect(marksFrom({ marks: [{ section: "Risks", issue: "PIC-9" }] })).toHaveProperty("error");
  });

  it("says why a mark wasn't set, apart from sections that aren't there", () => {
    const r = markedReport(
      "plan.md",
      [
        { section: "Risks", issue: "new" },
        { section: "Nowhere", status: "done" },
      ],
      [null, null],
      ["an issue goes only on a task: give it a status first.", null],
    );
    expect(r.missing).toContain('There\'s no section "Nowhere"');
    expect(r.missing).toContain('"Risks": an issue goes only on a task');
  });

  it("names a new issue beside its section, for the agent to say", () => {
    const r = markedReport(
      "plan.md",
      [{ section: "Risks", issue: "new" }],
      [["Plan", "Risks"]],
      ["its new issue is PIC-9"],
    );
    expect(r.done).toBe('Marked "Plan > Risks" (its new issue is PIC-9) in plan.md.');
  });
});
