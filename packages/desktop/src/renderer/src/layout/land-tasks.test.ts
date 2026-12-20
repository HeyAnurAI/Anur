import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { buildSectionTree } from "@anur/core";
import { LAND_TRIES, landedUnchanged, setsToLand } from "./land-tasks.ts";

const set = (more: Record<string, unknown> = {}) => ({
  kind: "options" as const,
  turn: "u1",
  options: [
    { id: "a", title: "Draft the email", text: "", task: true },
    { id: "b", title: "Pick two communities", text: "", task: true },
  ],
  used: null,
  explored: [],
  within: null,
  heading: null,
  several: true,
  added: [] as string[],
  skipped: [] as string[],
  lands: true,
  ...more,
});
const chat = (items: unknown[], path: string[] | null = ["Plan", "Outreach"]) =>
  ({
    id: "t1",
    section: "s",
    path,
    title: "Plan",
    closed: false,
    busy: false,
    items,
  }) as unknown as ThreadView;

describe("which tasks the page lands (2026-12-11)", () => {
  it("lands every task of a set marked to land that isn't in the doc yet", () => {
    const got = setsToLand([chat([set({ added: ["a"] })])], new Map());
    expect(got.map((x) => x.options.map((o) => o.id))).toEqual([["b"]]);
  });

  it("never lands a set still being written, an idea set, or one with every task decided", () => {
    const tries = new Map<string, number>();
    expect(setsToLand([chat([set({ drafting: true })])], tries)).toEqual([]);
    expect(setsToLand([chat([set({ lands: undefined })])], tries)).toEqual([]);
    expect(setsToLand([chat([set({ added: ["a"], skipped: ["b"] })])], tries)).toEqual([]);
    expect(setsToLand([chat([set()], null)], tries)).toEqual([]);
  });

  it("lands a set proposed for another box, whose box is drawn though its chat's isn't (2026-12-12)", () => {
    const got = setsToLand([chat([set({ box: ["Plan", "Budget"] })], null)], new Map());
    expect(got).toHaveLength(1);
  });

  it("never lands again a task this page put in while the chat's view lags (web, 2026-12-19)", () => {
    const tries = new Map<string, number>();
    // Both landed here; Connect's view has counted only the first so far.
    expect(setsToLand([chat([set({ added: ["a"] })])], tries, new Set(["a", "b"]))).toEqual([]);
  });

  it("tries a set again while it isn't in, and stops after three tries", () => {
    const tries = new Map<string, number>();
    const views = [chat([set()])];
    for (let i = 0; i < LAND_TRIES; i++) expect(setsToLand(views, tries)).toHaveLength(1);
    expect(setsToLand(views, tries)).toEqual([]);
  });
});

describe("the tasks a reply added that Undo takes back (2026-12-12)", () => {
  const doc = (more = "") =>
    `# Plan\n\n## Outreach\n\nTwo lists.\n\n### Draft the email ◌\n\nWrite it to the beta list.\n${more}\n### Pick two communities ◌\n\nFind them.\n\n## Risks\n\nNone.\n`;
  const opts = [
    { id: "a", title: "Draft the email", text: "Write it to the beta list." },
    { id: "b", title: "Pick two communities", text: "Find them." },
  ];
  const run = (text: string) =>
    landedUnchanged(
      buildSectionTree(text, { fileName: "Plan.md" }).sections,
      text,
      ["Plan", "Outreach"],
      opts,
    );

  it("are the tasks still as they landed, each with its whole range", () => {
    const text = doc();
    const got = run(text);
    expect(got.map((x) => x.option)).toEqual(["a", "b"]);
    const left = text.slice(0, got[0]?.from) + text.slice(got[1]?.to);
    expect(left).toBe("# Plan\n\n## Outreach\n\nTwo lists.\n\n## Risks\n\nNone.\n");
  });

  it("leave a task the person changed, marked or added under", () => {
    expect(
      run(doc().replace("Write it to the beta list.", "Write it to 400 people.")).map(
        (x) => x.option,
      ),
    ).toEqual(["b"]);
    expect(
      run(doc().replace("### Draft the email ◌", "### Draft the email 🚧")).map((x) => x.option),
    ).toEqual(["b"]);
    expect(run(doc("\n#### Subject line\n\nShort.\n")).map((x) => x.option)).toEqual(["b"]);
  });
});
