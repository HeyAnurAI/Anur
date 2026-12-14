// The lines between boxes are as thick as map-lines.ts works out where they meet
// a proposed edit's underline from.
import { describe, expect, it } from "vitest";
import { appCssText } from "./app-css-text.ts";
import { LINE_W } from "./renderer/src/layout/map-lines.ts";

describe("the map's lines", () => {
  const css = appCssText();
  const rule = (sel: string) =>
    new RegExp(`(?:^|\\n)${sel.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("draws the lines between boxes as thick as map-lines.ts reckons", () => {
    expect(rule(".map-edge")).toContain(`stroke-width: ${String(LINE_W)};`);
  });
});
