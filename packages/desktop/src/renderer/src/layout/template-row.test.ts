import { describe, expect, it } from "vitest";
import { teamTemplate, withTemplate } from "./first-question.ts";
import { ALL_TEMPLATES } from "./template-catalog.ts";
import { countUse, findTemplates, fitting, readUses, rowOf } from "./template-row.ts";

const ids = (ts: readonly { id: string }[]) => ts.map((t) => t.id);
const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
  };
};

describe("the templates row under the first question (36.6)", () => {
  it("is the first six built-ins when nothing has been picked here", () => {
    expect(ids(rowOf(ALL_TEMPLATES, [], {}, null))).toEqual([
      "launch",
      "spec",
      "campaign",
      "decision",
      "teardown",
      "retro",
    ]);
  });

  it("puts a team's own first, then the most picked", () => {
    const team = teamTemplate("templates/Board Update.md", "# Board Update\n\n## Numbers\n");
    const row = rowOf(ALL_TEMPLATES, team ? [team] : [], { swot: 3, personas: 1 }, null);
    expect(ids(row)).toEqual([
      "team:templates/Board Update.md",
      "swot",
      "personas",
      "launch",
      "spec",
      "campaign",
    ]);
  });

  it("shows a template picked from All templates in the last place", () => {
    const row = rowOf(ALL_TEMPLATES, [], {}, "journey");
    expect(row).toHaveLength(6);
    expect(row.at(-1)?.id).toBe("journey");
  });

  it("counts picks on this computer", () => {
    const store = memory();
    countUse(store, "okrs");
    countUse(store, "okrs");
    expect(readUses(store)).toEqual({ okrs: 2 });
  });
});

describe("All templates", () => {
  it("are Anur's own, each with a job, a use and boxes", () => {
    expect(ALL_TEMPLATES.length).toBeGreaterThanOrEqual(28);
    expect(new Set(ids(ALL_TEMPLATES)).size).toBe(ALL_TEMPLATES.length);
    for (const t of ALL_TEMPLATES) {
      expect(t.group).toBeTruthy();
      expect(t.use).toBeTruthy();
      expect(t.boxes.length).toBeGreaterThan(1);
      expect(t.begins.endsWith(" ")).toBe(true);
    }
  });

  it("are found by name, use or a box they start with", () => {
    expect(ids(findTemplates(ALL_TEMPLATES, "journey"))).toEqual(["journey"]);
    expect(ids(findTemplates(ALL_TEMPLATES, "renewal"))).toEqual(["journey"]);
    expect(ids(findTemplates(ALL_TEMPLATES, "threats"))).toEqual(["swot"]);
    expect(findTemplates(ALL_TEMPLATES, "")).toHaveLength(ALL_TEMPLATES.length);
  });
});

describe("the row as you type (36.7)", () => {
  it("leads with the templates what's typed fits", () => {
    expect(
      ids(fitting(ALL_TEMPLATES, "We ship the new pricing page next month")).slice(0, 2),
    ).toEqual(expect.arrayContaining(["launch", "positioning"]));
    expect(fitting(ALL_TEMPLATES, "Tear down Notion as a competitor")[0]?.id).toBe("teardown");
    expect(fitting(ALL_TEMPLATES, "Who are our customers?")[0]?.id).toBe("personas");
  });

  it("is the usual row when nothing typed fits", () => {
    expect(fitting(ALL_TEMPLATES, "the and our")).toEqual([]);
    expect(ids(rowOf(ALL_TEMPLATES, [], {}, null, "zzz qqq"))).toEqual(
      ids(rowOf(ALL_TEMPLATES, [], {}, null)),
    );
  });

  it("keeps six, with no template twice", () => {
    const row = rowOf(ALL_TEMPLATES, [], {}, null, "launch campaign for our customers");
    expect(row).toHaveLength(6);
    expect(new Set(ids(row)).size).toBe(6);
    expect(row[0]?.id).toBe("launch");
  });
});

describe("a template's first move (36.7)", () => {
  it("is told to the agent with the question", () => {
    const teardown = ALL_TEMPLATES.find((t) => t.id === "teardown") ?? null;
    expect(teardown?.first?.shown).toBe("Researches them on the web");
    expect(withTemplate("Tear down Notion", teardown)).toContain(
      "First: research the company on the web",
    );
    const spec = ALL_TEMPLATES.find((t) => t.id === "spec") ?? null;
    expect(withTemplate("Write a spec", spec)).not.toContain("First:");
  });
});
