import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync(new URL("./renderer/src/styles/map-shape.css", import.meta.url), "utf8");

// The title's box is filled with the ink: a name typed in the ink too vanished as soon as it
// wasn't selected (2026-12-13).
test("the title's name keeps its colour while it is typed", () => {
  const rule = (box: string) => {
    const at = css.replace(/\s+/g, " ").split(`${box} :is(.map-box-name, .map-rename`)[1];
    return at?.slice(0, at.indexOf("}"));
  };
  expect(rule(".map-box.title")).toContain(" color: var(--sheet); caret-color: var(--sheet);");
  expect(rule(".map-box.title.tinted")).toContain(" color: var(--ink); caret-color: var(--ink);");
});
