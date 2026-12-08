// Not in the root vitest projects: run with npx vitest run --config <empty config> --root evals/longmemeval.
import { describe, expect, it } from "vitest";
import { buildSectionTree } from "../../packages/core/src/index.ts";
import { ASK_SECTION, docOf, fullHistoryPrompt, kindOf, sample, type Instance } from "./data.ts";
import { checkPrompt, isYes, majority } from "./judge.ts";

const q = (id: string, type = "single-session-user"): Instance => ({
  question_id: id,
  question_type: type,
  question: "What degree did I graduate with?",
  answer: "Business Administration",
  question_date: "2023/05/30 (Tue) 23:40",
  haystack_session_ids: ["b", "a", "c"],
  haystack_dates: ["2023/05/21 (Sun) 10:00", "2023/05/20 (Sat) 02:21", "2023/05/21 (Sun) 10:00"],
  haystack_sessions: [
    [{ role: "user", content: "# My notes\nI graduated in Business Administration." }],
    [
      { role: "user", content: "Help with a riddle." },
      { role: "assistant", content: "## Step 1\nSure." },
    ],
    [{ role: "user", content: "Same minute, another chat." }],
  ],
  answer_session_ids: ["b"],
});

describe("docOf", () => {
  it("puts each session under its own dated heading, oldest first, after Questions", () => {
    const { doc, headings } = docOf(q("x"));
    expect(headings).toEqual([
      "Chat on 2023/05/20 (Sat) 02:21",
      "Chat on 2023/05/21 (Sun) 10:00",
      "Chat on 2023/05/21 (Sun) 10:00, part 2",
    ]);
    const names = buildSectionTree(doc, { fileName: "Past chats.md" }).sections.map((s) =>
      s.path.at(-1),
    );
    // A heading inside a turn stays text, so sessions are the only sections.
    expect(names).toEqual(["Past chats", ASK_SECTION, ...headings]);
    expect(doc).toContain("**You:** \\# My notes");
  });
});

describe("sessions stay apart", () => {
  it("closes a code fence a turn leaves open, so the next session keeps its heading", () => {
    const x = q("x");
    x.haystack_sessions[1] = [{ role: "assistant", content: "Here:\n```js\nconst a = 1;" }];
    const { doc, headings } = docOf(x);
    const names = buildSectionTree(doc, { fileName: "Past chats.md" }).sections.map((s) =>
      s.path.at(-1),
    );
    expect(names).toEqual(["Past chats", ASK_SECTION, ...headings]);
  });

  it("escapes a table or list that would still swallow the next heading", () => {
    const x = q("x");
    x.haystack_sessions[1] = [
      { role: "assistant", content: "1. Step\n\n    ```\n    code\n\n| a | b |\n| --- | --- |" },
    ];
    const { doc, headings } = docOf(x);
    const names = buildSectionTree(doc, { fileName: "Past chats.md" }).sections.map((s) =>
      s.path.at(-1),
    );
    expect(names).toEqual(["Past chats", ASK_SECTION, ...headings]);
  });
});

describe("fullHistoryPrompt", () => {
  it("keeps the evidence flag out of the history", () => {
    const x = q("x");
    x.haystack_sessions[0] = [{ role: "user", content: "I graduated.", has_answer: true }];
    expect(fullHistoryPrompt(x)).not.toContain("has_answer");
    expect(fullHistoryPrompt(x)).toMatch(
      /Current Date: 2023\/05\/30 \(Tue\) 23:40\nQuestion: .*\nAnswer:$/,
    );
  });
});

describe("sample", () => {
  it("takes the same questions of each kind every time, abstention apart", () => {
    const all = ["a", "b", "c", "d_abs", "e_abs"].map((id) => q(id));
    const one = sample(all, 1);
    expect(one.map(kindOf).sort()).toEqual(["abstention", "single-session-user"]);
    expect(sample([...all].reverse(), 1).map((x) => x.question_id)).toEqual(
      one.map((x) => x.question_id),
    );
  });
});

describe("checkPrompt", () => {
  it("uses the abstention check for _abs questions and the type's own otherwise", () => {
    expect(checkPrompt("temporal-reasoning", "Q", "A", "R", true)).toMatch(/unanswerable question/);
    expect(checkPrompt("temporal-reasoning", "Q", "A", "R", false)).toMatch(/off-by-one/);
    expect(checkPrompt("knowledge-update", "Q", "A", "R", false)).toMatch(/updated answer/);
    expect(checkPrompt("multi-session", "Q", "A", "R", false)).toContain(
      "Question: Q\n\nCorrect Answer: A\n\nModel Response: R",
    );
    expect(isYes("Yes.")).toBe(true);
    expect(isYes("no")).toBe(false);
  });
});

describe("majority", () => {
  it("counts an answer right when most grades say yes", () => {
    expect(majority(["Yes", "no", "yes."])).toBe(true);
    expect(majority(["Yes", "No", "no"])).toBe(false);
  });
});
