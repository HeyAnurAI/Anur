import { describe, expect, it } from "vitest";
import { readAnswer, scriptPrompt } from "../../../../../plugins/video/src/propose.ts";
import { catalogue, checkScene, KINDS } from "../../../../../plugins/video/src/scenes.ts";

const kind = (name: string) => {
  const k = KINDS.find((x) => x.kind === name);
  if (!k) throw new Error(`no kind ${name}`);
  return k;
};

describe("the video's scene kinds", () => {
  it("takes a scene that fits its kind", () => {
    expect(
      checkScene(kind("flow"), {
        kind: "flow",
        steps: ["Trial", "Add card", "Invite team"],
        key: 2,
        note: "price changes here",
      }),
    ).toBeNull();
    // A note is optional; a drawn case is a flag.
    expect(checkScene(kind("flow"), { kind: "flow", steps: ["A", "B", "C"], key: 0 })).toBeNull();
    expect(
      checkScene(kind("case"), {
        kind: "case",
        name: "Maya's team",
        items: [{ name: "Maya", on: true }, { name: "Sam" }, { name: "Ana" }],
        on: "edits",
        off: "views",
        result: "1 seat",
        drawn: true,
      }),
    ).toBeNull();
  });

  it("says what's wrong in words the agent can act on", () => {
    // Too long to fit on screen.
    expect(
      checkScene(kind("myth"), { kind: "myth", belief: "x".repeat(33), truth: "Only editors do" }),
    ).toBe('"belief" is 33 characters; it fits 32.');
    // A step that isn't there.
    expect(checkScene(kind("flow"), { kind: "flow", steps: ["A", "B", "C"], key: 3 })).toMatch(
      /"key" must be the position of one of "steps"/,
    );
    // Too few, a missing group, and the wrong kind of value.
    expect(checkScene(kind("parts"), { kind: "parts", whole: "Billing", parts: ["One"] })).toBe(
      '"parts" must list 2 to 4.',
    );
    expect(checkScene(kind("versus"), { kind: "versus", verdict: "grows" })).toBe(
      '"a" is missing.',
    );
    expect(
      checkScene(kind("chain"), { kind: "chain", links: [{ name: "Team" }, { name: "Seats" }] }),
    ).toBe('"links[0].change" must be text.');
  });

  it("tells the agent every kind, only in the question a video asks", () => {
    const list = catalogue();
    for (const k of KINDS) expect(list).toContain(`${k.kind}: `);
    expect(list.split("\n")).toHaveLength(10);
    const prompt = scriptPrompt({ page: "Billing.md", text: "Seats cost $8.", seconds: 15 });
    expect(prompt).toContain("15-second video");
    expect(prompt).toContain("At most 38 spoken words");
    expect(prompt).toContain(list);
    expect(prompt).not.toContain("was refused");
    const again = scriptPrompt({
      page: "Billing.md",
      text: "Seats cost $8.",
      seconds: 15,
      problems: ['Beat "b1" has no scene.'],
    });
    expect(again).toContain('Your last script was refused. Fix these:\n- Beat "b1" has no scene.');
  });

  it("reads the JSON out of an agent's answer, or nothing", () => {
    expect(readAnswer('Here you go:\n```json\n{"version":1}\n```\n')).toEqual({ version: 1 });
    expect(readAnswer("I can't do that.")).toBeNull();
    expect(readAnswer('{"version":')).toBeNull();
    expect(readAnswer(null)).toBeNull();
  });
});

describe("the person's own instructions", () => {
  it("go to the agent with the question, cut to what is sent, and only when written", () => {
    const base = { page: "Billing.md", text: "Seats cost $8.", seconds: 15 };
    expect(scriptPrompt(base)).not.toContain("The person asks this of every video");
    expect(scriptPrompt({ ...base, style: "   " })).not.toContain("The person asks this");
    const prompt = scriptPrompt({ ...base, style: "Start with the mistake. No jargon." });
    expect(prompt).toContain(
      "The person asks this of every video; follow it where the rules above allow:\nStart with the mistake. No jargon.\n",
    );
    // Before the document, so a long doc never pushes it out.
    expect(prompt.indexOf("Start with the mistake")).toBeLessThan(prompt.indexOf("Document ("));
    expect(scriptPrompt({ ...base, style: "x".repeat(900) })).toContain(`${"x".repeat(600)}\n`);
    expect(scriptPrompt({ ...base, style: "x".repeat(900) })).not.toContain("x".repeat(601));
  });
});

describe("what a video costs", () => {
  it("grows with the doc and with the length, to the nearest 500 tokens", async () => {
    const { estimateTokens, MAX_DOC_CHARS } =
      await import("../../../../../plugins/video/src/propose.ts");
    const short = estimateTokens(1_000, 15);
    expect(short % 500).toBe(0);
    expect(estimateTokens(40_000, 15)).toBeGreaterThan(short + 9_000);
    expect(estimateTokens(40_000, 180)).toBeGreaterThan(estimateTokens(40_000, 15) + 4_000);
    // Past what is sent, a longer doc costs no more.
    expect(estimateTokens(MAX_DOC_CHARS * 3, 60)).toBe(estimateTokens(MAX_DOC_CHARS, 60));
  });
});
