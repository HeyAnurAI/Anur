import { EditorSelection, EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { markdownSupport } from "../sections.ts";
import {
  buildLivePreview,
  livePreview,
  parseProperties,
  splitRow,
  textStart,
} from "./live-preview.ts";
import { BaseWidget } from "../bases/base-widget.ts";
import { ImageWidget, InlineImageWidget } from "../images/image-widget.ts";
import { TableWidget } from "../table/table-widget.ts";
import { MermaidWidget } from "../mermaid/mermaid-widget.ts";
import { MathWidget } from "../math/math-widget.ts";
import { NoteEmbedWidget } from "../embeds/note-embed-widget.ts";
import { CalloutLabelWidget, CopyCodeWidget, LanguageChipWidget } from "../chips/chip-widgets.ts";
import { PropertiesWidget } from "../properties/properties-widget.ts";
import { BulletWidget, CheckboxWidget, ConflictMarkWidget } from "./widgets.ts";

/** A state with the cursor at `cursor` (default: past the end, on no line of interest). */
function stateOf(doc: string, cursor = doc.length) {
  return EditorState.create({
    doc,
    selection: EditorSelection.cursor(cursor),
    extensions: [markdownSupport()],
  });
}

type Found = { from: number; to: number; text: string; cls: unknown; widget: unknown };

function decorations(doc: string, cursor?: number): Found[] {
  const state = stateOf(doc, cursor);
  const found: Found[] = [];
  buildLivePreview(state).between(0, doc.length, (from, to, deco) => {
    const spec = deco.spec as { class?: unknown; widget?: unknown };
    found.push({ from, to, text: doc.slice(from, to), cls: spec.class, widget: spec.widget });
  });
  return found;
}

/** The text live preview hides or replaces, in order. */
const hidden = (doc: string, cursor?: number) =>
  decorations(doc, cursor)
    .filter((d) => d.to > d.from && d.cls === undefined)
    .map((d) => d.text);

const widgetOf = <T>(doc: string, type: new (...args: never[]) => T, cursor?: number) =>
  decorations(doc, cursor)
    .map((d) => d.widget)
    .find((w): w is T => w instanceof type);

describe("live preview", () => {
  it("hides heading, emphasis, code and strike marks off the cursor line", () => {
    const doc = "## Title\n\nSome **bold**, *it*, `code` and ~~gone~~.\n\nend";
    expect(hidden(doc)).toEqual(["## ", "**", "**", "*", "*", "`", "`", "~~", "~~"]);
  });

  it("never shows inline marks, even with the cursor inside", () => {
    const doc = "## Title\n\nSome **bold** and *it* here.\n";
    const all = ["## ", "**", "**", "*", "*"];
    expect(hidden(doc, 3)).toEqual(all);
    expect(hidden(doc, doc.indexOf("bold") + 1)).toEqual(all);
    expect(hidden(doc, doc.indexOf("it*") + 1)).toEqual(all);
  });

  it("hides an empty pair while the cursor waits between its marks", () => {
    const doc = "a **** b";
    expect(hidden(doc, 4)).toEqual(["**", "**"]);
    expect(hidden(doc, 0)).toEqual([]);
  });

  it("shows a Markdown link as its text", () => {
    const doc = "See [the plan](https://example.com/plan) now.\n\nend";
    expect(hidden(doc)).toEqual(["[", "](https://example.com/plan)"]);
    const link = decorations(doc).find((d) => d.cls === "cm-lp-link");
    expect(link?.text).toBe("the plan");
  });

  it("shows a bare web address as a link, and one in <angle brackets> without them", () => {
    const doc = "Accept it: https://github.com/a/b/invitations and <https://x.co/y>.\n\nend";
    const links = decorations(doc).filter((d) => d.cls === "cm-lp-link");
    expect(links.map((d) => d.text)).toEqual([
      "https://github.com/a/b/invitations",
      "https://x.co/y",
    ]);
    expect(hidden(doc)).toEqual(["<", ">"]);
  });

  it("draws merge-conflict markers as labels and tints each side", () => {
    const doc = "# Plan\n\n<<<<<<< HEAD\nMonday.\n=======\nFriday.\n>>>>>>> theirs\n\nend";
    const found = decorations(doc);
    const kinds = found
      .map((d) => d.widget)
      .filter((w): w is ConflictMarkWidget => w instanceof ConflictMarkWidget)
      .map((w) => `${w.kind}:${w.label}`);
    expect(kinds).toEqual(["open:HEAD", "middle:", "close:theirs"]);
    const lines = found.filter(
      (d) => typeof d.cls === "string" && d.cls.startsWith("cm-lp-conflict-"),
    );
    expect(lines.map((d) => d.cls)).toContain("cm-lp-conflict-ours");
    expect(lines.map((d) => d.cls)).toContain("cm-lp-conflict-theirs");
  });

  it("draws a base alone on its line as its table, and leaves one mid-line a chip", () => {
    expect(widgetOf("Board\n\n![[Ideas.base]]\n\nend", BaseWidget)?.target).toBe("Ideas.base");
    expect(widgetOf("Board\n\n![[Ideas.base#Refined]]\n\nend", BaseWidget)?.target).toBe(
      "Ideas.base#Refined",
    );
    expect(widgetOf("See ![[Ideas.base]] here\n\nend", BaseWidget)).toBeUndefined();
  });

  it("draws a web image alone on its line as the image, whatever its address ends in", () => {
    const doc = "Intro\n\n![a cat|300](https://example.com/photo?id=7)\n\nend";
    const w = widgetOf(doc, ImageWidget);
    expect(w?.target).toBe("https://example.com/photo?id=7");
    expect(w?.size).toEqual({ width: 300, height: null });
  });

  it("draws an image inside a line of text in the line, and keeps a chip for anything else", () => {
    const md = widgetOf("See ![logo](img/logo.png) here.\n\nend", InlineImageWidget);
    expect(md?.target).toBe("img/logo.png");
    const wiki = widgetOf("Icon ![[peacock.webp|40]] here.\n\nend", InlineImageWidget);
    expect(wiki?.target).toBe("peacock.webp");
    expect(wiki?.size).toEqual({ width: 40, height: null });
    const web = widgetOf("A ![](https://example.com/a.svg) b\n\nend", InlineImageWidget);
    expect(web?.target).toBe("https://example.com/a.svg");
    expect(widgetOf("A ![[Notes.pdf]] b\n\nend", InlineImageWidget)).toBeUndefined();
    expect(widgetOf("![[peacock.webp]]\n\nend", InlineImageWidget)).toBeUndefined();
  });

  it("puts a copy button on a fenced code block's first line", () => {
    const doc = "```sh\ngh auth status\n```\n\nend";
    expect(widgetOf(doc, CopyCodeWidget)).toBeInstanceOf(CopyCodeWidget);
  });

  it("shows a wiki link as its alias, or as file › heading", () => {
    const aliased = "Read [[Design - Index#Editor|§ Editor]].\n\nend";
    expect(hidden(aliased)).toEqual(["[[Design - Index#Editor|", "]]"]);
    const plain = "Read [[Design - Index#Editor]].\n\nend";
    const shown = decorations(plain).filter((d) => d.cls === "cm-lp-link");
    expect(shown.map((d) => d.text)).toEqual(["Design - Index", "Editor"]);
  });

  it("draws bullets and task boxes", () => {
    const doc = "- one\n- [x] done\n- [ ] todo\n\nend";
    const boxes = decorations(doc)
      .map((d) => d.widget)
      .filter((w): w is CheckboxWidget => w instanceof CheckboxWidget);
    expect(boxes.map((b) => b.checked)).toEqual([true, false]);
    expect(hidden(doc)).toEqual(["- ", "- ", "[x] ", "- ", "[ ] "]);
  });

  it("draws a nested bullet differently at each level, as Google Docs does", () => {
    const doc =
      "- Decision\n  - Why?\n    - Semantic\n      - deeper\n1. Step\n   - under it\n\nend";
    const depths = decorations(doc)
      .map((d) => d.widget)
      .filter((w): w is BulletWidget => w instanceof BulletWidget)
      .map((w) => w.depth);
    expect(depths).toEqual([1, 2, 3, 4, 2]);
  });

  it("draws a table as a table, even with the cursor in it", () => {
    const doc = "Intro\n\n| Name | Score |\n| :--- | ---: |\n| **A** | 1 |\n| B \\| C | 2 |\n\nend";
    const table = widgetOf(doc, TableWidget);
    expect(table?.header).toEqual(["Name", "Score"]);
    expect(table?.rows).toEqual([
      ["**A**", "1"],
      ["B \\| C", "2"],
    ]);
    expect(table?.align).toEqual(["left", "right"]);
    expect(widgetOf(doc, TableWidget, doc.indexOf("Score"))).toBeDefined();
  });

  it("draws frontmatter as properties, even with the cursor in it", () => {
    const doc = "---\ntitle: Plan\ntags: [a, b]\naliases:\n  - One\n---\n\n# Plan\n";
    const fields = (cursor?: number) =>
      widgetOf(doc, PropertiesWidget, cursor)?.props.fields.map((f) => [f.key, f.values]);
    expect(fields()).toEqual([
      ["title", ["Plan"]],
      ["tags", ["a", "b"]],
      ["aliases", ["One"]],
    ]);
    expect(fields(5)).toEqual(fields());
  });

  it("marks a callout's lines and shows its kind as a label", () => {
    const doc = "> [!warning] Careful\n> body\n\nend";
    const lines = decorations(doc).filter(
      (d) => d.from === d.to && String(d.cls).startsWith("cm-lp-callout"),
    );
    expect(lines.map((d) => d.cls)).toEqual([
      "cm-lp-callout cm-lp-callout-warning cm-lp-callout-first",
      "cm-lp-callout cm-lp-callout-warning",
    ]);
    expect(hidden(doc)).toEqual(["> ", "[!warning]", "> "]);
  });

  it("draws blank lines between blocks at half height, but not in code or under the cursor", () => {
    const doc = "Para one.\n\nPara two.\n\n```\na\n\nb\n```\n\nend\n\n## Next";
    const gaps = (cursor?: number) =>
      decorations(doc, cursor)
        .filter((d) => d.cls === "cm-lp-gap")
        .map((d) => doc.slice(0, d.from).split("\n").length);
    // Lines 2, 4 and 10 are gaps; line 7 is inside the code block; 12 is before a heading.
    expect(gaps()).toEqual([2, 4, 10]);
    expect(gaps(doc.indexOf("Para two") - 1)).toEqual([4, 10]);
  });

  describe("a selection", () => {
    const select = (doc: string, anchor: number, head: number) =>
      EditorState.create({
        doc,
        selection: EditorSelection.single(anchor, head),
        extensions: [markdownSupport()],
      });
    const count = (
      state: EditorState,
      is: (spec: { class?: unknown; widget?: unknown }) => boolean,
    ) => {
      let n = 0;
      buildLivePreview(state).between(0, state.doc.length, (_from, _to, deco) => {
        if (is(deco.spec as { class?: unknown; widget?: unknown })) n++;
      });
      return n;
    };

    it("leaves the blank lines it covers at half height, either way it's dragged", () => {
      const doc = Array.from({ length: 10 }, (_, i) => `Para ${String(i)}`).join("\n\n");
      const gaps = (anchor: number, head: number) =>
        count(select(doc, anchor, head), (s) => s.class === "cm-lp-gap");
      expect(gaps(0, 0)).toBe(9);
      expect(gaps(0, doc.length)).toBe(9);
      expect(gaps(doc.length, 0)).toBe(9);
      // Begun on a blank line, that line keeps the full height the click gave it.
      const blank = doc.indexOf("\n\n") + 1;
      expect(gaps(blank, blank)).toBe(8);
      expect(gaps(blank, doc.length)).toBe(8);
    });

    it.each([
      ["inline math", "before $x+y$ after", "$x+y$", MathWidget],
      ["display math", "before\n\n$$\nx+y\n$$\n\nafter", "$$\nx+y\n$$", MathWidget],
      ["a note embed", "before\n\n![[Other]]\n\nafter", "![[Other]]", NoteEmbedWidget],
    ])(
      "passing over %s leaves it drawn; one made in its source keeps the source",
      (_, doc, src, Widget) => {
        const drawn = (anchor: number, head: number) =>
          count(select(doc, anchor, head), (s) => s.widget instanceof Widget);
        const at = doc.indexOf(src);
        expect(drawn(0, doc.length)).toBe(1);
        expect(drawn(doc.length, 0)).toBe(1);
        expect(drawn(at + 3, at + 3)).toBe(0);
        expect(drawn(at + 3, at + 4)).toBe(0);
        // Dragged out of the source, it stays open under the pointer.
        expect(drawn(at + 3, doc.length)).toBe(0);
      },
    );

    it("passing over a Mermaid diagram leaves its source closed", () => {
      const doc = "before\n\n```mermaid\ngraph TD\nA-->B\n```\n\nafter";
      const source = (anchor: number, head: number) =>
        count(select(doc, anchor, head), (s) => s.class === "cm-lp-codeblock");
      const at = doc.indexOf("graph");
      expect(source(0, doc.length)).toBe(0);
      expect(source(at, at)).toBe(4);
      expect(source(at, at + 5)).toBe(4);
    });

    it("passing over a hidden comment leaves it hidden", () => {
      const doc = "before %%note%% after";
      const shown = (anchor: number, head: number) =>
        count(select(doc, anchor, head), (s) => s.class === "cm-lp-comment");
      expect(shown(0, doc.length)).toBe(0);
      expect(shown(10, 12)).toBe(1);
    });
  });

  it("keeps an empty text's one line at full height, so its placeholder sits level", () => {
    // Not focused, as a card's text is when it opens: no line counts as under the cursor.
    const gaps = (doc: string) => {
      let n = 0;
      buildLivePreview(stateOf(doc), false).between(0, doc.length, (_from, _to, deco) => {
        if ((deco.spec as { class?: unknown }).class === "cm-lp-gap") n++;
      });
      return n;
    };
    expect(gaps("")).toBe(0);
    // A blank line with text around it is still a gap.
    expect(gaps("a\n\nb")).toBe(1);
  });

  it("draws a mermaid block as its diagram, and its source over a live diagram with the cursor in it", () => {
    const doc = "Intro.\n\n```mermaid\ngraph TD\n  A --> B\n```\n\nend";
    expect(widgetOf(doc, MermaidWidget)?.source).toBe("graph TD\n  A --> B");
    // Being edited: the source shows, with the diagram drawn live under it.
    expect(widgetOf(doc, MermaidWidget, doc.indexOf("A -->"))?.live).toBe(true);
    expect(widgetOf(doc, MermaidWidget)?.live).toBe(false);
    expect(widgetOf("```js\nlet a = 1;\n```\n\nend", MermaidWidget)).toBeUndefined();
  });

  it("shows a code fence as a language chip, even with the cursor on it", () => {
    const doc = "```js\nlet a = 1;\n```\n\nend";
    expect(hidden(doc)).toEqual(["```js", "```"]);
    expect(hidden(doc, 1)).toEqual(["```js", "```"]);
    expect(widgetOf(doc, LanguageChipWidget)?.info).toBe("js");
  });

  it("keeps a callout's type a chip, even with the cursor on it", () => {
    const doc = "> [!tip] Rollback\n> body\n\nend";
    expect(widgetOf(doc, CalloutLabelWidget, 4)?.kind).toBe("tip");
  });

  it("never changes the document", () => {
    const doc = "---\na: 1\n---\n\n| x |\n| - |\n| y |\n\n> [!note]\n> n\n";
    const state = stateOf(doc);
    buildLivePreview(state);
    expect(state.doc.toString()).toBe(doc);
  });
});

describe("quotes", () => {
  const quoteLines = (doc: string, cursor?: number) =>
    decorations(doc, cursor)
      .filter((d) => d.cls === "cm-lp-quote")
      .map((d) => doc.slice(d.from, doc.indexOf("\n", d.from)));

  it("draws a bare > between paragraphs as an empty line of the same quote", () => {
    const doc = "> First paragraph.\n>\n> Second paragraph.\n";
    expect(quoteLines(doc)).toEqual(["> First paragraph.", ">", "> Second paragraph."]);
    expect(hidden(doc)).toEqual(["> ", ">", "> "]);
    // With the cursor on it the mark still never shows, like every other ">".
    expect(hidden(doc, doc.indexOf("\n>\n") + 2)).toEqual(["> ", ">", "> "]);
  });

  it("still shows a lone > as typed until the quote says something", () => {
    const doc = "text\n\n>";
    expect(quoteLines(doc)).toEqual([]);
    expect(hidden(doc)).toEqual([]);
  });
});

describe("frontmatter as properties", () => {
  it("reads quoted values and lists", () => {
    expect(parseProperties('a: "x: y"\nb:\n  - "1"\n  - 2')).toEqual([
      ["a", ["x: y"]],
      ["b", ["1", "2"]],
    ]);
  });

  it("gives up on YAML it can't show simply, leaving the source", () => {
    expect(parseProperties("a:\n  nested: 1")).toBeNull();
  });

  it("keeps a wiki link value whole", () => {
    expect(parseProperties("up: [[Parent]]")).toEqual([["up", ["[[Parent]]"]]]);
  });
});

describe("table rows", () => {
  it("split at pipes but not escaped ones", () => {
    expect(splitRow("| a | b \\| c |")).toEqual(["a", "b \\| c"]);
    expect(splitRow("a|b")).toEqual(["a", "b"]);
  });
});

describe("the cursor and hidden prefixes", () => {
  const withPreview = (doc: string) =>
    EditorState.create({ doc, extensions: [markdownSupport(), livePreview] });

  it("finds where a line's text starts past its hidden prefix", () => {
    const doc = "## Title\n> quoted\n- item\n- [ ] task\nplain\n";
    const state = withPreview(doc);
    const at = (s: string) => doc.indexOf(s);
    expect(textStart(state, at("## "))).toBe(at("Title"));
    expect(textStart(state, at("> "))).toBe(at("quoted"));
    expect(textStart(state, at("- item"))).toBe(at("item"));
    expect(textStart(state, at("- [ ]"))).toBe(at("task"));
    expect(textStart(state, at("plain"))).toBeNull();
  });

  it("moves a cursor placed before a heading's marks to its text", () => {
    const doc = "Intro\n## Title\n";
    const state = withPreview(doc);
    const tr = state.update({ selection: { anchor: doc.indexOf("##") } });
    expect(tr.state.selection.main.head).toBe(doc.indexOf("Title"));
  });

  it("moving left from a heading's text goes to the line before", () => {
    const doc = "Intro\n## Title\n";
    const start = doc.indexOf("Title");
    const state = withPreview(doc).update({ selection: { anchor: start } }).state;
    const tr = state.update({ selection: { anchor: doc.indexOf("##") } });
    expect(tr.state.selection.main.head).toBe(doc.indexOf("\n"));
  });
});

describe("an empty pair left by ⌘B", () => {
  it("goes away when the cursor leaves it empty", () => {
    const state = EditorState.create({
      doc: "a **** b",
      selection: { anchor: 4 },
      extensions: [markdownSupport(), livePreview],
    });
    const after = state.update({ selection: { anchor: 0 } }).state;
    expect(after.doc.toString()).toBe("a  b");
  });

  it("leaves a code fence alone when the cursor moves through its backticks", () => {
    const doc = "```\ncode\n```";
    const state = EditorState.create({
      doc,
      selection: { anchor: 1 },
      extensions: [markdownSupport(), livePreview],
    });
    expect(state.update({ selection: { anchor: 5 } }).state.doc.toString()).toBe(doc);
  });

  it("stays once typed into", () => {
    let state = EditorState.create({
      doc: "a **** b",
      selection: { anchor: 4 },
      extensions: [markdownSupport(), livePreview],
    });
    state = state.update({ changes: { from: 4, insert: "x" }, selection: { anchor: 5 } }).state;
    state = state.update({ selection: { anchor: 0 } }).state;
    expect(state.doc.toString()).toBe("a **x** b");
  });

  // Obsidian's own syntax showed as raw text (2026-12-05).
  it("draws Obsidian's highlights, tags, comments, math and footnotes off the cursor line", () => {
    const doc = "A ==hi== #tag $x^2$ %%gone%% end[^1].\n\n[^1]: Note.\n\nlast";
    expect(hidden(doc)).toEqual(["==", "==", "$x^2$", "%%gone%%", "[^1]", "[^1]: "]);
    expect(widgetOf(doc, MathWidget)?.tex).toBe("x^2");
    expect(decorations(doc).some((d) => d.cls === "cm-lp-tag" && d.text === "#tag")).toBe(true);
  });

  // A product lead never has to read Markdown: only a cursor in math or a comment shows its source.
  it("shows math and a comment as written only to a cursor in them", () => {
    const doc = "A $x^2$ %%c%% end[^1].\n\n[^1]: Note.\n\nlast";
    expect(hidden(doc, 0)).toEqual(["$x^2$", "%%c%%", "[^1]", "[^1]: "]);
    expect(hidden(doc, doc.indexOf("x^2"))).toEqual(["%%c%%", "[^1]", "[^1]: "]);
    expect(hidden(doc, doc.indexOf("$"))).toEqual(["%%c%%", "[^1]", "[^1]: "]);
    expect(hidden(doc, doc.indexOf("%%c") + 3)).toEqual(["$x^2$", "[^1]", "[^1]: "]);
  });

  it("never shows a footnote's mark, even with the cursor on it", () => {
    const doc = "End[^1].\n\n[^1]: Note.\n";
    expect(hidden(doc, doc.indexOf("[^1]") + 2)).toEqual(["[^1]", "[^1]: "]);
    expect(hidden(doc, doc.indexOf("Note"))).toEqual(["[^1]", "[^1]: "]);
  });

  it("draws a rule as a rule with the cursor on its line", () => {
    const doc = "Above\n\n---\n\nBelow";
    expect(hidden(doc, doc.indexOf("---") + 3)).toEqual(["---"]);
    expect(hidden(doc)).toEqual(["---"]);
  });

  it("puts what is typed after a rule on the next line, and keeps a longer rule a rule", () => {
    const doc = "Above\n\n---\n\nBelow";
    const at = doc.indexOf("---") + 3;
    const typed = (text: string, userEvent = "input.type") =>
      EditorState.create({
        doc,
        selection: EditorSelection.cursor(at),
        extensions: [markdownSupport(), livePreview],
      }).update({
        changes: { from: at, insert: text },
        selection: { anchor: at + text.length },
        userEvent,
      }).state;
    expect(typed("N").doc.toString()).toBe("Above\n\n---\nN\n\nBelow");
    expect(typed("N").selection.main.head).toBe(at + 2);
    expect(typed("Pasted words", "input.paste").doc.toString()).toBe(
      "Above\n\n---\nPasted words\n\nBelow",
    );
    expect(typed("-").doc.toString()).toBe("Above\n\n----\n\nBelow");
    expect(typed("\n").doc.toString()).toBe("Above\n\n---\n\n\nBelow");
  });

  it("rests the cursor after a rule, never before it", () => {
    const doc = "Above\n\n---\n\nBelow";
    const from = doc.indexOf("---");
    const state = EditorState.create({
      doc,
      selection: EditorSelection.cursor(0),
      extensions: [markdownSupport(), livePreview],
    });
    expect(state.update({ selection: { anchor: from } }).state.selection.main.head).toBe(from + 3);
  });

  it("draws a math block and hides a comment block", () => {
    const doc = "$$\nx^2\n$$\n\n%%\nsecret\n%%\n\nlast";
    expect(widgetOf(doc, MathWidget)?.display).toBe(true);
    expect(hidden(doc)).toContain("%%\nsecret\n%%");
  });

  it("draws a note embed alone on its line as the note", () => {
    const doc = "Intro\n\n![[Other Note#Part two]]\n\nlast";
    const w = widgetOf(doc, NoteEmbedWidget);
    expect(w?.target).toBe("Other Note");
    expect(w?.heading).toBe("Part two");
  });
});
