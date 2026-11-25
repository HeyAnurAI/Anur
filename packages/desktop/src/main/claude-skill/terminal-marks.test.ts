import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { terminalHandler, type AgentMark, type TerminalDeps } from "./terminal.ts";

/** A folder with one doc, and what the handler asked Anur to mark or make. */
function setup() {
  const folder = mkdtempSync(path.join(tmpdir(), "anur-term-marks-"));
  writeFileSync(path.join(folder, "plan.md"), "# Plan\n\n## Risks\n\n## Pricing\n");
  const marked: { rel: string; marks: AgentMark[] }[] = [];
  const made: string[] = [];
  const deps = {
    front: () => ({ folder, docs: ["plan.md"], webContentsId: 1 }),
    mark: (_f: string, rel: string, _t: string, marks: AgentMark[]) => {
      marked.push({ rel, marks });
      return Promise.resolve(
        marks.map((m) => (m.section === "Nowhere" ? null : ["Plan", m.section])),
      );
    },
    create: (_id: number, name: string) => {
      made.push(name);
      return Promise.resolve({ path: name });
    },
    open: () => undefined,
  } as unknown as TerminalDeps;
  return { call: terminalHandler(deps), marked, made };
}

describe("anur_set_mark", () => {
  it("marks every section given, in one call", async () => {
    const { call, marked } = setup();
    const r = await call("anur_set_mark", {
      doc: "plan",
      marks: [
        { section: "Risks", status: "quarter", owner: "Sam", priority: "high" },
        { section: "Pricing", status: "none", owner: "", priority: "none" },
      ],
    });
    expect(r).toEqual({ text: 'Marked "Plan > Risks", "Plan > Pricing" in plan.md.' });
    expect(marked).toEqual([
      {
        rel: "plan.md",
        marks: [
          { section: "Risks", status: "quarter", owner: "Sam", priority: "high" },
          // none and an empty name clear.
          { section: "Pricing", status: null, owner: null, priority: null },
        ],
      },
    ]);
  });

  it("still takes one section's marks, as before the list", async () => {
    const { call, marked } = setup();
    const r = await call("anur_set_mark", { doc: "plan", section: "Risks", status: "done" });
    expect(r).toEqual({ text: 'Marked "Plan > Risks" in plan.md.' });
    expect(marked[0]?.marks).toEqual([{ section: "Risks", status: "done" }]);
  });

  it("says which sections it couldn't find, and marks the rest", async () => {
    const { call } = setup();
    const some = await call("anur_set_mark", {
      doc: "plan",
      marks: [
        { section: "Risks", priority: "low" },
        { section: "Nowhere", priority: "low" },
      ],
    });
    expect(some).toEqual({
      text: 'Marked "Plan > Risks" in plan.md. There\'s no section "Nowhere" in plan.md, or it\'s the title.',
    });
    const none = await call("anur_set_mark", {
      doc: "plan",
      marks: [{ section: "Nowhere", priority: "low" }],
    });
    expect(none).toEqual({
      error: "There's no section \"Nowhere\" in plan.md, or it's the title.",
    });
  });

  it("writes nothing when a row can't be read", async () => {
    const { call, marked } = setup();
    for (const marks of [
      [{ section: "Risks", priority: "urgent" }],
      [{ section: "Risks", status: "started" }],
      [{ section: "Risks" }],
      [{ status: "done" }],
      [],
    ]) {
      const r = await call("anur_set_mark", { doc: "plan", marks });
      expect("error" in r).toBe(true);
    }
    expect(marked).toEqual([]);
  });
});

describe("anur_create_doc with marks", () => {
  it("makes the map, then puts the marks on its boxes", async () => {
    const { call, marked, made } = setup();
    const r = await call("anur_create_doc", {
      name: "Launch",
      markdown: "# Launch\n\n## Pricing\n",
      marks: [{ section: "Pricing", owner: "Sam", priority: "one-thing" }],
    });
    expect(made).toEqual(["Launch.md"]);
    expect(marked).toEqual([
      { rel: "Launch.md", marks: [{ section: "Pricing", owner: "Sam", priority: "one-thing" }] },
    ]);
    expect("text" in r && r.text).toBe(
      'Made Launch.md in Anur\'s open folder, and opened it. Marked "Plan > Pricing" in Launch.md.',
    );
  });

  it("makes no doc when its marks can't be read", async () => {
    const { call, made } = setup();
    const r = await call("anur_create_doc", {
      name: "Launch",
      markdown: "# Launch\n\n## Pricing\n",
      marks: [{ section: "Pricing", priority: "urgent" }],
    });
    expect(r).toEqual({ error: "Priority is one of none, one-thing, high, medium, low." });
    expect(made).toEqual([]);
  });

  it("makes a doc without marks as before", async () => {
    const { call, marked } = setup();
    const r = await call("anur_create_doc", { name: "Launch", markdown: "# Launch\n" });
    expect(r).toEqual({ text: "Made Launch.md in Anur's open folder, and opened it." });
    expect(marked).toEqual([]);
  });
});
