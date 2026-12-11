import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { ownPage } from "./own-page.ts";

const DOC = `# Launch Plan

## Product

What we ship.

### Onboarding

Sign-up first.

#### Sign-up flow

### Pricing

## Sales

### Pilots
`;

const tree = (t: string) => buildSectionTree(t, { fileName: "Launch Plan.md" });
const at = (t: string, name: string) => tree(t).sections.findIndex((s) => s.path.at(-1) === name);
const move = (t: string, box: string, name = box) => ownPage(t, tree(t), at(t, box), name);

describe("ownPage", () => {
  it("leaves the heading with a link, and the next box where it was", () => {
    const r = move(DOC, "Product");
    if ("refused" in r) throw new Error(r.refused);
    const after = DOC.slice(0, r.edit.from) + r.edit.insert + DOC.slice(r.edit.to);
    expect(after).toBe(`# Launch Plan

## Product

[[Product]]

## Sales

### Pilots
`);
  });

  it("raises every box a level, its own text first, for under the new title", () => {
    const r = move(DOC, "Product");
    if ("refused" in r) throw new Error(r.refused);
    expect(r.body).toBe(`What we ship.

## Onboarding

Sign-up first.

### Sign-up flow

## Pricing
`);
    // The new doc reads as the branch did: Onboarding under the title, Sign-up flow under it.
    const made = tree(`# Product\n\n${r.body}`);
    expect(made.sections.map((s) => s.path.join(" › "))).toEqual([
      "Product",
      "Product › Onboarding",
      "Product › Onboarding › Sign-up flow",
      "Product › Pricing",
    ]);
  });

  it("links to the name it is given, as when Product.md is taken", () => {
    const r = move(DOC, "Sales", "Sales 2");
    if ("refused" in r) throw new Error(r.refused);
    expect(DOC.slice(0, r.edit.from) + r.edit.insert + DOC.slice(r.edit.to)).toMatch(
      /## Sales\n\n\[\[Sales 2\]\]\n$/,
    );
  });

  it("refuses the title, and a box with nothing under it", () => {
    expect(ownPage(DOC, tree(DOC), 0, "x")).toEqual({
      refused: "The title is the whole doc already",
    });
    expect(move(DOC, "Pricing")).toEqual({ refused: "Nothing is under it to move" });
  });
});
