import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  docxText,
  notesSize,
  looksLikeNotes,
  NOTES_MAX,
  readNotes,
  takesNotes,
  withNotes,
} from "./notes-file.ts";

/** A Word file as Word writes one: paragraphs of runs in word/document.xml. */
function docx(paragraphs: string[][]): Uint8Array {
  const body = paragraphs
    .map(
      (runs) =>
        `<w:p>${runs.map((r) => `<w:r><w:t xml:space="preserve">${r}</w:t></w:r>`).join("")}</w:p>`,
    )
    .join("");
  return zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "word/document.xml": strToU8(`<w:document><w:body>${body}</w:body></w:document>`),
  });
}

describe("notes dropped on the first question (35.2)", () => {
  it("takes text, Markdown, a board's CSV, Word and PDF, and nothing else", () => {
    for (const name of ["a.txt", "a.md", "Board.CSV", "Kickoff.docx", "brief.pdf"])
      expect(takesNotes(name)).toBe(true);
    for (const name of ["a.png", "a.doc", "a.key", "noext"]) expect(takesNotes(name)).toBe(false);
  });

  it("reads a Word file's paragraphs, its runs joined and its entities undone", () => {
    expect(
      docxText(docx([["Launch kickoff, ", "Mar 12"], [], ["Sam &amp; Riya: email out Apr 14"]])),
    ).toBe("Launch kickoff, Mar 12\n\nSam & Riya: email out Apr 14");
  });

  it("reads a dropped file in the page, as the Mac app and the web map both do", async () => {
    const txt = await readNotes(
      new File(["Goal: 300 trials\r\nWho: finance leads\r\n"], "notes.txt"),
    );
    expect(txt).toEqual({
      name: "notes.txt",
      text: "Goal: 300 trials\nWho: finance leads",
      cut: false,
    });
    const word = await readNotes(
      new File([new Uint8Array(docx([["Riya runs the webinar"]]))], "Kickoff.docx"),
    );
    expect(word?.text).toBe("Riya runs the webinar");
    expect(await readNotes(new File(["x"], "photo.png"))).toBeNull();
    const long = await readNotes(new File(["a".repeat(NOTES_MAX + 10)], "long.md"));
    expect(long?.cut).toBe(true);
    expect(long?.text).toHaveLength(NOTES_MAX);
  });

  it("sends the files' text with the question and asks for a map with tasks", () => {
    const sent = withNotes("Turn this into a plan", [
      { name: "Kickoff.docx", text: "Sam writes the launch email, out Apr 14.", cut: false },
    ]);
    expect(sent).toContain('Turn this into a plan\n\n<file name="Kickoff.docx">\nSam writes');
    expect(sent).toContain('Each action item is a task under a "Next steps" section');
    // A short question alone is a question, not notes.
    expect(withNotes("What should we launch first?", [])).toBe("What should we launch first?");
    // A long paste is notes, with or without a file.
    const pasted = ["Kickoff", "Goal: 300", "Who: leads", "Riya: webinar", "Sam: email"].join("\n");
    expect(looksLikeNotes(pasted)).toBe(true);
    expect(withNotes(pasted, [])).toContain("These are notes.");
  });

  it("keeps all files together within the most a question carries", () => {
    const half = "b".repeat(NOTES_MAX * 0.75);
    const sent = withNotes("", [
      { name: "one.md", text: half, cut: false },
      { name: "two.md", text: half, cut: false },
    ]);
    expect(sent.length).toBeLessThan(NOTES_MAX + 1000);
    expect(sent.match(/\[cut here/g)).toHaveLength(1);
  });

  it("says how much of a read file came in, beside its name", () => {
    expect(notesSize({ name: "a.md", text: "Close the month in three days", cut: false })).toBe(
      "6 words",
    );
    expect(notesSize({ name: "a.md", text: "one", cut: true })).toBe("1 word, the start");
    expect(notesSize({ name: "a.md", text: "w ".repeat(1240), cut: false })).toBe("1,240 words");
  });
});
