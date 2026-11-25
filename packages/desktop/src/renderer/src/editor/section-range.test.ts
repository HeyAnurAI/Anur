import { EditorSelection, EditorState, type TransactionSpec } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import {
  appendToSection,
  bodyRange,
  nestedSection,
  putOption,
  renameSection,
  sectionNow,
} from "./section-range.ts";
import { markdownSupport, sectionsOf } from "./sections.ts";

const state = (doc: string) => EditorState.create({ doc, extensions: [markdownSupport()] });
const section = (doc: string, name: string) => {
  const s = sectionsOf(state(doc), "doc.md").sections.find((x) => x.path.at(-1) === name);
  if (!s) throw new Error(name);
  return s;
};
const body = (doc: string, name: string) => {
  const r = bodyRange(state(doc), "doc.md", section(doc, name));
  return r && doc.slice(r.from, r.to);
};

describe("a section's text, as Think's editor holds it", () => {
  it("leaves out the heading and the blank lines around the text", () => {
    const doc = "# Plan\n\n## Retry\n\nThree tries.\nThen stop.\n\n## Next\n";
    expect(body(doc, "Retry")).toBe("Three tries.\nThen stop.");
  });

  it("keeps a space typed at the end, so Backspace can take it", () => {
    const doc = "# Plan\n\n## Retry\n\nThree tries. \n\n## Next\n";
    expect(body(doc, "Retry")).toBe("Three tries. ");
  });

  it("is empty, right after the heading, when the section has no text", () => {
    const doc = "# Plan\n\n## Retry\n\n## Next\n";
    const r = bodyRange(state(doc), "doc.md", section(doc, "Retry"));
    expect(r).toEqual({ from: doc.indexOf("## Retry") + 8, to: doc.indexOf("## Retry") + 8 });
  });
});

describe("renaming a section", () => {
  it("changes only the heading's words, never its level or closing marks", () => {
    const doc = "# Plan\n\n### Retry ##\n\nThree tries.\n";
    // The page, as far as a rename needs it.
    let now = state(doc);
    const view = {
      get state() {
        return now;
      },
      dispatch: (spec: TransactionSpec) => {
        now = now.update(spec).state;
      },
    };
    expect(renameSection(view, "doc.md", section(doc, "Retry"), "Retry timing")).toBe(true);
    expect(view.state.doc.toString()).toBe("# Plan\n\n### Retry timing ##\n\nThree tries.\n");
    expect(
      sectionNow(view.state, "doc.md", section(view.state.doc.toString(), "Retry timing")),
    ).not.toBeNull();
  });
});

describe("a picked option", () => {
  const page = (doc: string) => {
    let now = state(doc);
    return {
      get state() {
        return now;
      },
      dispatch: (spec: TransactionSpec) => {
        now = now.update(spec).state;
      },
    };
  };
  const doc =
    "# Plan\n\n## Retry\n\nThree tries.\n\n### Payday\n\nOn the 1st.\n\n## Next\n\nLater.\n";
  const option = { title: "Smart retry", text: "Retry when the card is likely to pass." };

  it("replaces the section's own text, keeping its subsections", () => {
    const p = page(doc);
    expect(putOption(p, "doc.md", section(doc, "Retry"), option, "replace")).toBe(true);
    expect(p.state.doc.toString()).toBe(
      doc.replace("Three tries.", "Retry when the card is likely to pass."),
    );
  });

  it("fills an empty section as a paragraph under its heading", () => {
    const empty = "# Plan\n\n## Retry\n\n## Next\n";
    const p = page(empty);
    putOption(p, "doc.md", section(empty, "Retry"), option, "replace");
    expect(p.state.doc.toString()).toBe(
      "# Plan\n\n## Retry\n\nRetry when the card is likely to pass.\n\n## Next\n",
    );
  });

  it("adds a second option beside the pick: each becomes its own subsection", () => {
    const hook = "# Plan\n\n## Hook\n\nLive demos.\n\n## Next\n\nLater.\n";
    const p = page(hook);
    const picked = { title: "Live demo stations" };
    putOption(p, "doc.md", section(hook, "Hook"), option, "beside", picked);
    expect(p.state.doc.toString()).toBe(
      "# Plan\n\n## Hook\n\n### Live demo stations\n\nLive demos.\n\n### Smart retry\n\nRetry when the card is likely to pass.\n\n## Next\n\nLater.\n",
    );
    // A third goes after them; the pick has already moved.
    const now = p.state.doc.toString();
    putOption(
      p,
      "doc.md",
      section(now, "Hook"),
      { title: "Swag", text: "Stickers." },
      "beside",
      picked,
    );
    expect(p.state.doc.toString()).toContain(
      "Retry when the card is likely to pass.\n\n### Swag\n\nStickers.\n\n## Next",
    );
  });

  it("can go in as a subsection, after everything under the section", () => {
    const p = page(doc);
    putOption(p, "doc.md", section(doc, "Retry"), option, "subsection");
    expect(p.state.doc.toString()).toBe(
      doc.replace(
        "On the 1st.\n\n## Next",
        "On the 1st.\n\n### Smart retry\n\nRetry when the card is likely to pass.\n\n## Next",
      ),
    );
  });

  it("goes under a doc's title as a named subsection when the doc has only its title", () => {
    const only = "# Launch\n\n";
    const p = page(only);
    expect(
      putOption(
        p,
        "doc.md",
        section(only, "Launch"),
        { title: "Launch scope", text: "Soft launch." },
        "subsection",
      ),
    ).toBe(true);
    expect(p.state.doc.toString()).toBe("# Launch\n\n## Launch scope\n\nSoft launch.\n");
  });
});

describe("Use this keeps the cursor in the thread's section (17.4)", () => {
  const doc =
    "# Plan\n\n## Pricing\n\nThe plan costs £5.\nPaid monthly.\n\n## Risks\n\nThe host.\n";
  const sectionAt = (st: EditorState, pos: number) =>
    sectionsOf(st, "doc.md")
      .sections.filter((x) => x.ownRange.from <= pos && pos < x.ownRange.to)
      .at(-1)
      ?.path.at(-1);
  const each = (
    use: (main: { state: EditorState; dispatch: (s: TransactionSpec) => void }) => void,
  ) => {
    const left: number[] = [];
    for (let pos = doc.indexOf("## Pricing"); pos < doc.indexOf("## Risks"); pos++) {
      let now = EditorState.create({
        doc,
        selection: EditorSelection.cursor(pos),
        extensions: [markdownSupport()],
      });
      const main = {
        get state() {
          return now;
        },
        dispatch: (spec: TransactionSpec) => {
          now = now.update(spec).state;
        },
      };
      use(main);
      if (sectionAt(now, now.selection.main.head) !== "Pricing") left.push(pos);
    }
    return left;
  };

  it("for an option, wherever the cursor was", () => {
    expect(
      each((main) => {
        putOption(
          main,
          "doc.md",
          section(doc, "Pricing"),
          { title: "x", text: "£2.99." },
          "replace",
        );
      }),
    ).toEqual([]);
  });

  it("for a proposed edit, which replaces the whole section", () => {
    expect(
      each((main) => {
        const s = section(doc, "Pricing");
        main.dispatch({
          changes: {
            from: s.subtreeRange.from,
            to: s.subtreeRange.to,
            insert: "## Pricing\n\nThe plan costs £2.99.\n\n",
          },
        });
      }),
    ).toEqual([]);
  });
});

describe("past the sixth level, where a section is a bullet", () => {
  const SIX = "# T\n\n## A\n\n### B\n\n#### C\n\n##### D\n\n###### E\n";
  const deep = `${SIX}\nText of E.\n\n- Seven\n\n  Its text.\n  - Eight\n- Other\n`;
  const page = (doc: string) => {
    let now = state(doc);
    return {
      get state() {
        return now;
      },
      dispatch: (spec: TransactionSpec) => {
        now = now.update(spec).state;
      },
    };
  };
  const option = { title: "Smart retry", text: "Retry later.\n\nThen stop." };
  const levels = (doc: string) =>
    sectionsOf(state(doc), "doc.md")
      .sections.slice(5)
      .map((s) => `${String(s.level)} ${s.path.at(-1) ?? ""}`);

  it("renames a bullet: only its words change", () => {
    const p = page(deep);
    expect(renameSection(p, "doc.md", section(deep, "Eight"), "Eighth")).toBe(true);
    expect(p.state.doc.toString()).toContain("  - Eighth\n- Other\n");
    expect(renameSection(p, "doc.md", section(p.state.doc.toString(), "Eighth"), "Eighth")).toBe(
      false,
    );
  });

  it("replaces a bullet's own text behind its mark, keeping the bullets under it", () => {
    const p = page(deep);
    expect(putOption(p, "doc.md", section(deep, "Seven"), option, "replace")).toBe(true);
    const now = p.state.doc.toString();
    expect(now).toContain("- Seven\n\n  Retry later.\n\n  Then stop.\n  - Eight\n- Other\n");
    expect(levels(now)).toEqual(levels(deep));
  });

  it("adds an option under a level-six section, and under a bullet, as a bullet", () => {
    const p = page(deep);
    putOption(p, "doc.md", section(deep, "E"), option, "subsection");
    expect(p.state.doc.toString()).toContain(
      "- Other\n- Smart retry\n\n  Retry later.\n\n  Then stop.\n",
    );
    const q = page(deep);
    putOption(q, "doc.md", section(deep, "Eight"), option, "subsection");
    const now = q.state.doc.toString();
    expect(now).toContain("  - Eight\n    - Smart retry\n\n      Retry later.\n");
    expect(levels(now)).toEqual(["6 E", "7 Seven", "8 Eight", "9 Smart retry", "7 Other"]);
  });

  it("adds a second option beside the pick: each its own bullet, the pick's text with it", () => {
    const p = page(deep);
    putOption(p, "doc.md", section(deep, "Seven"), option, "beside", { title: "First pick" });
    const now = p.state.doc.toString();
    expect(levels(now)).toEqual([
      "6 E",
      "7 Seven",
      "8 Eight",
      "8 First pick",
      "8 Smart retry",
      "7 Other",
    ]);
    expect(now).toContain("- Seven\n  - Eight\n  - First pick\n\n    Its text.\n  - Smart retry\n");
  });

  it("adds a reply to the end of a bullet's text, and before a level-six section's bullets", () => {
    const p = page(deep);
    appendToSection(p, section(deep, "Seven"), "More.");
    expect(p.state.doc.toString()).toContain("- Seven\n\n  Its text.\n\n  More.\n  - Eight\n");
    const q = page(deep);
    appendToSection(q, section(deep, "E"), "More.");
    expect(q.state.doc.toString()).toContain("Text of E.\n\nMore.\n\n- Seven\n");
    expect(levels(q.state.doc.toString())).toEqual(levels(deep));
  });

  it("adds a reply to an ordinary section as it always did, no blank line more", () => {
    const plain = "# Plan\n\n## Retry\n\nThree tries.\n\n### Payday\n";
    const p = page(plain);
    appendToSection(p, section(plain, "Retry"), "More.");
    expect(p.state.doc.toString()).toBe(
      "# Plan\n\n## Retry\n\nThree tries.\n\nMore.\n### Payday\n",
    );
  });

  it("writes a section inside a new section's text as a heading, or a bullet past the sixth", () => {
    expect(nestedSection(section(deep, "A"), "Part", "Text.")).toBe("#### Part\n\nText.");
    expect(nestedSection(section(deep, "D"), "Part", "Text.")).toBe("- Part\n\n  Text.");
  });
});
