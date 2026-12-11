import { describe, expect, it } from "vitest";
import type { HeldEntry } from "./committed-decisions.ts";
import { spaceDecisions } from "./space-decisions.ts";

let seq = 0;
function decision(
  id: string,
  scope: string,
  extra: Partial<Extract<HeldEntry, { kind: "decision" }>> & {
    home?: string;
    local?: boolean;
  } = {},
): HeldEntry & { home: string } {
  const { home = "", ...rest } = extra;
  return {
    id,
    at: `2026-12-0${String(++seq % 9 || 1)}T10:00:00.000Z`,
    dev: "mac-a",
    seq,
    kind: "decision",
    scope,
    ref: null,
    decision: `Decision ${id}`,
    quote: null,
    instead: null,
    until: null,
    who: "Sam",
    person: "sam",
    home,
    ...rest,
  };
}

describe("spaceDecisions", () => {
  it("sorts each into the space's, a file's or the person's own", () => {
    const out = spaceDecisions([
      decision("dec-space-1", "repo"),
      decision("dec-file-01", "section:notes/Plan.md#Plan › Retries", { home: "" }),
      decision("dec-whole-1", "section:Plan.md#"),
      decision("dec-mine-01", "repo", { local: true }),
      decision("dec-every-1", "repo", { home: "~" }),
      decision("dec-rule-01", "repo", { concerns: "work" }),
    ]);
    const kind = Object.fromEntries(out.map((d) => [d.id, d.kind]));
    expect(kind).toEqual({
      "dec-space-1": "space",
      "dec-file-01": "file",
      "dec-whole-1": "file",
      "dec-mine-01": "me",
      "dec-every-1": "me",
      "dec-rule-01": "me",
    });
    const file = out.find((d) => d.id === "dec-file-01");
    expect(file).toMatchObject({ doc: "notes/Plan.md", section: ["Plan", "Retries"] });
    expect(out.find((d) => d.id === "dec-whole-1")).toMatchObject({ doc: "Plan.md", section: [] });
    expect(out.find((d) => d.id === "dec-every-1")?.everywhere).toBe(true);
  });

  it("names a repo's file from the space, and leaves kept findings out", () => {
    const finding: HeldEntry & { home: string } = {
      id: "fnd-000001",
      at: "2026-12-01T10:00:00.000Z",
      dev: "mac-a",
      seq: 1,
      kind: "finding",
      scope: "repo",
      ref: null,
      claim: "Retries cost 1.5 cents.",
      source: null,
      person: "sam",
      home: "",
    };
    const out = spaceDecisions([
      decision("dec-repo-01", "section:src/api.md#", { home: "tally-api" }),
      finding,
    ]);
    expect(out.map((d) => [d.id, d.doc])).toEqual([["dec-repo-01", "tally-api/src/api.md"]]);
  });

  it("flags one whose date passed, and both sides of a disagreement", () => {
    const out = spaceDecisions(
      [
        decision("dec-old-001", "repo", { until: "2026-12-05", at: "2026-11-01T10:00:00.000Z" }),
        decision("dec-three-1", "repo", { decision: "Three retries" }),
        decision("dec-night-1", "repo", { against: "dec-three-1", who: "Priya" }),
      ],
      new Date("2026-12-11T10:00:00.000Z"),
    );
    const by = Object.fromEntries(out.map((d) => [d.id, d]));
    expect(by["dec-old-001"]?.lapsed).toBe(true);
    expect(by["dec-three-1"]?.disputes).toEqual({
      id: "dec-night-1",
      decision: "Decision dec-night-1",
      who: "Priya",
    });
    expect(by["dec-night-1"]?.disputes?.id).toBe("dec-three-1");
  });
});
