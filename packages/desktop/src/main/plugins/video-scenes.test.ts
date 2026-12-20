import { describe, expect, it } from "vitest";
import { readAnswer, scriptPrompt } from "../../../../../plugins/video/src/propose.ts";
import {
  catalogue,
  checkPicture,
  checkScene,
  checkScreen,
  KINDS,
  registerKinds,
} from "../../../../../plugins/video/src/scenes.ts";
import {
  checkScript,
  clearSceneKinds,
  mostlyCards,
} from "../../../../../plugins/video/src/script.ts";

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
    // The two that stay come first, then the ten cards.
    expect(list.split("\n")).toHaveLength(12);
    expect(list.startsWith("picture: ")).toBe(true);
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

describe("the scenes that stay", () => {
  const about = { parts: new Set(["you", "model", "air"]), chunks: 3 };

  it("takes a picture whose steps act on parts that have a place", () => {
    expect(
      checkPicture(
        {
          kind: "picture",
          steps: [
            { show: ["you", "model"] },
            { send: [{ from: "model", to: "air", what: "book the seat", lost: true }] },
            { mark: [{ on: "air", as: "ask", text: "booked, or not?" }], look: "all" },
          ],
        },
        about,
      ),
    ).toBeNull();
  });

  it("refuses a picture that names no such part, says too much, or does nothing", () => {
    const one = (step: object) => checkPicture({ kind: "picture", steps: [step] }, about);
    expect(one({ show: ["cache"] })).toMatch(/must name parts that have a col and a row/);
    expect(one({ send: [{ from: "you", to: "you", what: "hi" }] })).toMatch(/and differ/);
    expect(one({ send: [{ from: "you", to: "air", what: "x".repeat(27) }] })).toMatch(
      /at most 26 characters/,
    );
    expect(one({ mark: [{ on: "air", as: "broken" }] })).toMatch(/ok, bad or ask/);
    expect(one({})).toBe("Nothing happens in it: show, send, mark or note something.");
    // More steps than the beat has chunks.
    expect(checkPicture({ kind: "picture", steps: [{}, {}, {}, {}] }, about)).toMatch(
      /one step per chunk, 3 here/,
    );
  });

  it("takes a phone chat, and refuses what a phone can't show", () => {
    const screen = (steps: unknown) => checkScreen({ kind: "screen", steps }, about);
    expect(
      screen([
        [{ you: "Book option 2" }],
        [{ card: { title: "Option 2", rows: ["Live price"] } }, { button: "Book" }],
        [{ tap: 2 }],
      ]),
    ).toBeNull();
    expect(screen([[{ video: "x" }]])).toMatch(/one of you, agent, card, button, tap, tag/);
    expect(screen([[{ button: "x".repeat(19) }]])).toMatch(/at most 18 characters/);
    expect(screen([[], []])).toBe("Nothing happens in it: put something on the screen.");
  });

  it("cuts text that is too long to fit when told to, instead of refusing it", () => {
    const long = "Nonstop, leaves 7:05 in the morning, lands 3:30";
    const scene = () => ({
      kind: "screen",
      steps: [[{ card: { title: "Option 2", rows: [long, "a", "b", "c"] } }]],
    });
    // As asked the first time: refused, with where.
    expect(checkScreen(scene(), about)).toBe('"steps[0].card.rows" lists at most 3 lines.');
    const three = { kind: "screen", steps: [[{ card: { title: "Option 2", rows: [long] } }]] };
    expect(checkScreen(three, about)).toBe(
      '"steps[0][0].card.rows[0]" is text of at most 28 characters.'.replace("[0][0]", "[0]"),
    );
    // The second time: taken, cut at a word.
    const cut = scene();
    expect(checkScreen(cut, { ...about, clip: true })).toBeNull();
    expect(cut.steps[0]?.[0]?.card.rows).toEqual(["Nonstop, leaves 7:05 in the…", "a", "b"]);
    const sent = {
      kind: "picture",
      steps: [{ send: [{ from: "you", to: "air", what: "x".repeat(40) }] }],
    };
    expect(checkPicture(sent, { ...about, clip: true })).toBeNull();
    expect(sent.steps[0]?.send[0]?.what).toHaveLength(26);
    // A card kind's text too.
    const myth = {
      kind: "myth",
      belief: "The model is the clever part that books",
      truth: "Code books",
    };
    expect(checkScene(kind("myth"), myth, true)).toBeNull();
    expect(myth.belief).toBe("The model is the clever part…");
  });

  it("places parts on the grid, one to a cell, and counts a deck of cards", () => {
    clearSceneKinds();
    registerKinds();
    const script = (parts: object[], kinds: string[]): unknown => ({
      version: 1,
      title: "Booking",
      understanding: { idea: "i", parts, relations: [], mistaken: "m" },
      beats: kinds.map((_, i) => ({
        id: `b${String(i)}`,
        say: "One two three.",
        chunks: ["One two three."],
      })),
      scenes: Object.fromEntries(
        kinds.map((k, i) => [
          `b${String(i)}`,
          k === "picture"
            ? { kind: k, steps: [{ show: ["a", "b"] }] }
            : { kind: "myth", belief: "The model books", truth: "Code books" },
        ]),
      ),
    });
    const doc = { text: "", seconds: 60 };
    const you = { id: "a", name: "You", icon: "user", col: 0, row: 1 };
    const model = { id: "b", name: "Model", icon: "sparkles", col: 1, row: 1 };
    const placed = [you, model];
    const good = checkScript(script(placed, ["picture", "myth"]), doc);
    expect(good.ok).toBe(true);
    if (good.ok) expect(mostlyCards(good.script)).toBeNull();
    const cards = checkScript(script(placed, ["picture", "myth", "myth"]), doc);
    expect(cards.ok && mostlyCards(cards.script)).toMatch(/Only 1 of 3 beats/);
    // Two parts in one cell, a part off the grid, and a picture of parts with no place.
    const same = [you, { ...model, col: 0 }];
    expect(checkScript(script(same, ["picture"]), doc)).toMatchObject({
      ok: false,
      problems: expect.arrayContaining([
        'Part "b" sits where another part is: one part to a cell.',
      ]) as unknown,
    });
    const off = checkScript(script([you, { ...model, col: 5 }], ["myth"]), doc);
    expect(off).toMatchObject({ ok: false });
    const bare = checkScript(
      script(
        [
          { id: "a", name: "You" },
          { id: "b", name: "Model" },
        ],
        ["picture"],
      ),
      doc,
    );
    expect(bare).toMatchObject({ ok: false });
  });
});
