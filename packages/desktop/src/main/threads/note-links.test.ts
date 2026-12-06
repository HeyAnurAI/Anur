import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { noteName, withNoteLinks } from "./note-links.ts";

const DOC = "# Launch\n\n## Launch email\n\nWrite the email.\n\n## Risks\n\n- Support rota.\n";
const tree = buildSectionTree(DOC, { fileName: "Launch.md" });
const email = tree.sections.find((s) => s.path.at(-1) === "Launch email");
if (!email) throw new Error("no section");

// The agent spent two turns adding this link itself (33.8, found 2026-12-05).
describe("a note a chat made, linked from its section", () => {
  it("goes at the end of the section's own text, before the next section", () => {
    expect(withNoteLinks(DOC, email, ["launch-email.md"])).toBe(
      "# Launch\n\n## Launch email\n\nWrite the email.\n\n[[launch-email]]\n\n## Risks\n\n- Support rota.\n",
    );
  });

  it("isn't added twice, however the section already links it", () => {
    for (const own of [
      "Write the email. Draft: [[launch-email]]",
      "Built: [[launch-email.md|the email]]",
      "See [[drafts/launch-email#Subject]].",
    ]) {
      const doc = DOC.replace("Write the email.", own);
      const s = buildSectionTree(doc, { fileName: "Launch.md" }).sections[1];
      if (!s) throw new Error("no section");
      expect(withNoteLinks(doc, s, ["launch-email.md"])).toBe(doc);
    }
  });

  it("links each of several notes, by file name", () => {
    expect(noteName("drafts/FAQ.md")).toBe("FAQ");
    expect(withNoteLinks(DOC, email, ["a.md", "drafts/b.md"])).toContain(
      "\n\n[[a]]\n[[b]]\n\n## Risks",
    );
  });

  it("ends a doc whose last section it is with a newline", () => {
    const doc = "# Launch\n\n## Launch email\n\nWrite it.";
    const s = buildSectionTree(doc, { fileName: "Launch.md" }).sections[1];
    if (!s) throw new Error("no section");
    expect(withNoteLinks(doc, s, ["e.md"])).toBe(
      "# Launch\n\n## Launch email\n\nWrite it.\n\n[[e]]\n",
    );
  });
});
