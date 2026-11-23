import { describe, expect, it } from "vitest";
import { buildSectionTree } from "@anur/core";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { addedInDoc } from "./added-in-doc.ts";

const thread = (added: string[]): ThreadView => ({
  id: "t1",
  section: "s",
  path: ["Party", "Prize"],
  title: "Prize",
  closed: false,
  busy: false,
  reads: [],
  items: [
    {
      kind: "options",
      turn: "1",
      options: [
        { id: "kids", title: "Kids' pick", text: "The kids choose the winner." },
        { id: "home", title: "Most homemade", text: "Rewards effort." },
      ],
      used: null,
      explored: [],
      within: null,
      heading: "Extra awards",
      several: true,
      added,
      skipped: [],
    },
  ],
  options: [],
  tokens: null,
  purpose: null,
  agent: "claude-code",
});
const check = (t: ThreadView[], text: string) =>
  addedInDoc(t, buildSectionTree(text, { fileName: "Party.md" }), text);
const added = (t: ThreadView[]) => {
  const i = t[0]?.items[0];
  return i?.kind === "options" ? i.added : null;
};

describe("an added option, as the doc is now", () => {
  it("stays added while its section is there", () => {
    const text =
      "# Party\n\n## Prize\n\n### Extra awards\n\n#### Kids' pick\n\nThe kids choose the winner.\n";
    expect(added(check([thread(["kids"])], text))).toEqual(["kids"]);
  });

  it("is an option again once its section is gone, as after undo", () => {
    const text = "# Party\n\n## Prize\n\nA trophy.\n";
    expect(added(check([thread(["kids"])], text))).toEqual([]);
  });

  it("stays added when its heading was renamed but its text is there", () => {
    const text = "# Party\n\n## Prize\n\n### Children's choice\n\nThe kids choose the winner.\n";
    expect(added(check([thread(["kids"])], text))).toEqual(["kids"]);
  });
});
