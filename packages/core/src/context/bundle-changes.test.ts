import { describe, expect, it } from "vitest";
import { buildSectionTree } from "../sections/tree.ts";
import { buildBundle, type BundleInput } from "./bundle.ts";
import { bundleChange, bundlePieces, stable } from "./bundle-changes.ts";

// A plan like the one in the chat that found this (2026-12-11): a title section with parts under it.
const DOC = `# Posting Plan

How Anur posts on X, LinkedIn and video.

## X

Daily drafts from the last 24 hours of releases.

### Kinds of post

- What we shipped
- Understanding

## LinkedIn

Once a week, refined.

## Video

Research first.
`;

const bundleOf = (text: string, more: Partial<BundleInput> = {}) => {
  const tree = buildSectionTree(text, { fileName: "plan.md" });
  return buildBundle({ text, tree, index: 0, docPath: "plan.md", ...more });
};
const piecesOf = (text: string, more: Partial<BundleInput> = {}) =>
  bundlePieces(bundleOf(text, more).blocks);
const git = (when: string) => [
  { label: "Git", lines: [`Git: Synced ${when}. Run with anur_plugin_action.`] },
];

describe("a bundle's blocks", () => {
  it("are the bundle, block by block, and its text is unchanged", () => {
    const b = bundleOf(DOC, { extra: git("just now") });
    expect(b.blocks.map((x) => x.text).join("\n\n")).toBe(b.markdown.trimEnd());
    expect(b.blocks[0]?.key).toBe("(how this thread works)");
    expect(b.blocks.map((x) => x.key)).toContain("## Git");
  });

  it("split the doc's text at its own headings; Markdown in a code block stays text", () => {
    const keys = piecesOf(DOC)
      .filter((p) => p.doc)
      .map((p) => p.key);
    expect(keys).toContain("## This section: Posting Plan › ## X");
    expect(keys).toContain("## This section: Posting Plan › ### Kinds of post");
    const fenced = piecesOf(`${DOC}\n\`\`\`md\n## Not a heading\n\`\`\`\n`);
    expect(fenced.some((p) => p.key.endsWith("## Not a heading"))).toBe(false);
  });
});

describe("what a later turn is sent", () => {
  it("is the whole bundle when nothing is known, as on a new session", () => {
    const c = bundleChange(bundleOf(DOC), { sent: null });
    expect(c.kind).toBe("whole");
    expect(c.kind === "whole" && c.text).toContain("They now read:");
  });

  it("is nothing when nothing changed", () => {
    expect(bundleChange(bundleOf(DOC), { sent: piecesOf(DOC) })).toEqual({ kind: "none" });
  });

  it("is nothing when only a plugin's 'Synced 1m ago' moved on", () => {
    const sent = piecesOf(DOC, { extra: git("just now") });
    expect(bundleChange(bundleOf(DOC, { extra: git("1m ago") }), { sent })).toEqual({
      kind: "none",
    });
    expect(stable("Synced 12m ago, checked 3 hours ago")).toBe("Synced ·, checked ·");
  });

  it("is the one section a person changed, in full, and nothing else", () => {
    const edited = DOC.replace("Once a week, refined.", "Once a week, on Wednesdays.");
    const c = bundleChange(bundleOf(edited), { sent: piecesOf(DOC) });
    expect(c.kind).toBe("changed");
    if (c.kind !== "changed") return;
    expect(c.pieces).toEqual(["## This section: Posting Plan › ## LinkedIn"]);
    expect(c.text).toContain("Once a week, on Wednesdays.");
    expect(c.text).not.toContain("Daily drafts");
  });

  it("sends a new decision, and not the doc around it", () => {
    const decided = {
      findings: [
        {
          claim: "Posts teach, never report.",
          source: null,
          section: "Posting Plan",
          by: "person" as const,
          who: "Harshit",
        },
      ],
    };
    const c = bundleChange(bundleOf(DOC, decided), { sent: piecesOf(DOC) });
    expect(c.kind === "changed" && c.pieces).toEqual(["## Decided on this section"]);
    expect(c.kind === "changed" && c.text).toContain("Posts teach, never report.");
  });

  it("says what is no longer there", () => {
    const cut = DOC.replace("## Video\n\nResearch first.\n", "");
    const c = bundleChange(bundleOf(cut), { sent: piecesOf(DOC) });
    expect(c.kind === "changed" && c.text).toContain(
      "### No longer there\n\n- This section: Posting Plan › ## Video",
    );
  });

  it("is a new section the person added, with the outline that names it", () => {
    const added = `${DOC}\n## Blog\n\nMonthly.\n`;
    const c = bundleChange(bundleOf(added), { sent: piecesOf(DOC) });
    expect(c.kind === "changed" && c.pieces).toContain("## This section: Posting Plan › ## Blog");
  });

  it("is the whole bundle again when most of it changed", () => {
    const rewritten = DOC.replace(
      /\n[A-Z][^\n#]+\n/g,
      (l) => `\n${l.trim()} ${"Rewritten. ".repeat(400)}\n`,
    );
    expect(bundleChange(bundleOf(rewritten), { sent: piecesOf(DOC) }).kind).toBe("whole");
  });
});

describe("the agent's own edits", () => {
  const mine = DOC.replace(
    "Research first.",
    "Research first.\n\n### Research\n\nFace or no face: no clear winner.",
  );

  it("aren't sent back once applied as it wrote them", () => {
    const c = bundleChange(bundleOf(mine), { sent: piecesOf(DOC), view: piecesOf(mine) });
    expect(c).toEqual({ kind: "none" });
  });

  it("are sent when the person changed them on the way in", () => {
    const theirs = mine.replace("no clear winner", "face wins on LinkedIn");
    const c = bundleChange(bundleOf(theirs), { sent: piecesOf(DOC), view: piecesOf(mine) });
    expect(c.kind === "changed" && c.pieces).toEqual([
      "## This section: Posting Plan › ### Research",
    ]);
    expect(c.kind === "changed" && c.text).toContain("face wins on LinkedIn");
  });

  it("say what's gone when the person set them aside", () => {
    // The doc is as it was; the agent's copy still has its new subsection, so it's told that's gone.
    const c = bundleChange(bundleOf(DOC), { sent: piecesOf(DOC), view: piecesOf(mine) });
    expect(c.kind).toBe("changed");
    expect(c.kind === "changed" && c.text).toContain(
      "### No longer there\n\n- This section: Posting Plan › ### Research",
    );
  });

  it("never hide a change that isn't the doc's, such as a new decision", () => {
    const decided = {
      findings: [
        {
          claim: "Posts teach, never report.",
          source: null,
          section: "Posting Plan",
          by: "person" as const,
          who: "Harshit",
        },
      ],
    };
    const c = bundleChange(bundleOf(mine, decided), {
      sent: piecesOf(DOC),
      view: piecesOf(mine, decided),
    });
    expect(c.kind === "changed" && c.pieces).toEqual(["## Decided on this section"]);
  });
});

describe("the tasks waiting for the person (2026-12-11)", () => {
  it("are their own block, apart from the doc, with each task's box", () => {
    const b = bundleOf(DOC, { waiting: [{ title: "Make a sample post ◌", box: "LinkedIn" }] });
    const block = b.blocks.find((x) => x.key === "## Tasks waiting for the person");
    expect(block?.doc).toBe(false);
    expect(block?.text).toContain("- Make a sample post (under LinkedIn)");
    expect(block?.text).toContain("Don't mark them, don't propose them again");
  });

  it("send a later turn only the change when one is kept or dropped", () => {
    const before = piecesOf(DOC, {
      waiting: [
        { title: "A", box: "X" },
        { title: "B", box: "X" },
      ],
    });
    const c = bundleChange(bundleOf(DOC, { waiting: [{ title: "B", box: "X" }] }), {
      sent: before,
    });
    expect(c.kind === "changed" && c.pieces).toEqual(["## Tasks waiting for the person"]);
    const none = bundleChange(bundleOf(DOC), { sent: before });
    expect(none.kind === "changed" && none.text).toContain("- Tasks waiting for the person");
  });

  it("aren't there at all when nothing waits", () => {
    expect(bundleOf(DOC).blocks.some((x) => x.key.includes("waiting"))).toBe(false);
  });
});

describe("tasks outside the thread's own section (2026-12-11)", () => {
  const TASKS = `# Plan

## LinkedIn

### Make a sample post ✅

### Schedule the draft ◌ @harshit 🔺

## Video

Research first.
`;
  it("keep their status and owner in the rest of the doc, as their headings write them", () => {
    const tree = buildSectionTree(TASKS, { fileName: "plan.md" });
    const video = tree.sections.findIndex((x) => x.path.at(-1) === "Video");
    const b = buildBundle({ text: TASKS, tree, index: video, docPath: "plan.md" });
    expect(b.markdown).toContain("### Make a sample post ✅");
    expect(b.markdown).toContain("### Schedule the draft ◌ @harshit 🔺");
  });

  it("and in the outline the doc falls back to", () => {
    const tree = buildSectionTree(TASKS, { fileName: "plan.md" });
    const video = tree.sections.findIndex((x) => x.path.at(-1) === "Video");
    const b = buildBundle({
      text: TASKS,
      tree,
      index: video,
      docPath: "plan.md",
      rules: ["ancestors-own-text", "section-subtree", "doc-outline"],
    });
    expect(b.markdown).toContain("- Make a sample post ✅");
  });
});

describe("moving a task's status as the work is done (2026-12-11)", () => {
  it("is asked of a plain chat, never of an Execute or Check run, whose report sets it", () => {
    expect(bundleOf(DOC).markdown).toContain("on a task whose work you do in this chat");
    expect(bundleOf(DOC, { chat: false }).markdown).not.toContain("on a task whose work you do");
    expect(bundleOf(DOC, { chat: false }).markdown).toContain(
      "set them with anur_set_mark when the person says them. Never type",
    );
  });
});
