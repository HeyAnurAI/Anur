import { describe, expect, it } from "vitest";
import { dueLabel, issueKey, IssueUrl, MapMarksFile, mergeMarks, overdue } from "./marks.ts";

const file = (dev: string, sections: MapMarksFile["sections"]): MapMarksFile =>
  MapMarksFile.parse({ v: 1, dev, sections });
const at = (n: number) => `2026-11-23T00:00:0${String(n)}.000Z`;

describe("map marks", () => {
  it("takes the newest status and the newest owner apart, across devices", () => {
    const merged = mergeMarks([
      file("dev1", {
        s1: { status: { at: at(1), value: "pending" }, owner: { at: at(3), value: "harshit" } },
      }),
      file("dev2", {
        s1: { status: { at: at(2), value: "done" }, owner: { at: at(1), value: "priyanka" } },
      }),
    ]);
    expect(merged).toEqual({ s1: { status: "done", owner: "harshit" } });
  });

  it("clears a mark set to nothing, newest first", () => {
    const merged = mergeMarks([
      file("dev1", { s1: { status: { at: at(1), value: "blocked" } } }),
      file("dev2", { s1: { status: { at: at(2), value: null } } }),
    ]);
    expect(merged).toEqual({});
  });

  it("keeps a priority, newest first, beside status and owner", () => {
    const merged = mergeMarks([
      file("dev1", {
        s1: {
          priority: { at: at(1), value: "high" },
          owner: { at: at(3), value: "duy" },
        },
      }),
      file("dev2", {
        s1: { priority: { at: at(2), value: "low" } },
      }),
    ]);
    expect(merged).toEqual({ s1: { owner: "duy", priority: "low" } });
  });

  it("reads 25% and 75% from progress in steps as in_progress", () => {
    const merged = mergeMarks([
      file("dev1", {
        s1: { status: { at: at(1), value: "quarter" } },
        s2: { status: { at: at(1), value: "three_quarters" } },
      }),
    ]);
    expect(merged).toEqual({ s1: { status: "in_progress" }, s2: { status: "in_progress" } });
  });

  it("reads a linked issue from an old marks file, where it was named for Linear", () => {
    const url = "https://linear.app/anur-linear/issue/PIC-128/build-pilot-list";
    const merged = mergeMarks([
      file("dev1", { s1: { linear: { at: at(1), value: url } } }),
      file("dev2", { s2: { linear: { at: at(1), value: url } } }),
      file("dev3", { s2: { linear: { at: at(2), value: null } } }),
    ]);
    expect(merged).toEqual({ s1: { issue: url } });
  });

  it("refuses an address that isn't a Linear issue", () => {
    const bad = (value: string) =>
      MapMarksFile.safeParse({
        v: 1,
        dev: "dev1",
        sections: { s1: { linear: { at: at(1), value } } },
      }).success;
    expect(bad("https://linear.app/anur-linear/issue/PIC-128")).toBe(true);
    expect(bad("https://evil.example/issue/PIC-128")).toBe(false);
    expect(bad("javascript:alert(1)")).toBe(false);
  });

  it("reads an issue's number from its address, in any tracker", () => {
    expect(issueKey("https://linear.app/anur-linear/issue/PIC-128/build")).toBe("PIC-128");
    expect(issueKey("https://acme.atlassian.net/browse/PROJ-12")).toBe("PROJ-12");
    // The number comes before a name that only looks like one.
    expect(issueKey("https://linear.app/anur-linear/issue/PIC-128/2026-12")).toBe("PIC-128");
    expect(issueKey("https://linear.app/x")).toBeNull();
    expect(issueKey("http://linear.app/anur-linear/issue/PIC-128")).toBeNull();
    expect(issueKey("javascript:alert(1)//PIC-128")).toBeNull();
    expect(issueKey("https://linear.app/a/issue/PIC-128?x=1")).toBeNull();
    expect(issueKey(undefined)).toBeNull();
  });

  it("takes an issue's address only when it names a number", () => {
    expect(IssueUrl.safeParse("https://acme.atlassian.net/browse/PROJ-12").success).toBe(true);
    expect(IssueUrl.safeParse("https://example.com/page").success).toBe(false);
  });
});

describe("a due date on a box (35.4)", () => {
  it("reads as the month and day, with the year when it isn't this one", () => {
    const today = new Date(2027, 3, 1);
    expect(dueLabel("2027-04-14", today)).toBe("Apr 14");
    expect(dueLabel("2028-01-02", today)).toBe("Jan 2, 2028");
  });

  it("is overdue from the day after it", () => {
    const today = new Date(2027, 3, 1);
    expect(overdue("2027-03-31", today)).toBe(true);
    expect(overdue("2027-04-01", today)).toBe(false);
  });
});
