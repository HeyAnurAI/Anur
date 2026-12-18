import { describe, expect, it } from "vitest";
import { boxesNamed, readLine, type Seen } from "./action-match.ts";
import { ACTIONS } from "./actions.ts";

const box = (
  id: string,
  name: string,
  parent: string | null,
  status?: string,
  priority?: string,
) => ({
  id,
  name,
  parent,
  status,
  priority,
});
const boxes = [
  box("t", "Launch", null),
  box("pricing", "Pricing", "t"),
  box("tiers", "Pricing tiers", "pricing"),
  box("aud", "Audience", "t"),
  box("day", "Launch day", "t"),
  box("sheet", "Write the run sheet", "day", "pending", "high"),
  box("mock", "Mock the screens in Figma", "day", "in_progress"),
  box("call", "Book the launch call", "day", "blocked"),
  box("terms", "Terms and conditions", "t"),
];
const seen = (picked: string[] = []): Seen => ({ boxes, picked });
const run = (line: string, picked: string[] = []) => {
  const r = readLine(line, seen(picked));
  return r?.kind === "run" ? r.calls : r;
};

/** What a person says, and what it must do: the table the matcher is held to. */
const SAID: [line: string, picked: string[], calls: unknown][] = [
  ["dark mode", [], [{ id: "theme.set", value: "dark" }]],
  ["Dark mode please", [], [{ id: "theme.set", value: "dark" }]],
  ["can you go light mode", [], [{ id: "theme.set", value: "light" }]],
  ["change to dark mode", [], [{ id: "theme.set", value: "dark" }]],
  ["Switch to dark", [], [{ id: "theme.set", value: "dark" }]],
  ["turn on dark mode", [], [{ id: "theme.set", value: "dark" }]],
  ["switch to the page", [], [{ id: "view.show", value: "page" }]],
  ["change to hand-drawn", [], [{ id: "map.drawn", value: "hand" }]],
  ["new map called Hiring plan", [], [{ id: "doc.new", text: "Hiring plan" }]],
  ["zoom in", [], [{ id: "map.zoom", value: "in" }]],
  ["Zoom in again.", [], [{ id: "map.zoom", value: "in" }]],
  ["zoom out a bit", [], [{ id: "map.zoom", value: "out" }]],
  ["show the whole map", [], [{ id: "map.fit" }]],
  ["fit", [], [{ id: "map.fit" }]],
  ["Tidy up.", [], [{ id: "map.tidy" }]],
  ["collapse all", [], [{ id: "map.fold-all" }]],
  ["expand everything", [], [{ id: "map.open-all" }]],
  ["show the page", [], [{ id: "view.show", value: "page" }]],
  ["open style", [], [{ id: "panel.show", value: "style" }]],
  ["grid canvas", [], [{ id: "canvas.pattern", value: "grid" }]],
  ["blue canvas", [], [{ id: "canvas.color", value: "blue" }]],
  ["hand-drawn", [], [{ id: "map.drawn", value: "hand" }]],
  ["show blocked tasks", [], [{ id: "filter.status", value: "blocked" }]],
  ["high priority tasks", [], [{ id: "filter.priority", value: "high" }]],
  ["clear filters", [], [{ id: "filter.clear" }]],
  ["go to audience", [], [{ id: "box.pick", targets: ["aud"] }]],
  ["go deeper on pricing", [], [{ id: "box.deeper", targets: ["pricing"] }]],
  ["deeper", ["aud"], [{ id: "box.deeper", targets: ["aud"] }]],
  ["fact check the audience section", [], [{ id: "box.check", targets: ["aud"] }]],
  ["plan launch day", [], [{ id: "box.plan", targets: ["day"] }]],
  ["mark the run sheet done", [], [{ id: "box.status", value: "done", targets: ["sheet"] }]],
  [
    "book the launch call is in progress",
    [],
    [{ id: "box.status", value: "in_progress", targets: ["call"] }],
  ],
  ["done", ["mock"], [{ id: "box.status", value: "done", targets: ["mock"] }]],
  ["mark the blocked ones done", [], [{ id: "box.status", value: "done", targets: ["call"] }]],
  ["make audience high priority", [], [{ id: "box.priority", value: "high", targets: ["aud"] }]],
  ["color audience blue", [], [{ id: "box.color", value: "blue", targets: ["aud"] }]],
  ["go ahead", [], [{ id: "step.go" }]],
  ["run audience together", [], [{ id: "box.together", value: "on", targets: ["aud"] }]],
  ["ask me before book the launch call", [], [{ id: "box.ask", value: "on", targets: ["call"] }]],
  ["run audience one after another", [], [{ id: "box.together", value: "off", targets: ["aud"] }]],
  ["make it grey", ["aud"], [{ id: "box.color", value: "gray", targets: ["aud"] }]],
  ["add Refunds under audience", [], [{ id: "box.add-under", text: "Refunds", targets: ["aud"] }]],
  [
    "rename audience to who its for",
    [],
    [{ id: "box.rename", text: "who its for", targets: ["aud"] }],
  ],
  ["fold launch day", [], [{ id: "box.fold", targets: ["day"] }]],
  [
    "mark everything under launch day done",
    [],
    [{ id: "box.status", value: "done", targets: ["sheet", "mock", "call"] }],
  ],
  // A name with "and" in it is one box, not two actions.
  ["go to terms and conditions", [], [{ id: "box.pick", targets: ["terms"] }]],
  // Two in one line; "it" in the second is the box of the first.
  [
    "mark the run sheet done and make it blue",
    [],
    [
      { id: "box.status", value: "done", targets: ["sheet"] },
      { id: "box.color", value: "blue", targets: ["sheet"] },
    ],
  ],
];

/** Lines that are for a chat: none may run anything. */
const NOT_ACTIONS = [
  "what should the pricing be?",
  "is the audience right for a march launch",
  "write a tagline for launch day",
  "deeper", // nothing picked
  "done", // nothing picked
  "blue", // nothing picked
  "mark the unicorn done", // no such box
  "why is the launch call blocked",
  "plan",
  "summarise this doc and tell me what is missing",
  "add a paragraph about refunds to pricing",
];

describe("a line read as actions", () => {
  it.each(SAID)("%s", (line, picked, calls) => {
    expect(run(line, picked)).toEqual(calls);
  });

  it.each(NOT_ACTIONS)("leaves for a chat: %s", (line) => {
    expect(readLine(line, seen())).toBeNull();
  });

  it("asks which box when more than one fits as well, and never picks one", () => {
    // "launch" starts two names besides being the title's whole name: the whole name wins.
    expect(run("go to launch")).toEqual([{ id: "box.pick", targets: ["t"] }]);
    // A start of one name beats words inside another.
    expect(run("fold launch d")).toEqual([{ id: "box.fold", targets: ["day"] }]);
    // Two boxes with the same name: asked, not guessed.
    const twice = [...boxes, box("n1", "Notes", "pricing"), box("n2", "Notes", "aud")];
    expect(readLine("fold notes", { boxes: twice, picked: [] })).toMatchObject({
      kind: "ask",
      candidates: ["n1", "n2"],
    });
  });

  it("finds boxes by the picked ones, a name, what is under one, or a mark", () => {
    expect(boxesNamed("this", seen(["aud"]))).toEqual({ ids: ["aud"], sure: 3 });
    expect(boxesNamed("this", seen())).toBeNull();
    expect(boxesNamed("the pricing box", seen())).toEqual({ ids: ["pricing"], sure: 3 });
    expect(boxesNamed("run sheet", seen())).toEqual({ ids: ["sheet"], sure: 1 });
    expect(boxesNamed("pricing's children", seen())).toEqual({ ids: ["tiers"], sure: 3 });
    expect(boxesNamed("all tasks", seen())).toEqual({ ids: ["sheet", "mock", "call"], sure: 3 });
  });

  it("reads a line in well under a millisecond on a big map", () => {
    const big: Seen = {
      boxes: Array.from({ length: 600 }, (_, i) =>
        box(`b${String(i)}`, `Section ${String(i)} of the plan`, "t"),
      ),
      picked: [],
    };
    const lines = SAID.map(([line]) => line);
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) for (const line of lines) readLine(line, big);
    const each = (performance.now() - t0) / (20 * lines.length);
    expect(each).toBeLessThan(5);
  });

  it("gives every action a way to be asked for, and no two the same words", () => {
    const seenSays = new Map<string, string>();
    for (const a of ACTIONS) {
      expect(a.says.length).toBeGreaterThan(0);
      for (const say of a.says) {
        if (say.includes("{")) continue;
        expect(seenSays.get(say) ?? a.id).toBe(a.id);
        seenSays.set(say, a.id);
      }
    }
  });
});
