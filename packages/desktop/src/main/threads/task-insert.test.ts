import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { taskInsert } from "./task-insert.ts";

const task = { title: "Email Arjun ◌", text: "Send the beta link." };
const at = (text: string, name: string) => {
  const tree = buildSectionTree(text, { fileName: "plan.md" });
  const s = tree.sections.find((x) => x.path.at(-1) === name);
  if (!s) throw new Error(name);
  return { tree, s };
};

describe("a task written into a doc's file", () => {
  it("goes at the end of its box, a heading a level deeper", () => {
    const doc =
      "# Plan\n\n## Budget\n\nTwo people.\n\n### Hosting\n\nCheap.\n\n## Risks\n\nNone.\n";
    const { tree, s } = at(doc, "Budget");
    expect(taskInsert(doc, tree, s, task)).toBe(
      "# Plan\n\n## Budget\n\nTwo people.\n\n### Hosting\n\nCheap.\n\n### Email Arjun ◌\n\nSend the beta link.\n\n## Risks\n\nNone.\n",
    );
  });

  it("is a bullet under a sixth-level heading, where Markdown has no deeper one", () => {
    const doc = "# A\n\n###### Deep\n\nText.\n";
    const { tree, s } = at(doc, "Deep");
    expect(taskInsert(doc, tree, s, task)).toBe(
      "# A\n\n###### Deep\n\nText.\n\n- Email Arjun ◌\n\n  Send the beta link.\n",
    );
  });
});
