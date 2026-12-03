import { describe, expect, it } from "vitest";
import { marksEdit, splitMarks } from "./heading-marks.ts";
import { buildSectionTree } from "./tree.ts";

const tree = (text: string) => buildSectionTree(text, { fileName: "Doc.md" });
const sec = (text: string, i: number) => {
  const s = tree(text).sections[i];
  if (!s) throw new Error(`no section ${String(i)}`);
  return s;
};
const apply = (text: string, e: { from: number; to: number; insert: string } | null) =>
  e ? text.slice(0, e.from) + e.insert + text.slice(e.to) : text;

describe("marks at the end of a heading", () => {
  it("reads status, owner and priority off the end, in any order", () => {
    expect(splitMarks("Add WaitList ✅ @itduyduc 🔺")).toEqual({
      words: "Add WaitList",
      end: 12,
      marks: { status: "done", owner: "itduyduc", priority: "one-thing" },
    });
    expect(splitMarks("Ship it 🔼 @Priyanka_Sharma 🚧").marks).toEqual({
      status: "in_progress",
      owner: "Priyanka Sharma",
      priority: "medium",
    });
    // A sign right after the words, as typed by hand in Obsidian.
    expect(splitMarks("Website Tracking✅").words).toBe("Website Tracking");
  });

  it("leaves words that only look like marks in the middle, or a heading of only signs", () => {
    expect(splitMarks("Email @duy about it").marks).toEqual({});
    expect(splitMarks("✅")).toEqual({ words: "✅", end: 1, marks: {} });
    // A second status stays in the words.
    expect(splitMarks("Fix ❌ ✅")).toMatchObject({ words: "Fix ❌", marks: { status: "done" } });
  });

  it("keeps the name without its marks, and the marks on the section", () => {
    const t = tree("# Doc\n\n## Add WaitList ✅ @itduyduc\n\n###### Deep\n\n- Item 🚧 ⏫\n");
    expect(t.sections[1]?.path.at(-1)).toBe("Add WaitList");
    expect(t.sections[1]?.marks).toEqual({ status: "done", owner: "itduyduc" });
    expect(t.sections[3]?.path.at(-1)).toBe("Item");
    expect(t.sections[3]?.marks).toEqual({ status: "in_progress", priority: "high" });
  });

  it("writes a mark in, changes one, and clears the last", () => {
    let text = "# Doc\n\n## Website ##\n\n###### Deep\n\n- [ ] Task\n";
    text = apply(text, marksEdit(text, sec(text, 1), { status: "done" }));
    expect(text).toContain("## Website ✅ ##\n");
    text = apply(text, marksEdit(text, sec(text, 1), { owner: "itduyduc", priority: "low" }));
    expect(text).toContain("## Website ✅ @itduyduc 🔽 ##\n");
    text = apply(
      text,
      marksEdit(text, sec(text, 1), { status: null, owner: null, priority: null }),
    );
    expect(text).toContain("## Website ##\n");
    text = apply(text, marksEdit(text, sec(text, 3), { status: "pending" }));
    expect(text).toContain("- [ ] Task ◌\n");
    expect(marksEdit(text, sec(text, 3), { status: "pending" })).toBeNull();
  });

  it("a setext heading takes them on its first line", () => {
    let text = "Title\n=====\n\nNext\n----\n";
    text = apply(text, marksEdit(text, sec(text, 1), { status: "blocked" }));
    expect(text).toBe("Title\n=====\n\nNext ⛔\n----\n");
  });
});
