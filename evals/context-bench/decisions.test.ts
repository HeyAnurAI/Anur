import { describe, expect, it } from "vitest";
import { Decisions } from "./decisions.ts";

const paths = new Map([
  ["Launch plan", ["Launch plan"]],
  ["Pricing", ["Launch plan", "Pricing"]],
  ["Users", ["Launch plan", "Users"]],
]);
const said = ["Price is ₹749 a month, not ₹999."];

describe("decisions kept as the app keeps them", () => {
  it("reaches other sections from the next turn once it settles", () => {
    const d = new Decisions(paths);
    const answer = d.note(
      { section: "Pricing", turn: 5, said },
      { quote: "Price is ₹749 a month", decision: "Price is ₹749 a month.", confidence: 0.8 },
    );
    expect(answer).toEqual({ text: expect.stringContaining("Recorded as decided") as string });
    expect(d.keptFor("Users", 5)).toEqual([]);
    const [kept] = d.keptFor("Users", 6);
    expect(kept).toMatchObject({ claim: "Price is ₹749 a month.", section: "Pricing", reach: 2 });
    expect(d.keptFor("Pricing", 6)[0]?.reach).toBe(0);
  });

  it("keeps one it isn't sure of, or the person never typed, from reaching", () => {
    const d = new Decisions(paths);
    d.note(
      { section: "Pricing", turn: 5, said },
      { quote: "Price is ₹749 a month", decision: "Price is ₹749 a month.", confidence: 0.5 },
    );
    const refused = d.note(
      { section: "Pricing", turn: 5, said },
      { quote: "Price is ₹849", decision: "Price is ₹849 a month.", confidence: 0.9 },
    );
    expect(refused).toHaveProperty("error");
    expect(d.all).toHaveLength(1);
    expect(d.keptFor("Users", 6)).toEqual([]);
  });

  it("keeps one scoped to its section there, unless the words don't say so", () => {
    const d = new Decisions(paths);
    const words = ["Just this section: price is ₹749 a month."];
    d.note(
      { section: "Pricing", turn: 5, said: words },
      {
        quote: "Just this section: price is ₹749 a month.",
        decision: "Price is ₹749 a month.",
        confidence: 0.8,
        scope: "section",
      },
    );
    d.note(
      { section: "Pricing", turn: 5, said },
      {
        quote: "Price is ₹749 a month",
        decision: "Price is ₹749, not ₹999.",
        confidence: 0.8,
        scope: "section",
      },
    );
    expect(d.all.map((x) => x.scope)).toEqual(["section", "doc"]);
    expect(d.keptFor("Users", 6).map((x) => x.claim)).toEqual(["Price is ₹749, not ₹999."]);
    expect(d.keptFor("Pricing", 6)).toHaveLength(2);
  });

  it("replaces the person's decision when they change it, from the next turn", () => {
    const d = new Decisions(paths);
    d.note(
      { section: "Pricing", turn: 5, said },
      { quote: "Price is ₹749 a month", decision: "Price is ₹749 a month.", confidence: 0.8 },
    );
    const changed = d.note(
      { section: "Pricing", turn: 100, said: [...said, "The price is now ₹849 a month."] },
      {
        quote: "The price is now ₹849 a month.",
        decision: "Price is ₹849 a month.",
        against: "Price is ₹749 a month.",
        confidence: 0.85,
      },
    );
    expect(changed).toEqual({ text: expect.stringContaining("in place of") as string });
    expect(d.keptFor("Users", 100).map((k) => k.claim)).toEqual(["Price is ₹749 a month."]);
    expect(d.keptFor("Users", 101).map((k) => [k.claim, k.disputed ?? null])).toEqual([
      ["Price is ₹849 a month.", null],
    ]);
  });
});
