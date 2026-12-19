import { describe, expect, it } from "vitest";
import { marksEdit, marksText, ownerWritable, splitMarks } from "./heading-marks.ts";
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

  it("writes in progress as ◐ and still reads 🚧 (38.29)", () => {
    expect(splitMarks("Ship it ◐").marks).toEqual({ status: "in_progress" });
    expect(splitMarks("Ship it 🚧").marks).toEqual({ status: "in_progress" });
    // Any status written to it, even the same one, is written as ◐.
    const text = "# Doc\n\n## Ship it 🚧\n";
    expect(apply(text, marksEdit(text, sec(text, 1), { status: "in_progress" }))).toBe(
      "# Doc\n\n## Ship it ◐\n",
    );
    expect(marksText({ status: "three_quarters" })).toBe("◐");
  });

  it("reads and writes Together ⇉ before the status (38.18); a retired Ask me ✋ is read and dropped", () => {
    expect(splitMarks("Assets ⇉").marks).toEqual({ together: "on" });
    // Ask me was removed (2026-12-19): an old heading's ✋ isn't part of its words, and sets nothing.
    expect(splitMarks("Post on LinkedIn ✋ ◌ @priyanka").marks).toEqual({
      status: "pending",
      owner: "priyanka",
    });
    expect(splitMarks("Post on LinkedIn ✋ ◌").words).toBe("Post on LinkedIn");
    // Last, with no mark after it, it is the person's own word.
    expect(splitMarks("Stop ✋").words).toBe("Stop ✋");
    expect(splitMarks("Stop ✋ ✅")).toMatchObject({ words: "Stop", marks: { status: "done" } });
    // In the middle of the words it stays a word.
    expect(splitMarks("A ⇉ B").marks).toEqual({});
    let text = "# Doc\n\n## Assets\n\n### Post ✋ ◌\n";
    text = apply(text, marksEdit(text, sec(text, 1), { together: "on" }));
    expect(text).toBe("# Doc\n\n## Assets ⇉\n\n### Post ✋ ◌\n");
    // The next mark written there drops it.
    text = apply(text, marksEdit(text, sec(text, 2), { status: "done" }));
    expect(text).toContain("### Post ✅\n");
    text = apply(text, marksEdit(text, sec(text, 1), { together: null }));
    expect(text).toBe("# Doc\n\n## Assets\n\n### Post ✅\n");
  });

  it("a setext heading takes them on its first line", () => {
    let text = "Title\n=====\n\nNext\n----\n";
    text = apply(text, marksEdit(text, sec(text, 1), { status: "blocked" }));
    expect(text).toBe("Title\n=====\n\nNext ⛔\n----\n");
  });

  it("reads and writes a due date as the Obsidian Tasks plugin does (35.4)", () => {
    expect(splitMarks("Launch email ◌ @sam 📅 2027-04-14")).toEqual({
      words: "Launch email",
      end: 12,
      marks: { status: "pending", owner: "sam", due: "2027-04-14" },
    });
    expect(splitMarks("Ship by 📅 soon").marks).toEqual({});
    let text = "# Plan\n\n## Launch email @sam\n";
    text = apply(text, marksEdit(text, sec(text, 1), { due: "2027-04-14" }));
    expect(text).toBe("# Plan\n\n## Launch email @sam 📅 2027-04-14\n");
    text = apply(text, marksEdit(text, sec(text, 1), { priority: "high", due: "2027-04-21" }));
    expect(text).toBe("# Plan\n\n## Launch email @sam ⏫ 📅 2027-04-21\n");
    text = apply(text, marksEdit(text, sec(text, 1), { due: null }));
    expect(text).toBe("# Plan\n\n## Launch email @sam ⏫\n");
  });

  it("reads and writes a color of the person's own as a comment, and two more squares", () => {
    expect(splitMarks("Channels 🟫").marks).toEqual({ color: "brown" });
    expect(splitMarks("Channels ⬛").marks).toEqual({ color: "gray" });
    expect(splitMarks("Channels <!-- #FF8800 -->")).toEqual({
      words: "Channels",
      end: 8,
      marks: { color: "#ff8800" },
    });
    // Not a color: the words keep it.
    expect(splitMarks("Channels <!-- todo -->").marks).toEqual({});
    let text = "# Plan\n\n## Launch email ◌ 🟪 📅 2027-04-14\n";
    text = apply(text, marksEdit(text, sec(text, 1), { color: "#12ab9f" }));
    expect(text).toBe("# Plan\n\n## Launch email ◌ <!-- #12ab9f --> 📅 2027-04-14\n");
    // The heading is still named by its words alone.
    expect(sec(text, 1).path.at(-1)).toBe("Launch email");
    text = apply(text, marksEdit(text, sec(text, 1), { color: "brown" }));
    expect(text).toBe("# Plan\n\n## Launch email ◌ 🟫 📅 2027-04-14\n");
  });

  it("reads and writes a color as a colored square, before the due date (36.3)", () => {
    expect(splitMarks("Channels 🟦").marks).toEqual({ color: "blue" });
    expect(splitMarks("Launch email ◌ 🟩 📅 2027-04-14").marks).toEqual({
      status: "pending",
      color: "green",
      due: "2027-04-14",
    });
    // A square that is the whole heading is its words.
    expect(splitMarks("🟥")).toEqual({ words: "🟥", end: 2, marks: {} });
    let text = "# Plan\n\n## Launch email ◌ 📅 2027-04-14\n";
    text = apply(text, marksEdit(text, sec(text, 1), { color: "purple" }));
    expect(text).toBe("# Plan\n\n## Launch email ◌ 🟪 📅 2027-04-14\n");
    text = apply(text, marksEdit(text, sec(text, 1), { color: "yellow" }));
    expect(text).toBe("# Plan\n\n## Launch email ◌ 🟨 📅 2027-04-14\n");
    text = apply(text, marksEdit(text, sec(text, 1), { color: null }));
    expect(text).toBe("# Plan\n\n## Launch email ◌ 📅 2027-04-14\n");
  });

  it("reads and writes a linked issue as a link named by its number (Duy, 2026-12-08)", () => {
    const url = "https://linear.app/anur-linear/issue/PIC-128/logos";
    expect(splitMarks(`Logos ✅ [PIC-128](${url})`)).toMatchObject({
      words: "Logos",
      marks: { status: "done", issue: url },
    });
    // Another tracker's issue reads the same way.
    const jira = "https://acme.atlassian.net/browse/PROJ-12";
    expect(splitMarks(`Logos [PROJ-12](${jira})`).marks).toEqual({ issue: jira });
    // Any other link at the end is the heading's words: its address must hold the number it shows.
    expect(splitMarks("Logos [site](https://example.com)").marks).toEqual({});
    expect(splitMarks("Logos [PIC-128](https://example.com/notes)").marks).toEqual({});
    expect(splitMarks(`Logos [PIC-9](${url})`).marks).toEqual({});
    let text = "# Plan\n\n## Logos ✅ @duy\n";
    text = apply(text, marksEdit(text, sec(text, 1), { issue: url }));
    expect(text).toBe(`# Plan\n\n## Logos ✅ @duy [PIC-128](${url})\n`);
    expect(tree(text).sections[1]?.path.at(-1)).toBe("Logos");
    text = apply(text, marksEdit(text, sec(text, 1), { issue: null }));
    expect(text).toBe("# Plan\n\n## Logos ✅ @duy\n");
  });
});

describe("an owner that can't be read back", () => {
  it("is left out of the heading, so its text never joins the heading's name", () => {
    expect(ownerWritable("Duy Tran")).toBe(true);
    expect(ownerWritable("sam@example.com")).toBe(false);
    expect(marksText({ status: "pending", owner: "sam@example.com" })).toBe("◌");
    expect(marksText({ owner: "Duy Tran" })).toBe("@Duy_Tran");
  });
});
