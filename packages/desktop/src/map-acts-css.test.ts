// 30.32: Use and Explore on a choice, Execute and Skip on a step, in a toolbar
// on its edge. Showing it must never resize the box, or the map would shift
// under the pointer as it moves.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the toolbar on a box", () => {
  const css = readFileSync(new URL("./renderer/src/app.css", import.meta.url), "utf8");
  const rule = (sel: string) =>
    // The rule for exactly `sel`, at a line's start: not one that ends with it.
    new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(
      css,
    )?.[1] ?? "";

  it("floats on the box's edge, so showing it never grows the box", () => {
    expect(rule(".map-acts")).toMatch(/position:\s*absolute/);
    expect(rule(".map-acts")).toMatch(/display:\s*none/);
  });

  it("shows on a choice while hovered or picked, never on a section", () => {
    for (const sel of [".map-option:hover > .map-acts", ".map-option.selected > .map-acts"])
      expect(css).toContain(sel);
    // A section's Execute and Fact-check float above it only once clicked, in their own bar.
    expect(css).not.toMatch(/\.map-box[^,{]*\.map-acts/);
  });

  it("floats a clicked section's Execute and Fact-check above it, with room between", () => {
    const tools = rule(".map-box-tools");
    expect(tools).toMatch(/position:\s*absolute/);
    expect(tools).toMatch(/bottom:\s*100%/);
    expect(tools).toMatch(/margin-bottom:\s*\d+px/);
    // Shown by a click, never by hover.
    expect(css).not.toMatch(/:hover[^,{]*\.map-box-tools/);
  });
});
