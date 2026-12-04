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
    // Every pop-up floats by one rule, MapPopover's (layout/map-popover.ts).
    expect(rule(".map .map-pop")).toMatch(/position:\s*absolute/);
    expect(rule(".map-acts")).toMatch(/display:\s*none/);
  });

  it("shows on a choice while hovered or picked, never on a section", () => {
    for (const sel of [".map-option:hover > .map-acts", ".map-option.selected > .map-acts"])
      expect(css).toContain(sel);
    // A section's Execute and Fact-check float above it only once clicked, in their own bar.
    expect(css).not.toMatch(/\.map-box[^,{]*\.map-acts/);
  });

  it("floats a task's Execute and Done by it, with room between", () => {
    // Above, clear of the box, when it can't go beside (MapPopover).
    expect(rule(".map .map-pop.above")).toMatch(/bottom:\s*calc\(100% \+ \d+px\)/);
    expect(rule(".map .map-pop.beside")).toMatch(/left:\s*calc\(100% \+ var\(--pop-gap/);
    // Shown on hover, as a choice's Keep · Drop is, and kept up once clicked.
    expect(css).toMatch(/\.map-box\.has-tools:hover > \.map-box-tools/);
    expect(css).toMatch(/\.map-box\.tools-on > \.map-box-tools/);
  });
});
