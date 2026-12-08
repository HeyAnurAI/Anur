// A text heading's underline and the line on to the next box are drawn as one
// line: equally thick, at the height map-lines.ts works out from that thickness.
import { describe, expect, it } from "vitest";
import { appCssText } from "./app-css-text.ts";
import { LINE_W } from "./renderer/src/layout/map-lines.ts";

describe("the map's lines", () => {
  const css = appCssText();
  const rule = (sel: string) =>
    new RegExp(`(?:^|\\n)${sel.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("draws a heading's underline as thick as the lines between boxes", () => {
    expect(rule(".map-edge")).toContain(`stroke-width: ${String(LINE_W)};`);
    expect(rule(".map .map-box.textual")).toContain(`border-bottom: ${String(LINE_W)}px solid`);
  });
});
