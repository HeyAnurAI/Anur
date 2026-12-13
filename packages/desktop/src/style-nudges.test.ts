// Marks beside text are centred, never nudged by pixels: a nudge holds for one font size only,
// and the owner chip's mark sat low once its size changed (2026-12-13). In a row, the row centres
// them; in flowing text, they are centred on their line's height, 1lh (docs/patterns.md › Styles).
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("./renderer/src/", import.meta.url);
function files(dir: URL): URL[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? files(new URL(`${e.name}/`, dir))
      : /\.(css|ts|tsx)$/.test(e.name) && !e.name.includes(".test.")
        ? [new URL(e.name, dir)]
        : [],
  );
}
const sources = files(root).map((f) => ({
  name: f.pathname.slice(root.pathname.length),
  text: readFileSync(f, "utf8"),
}));

describe("marks beside text", () => {
  it("are never nudged by pixels", () => {
    const found = sources.flatMap(({ name, text }) =>
      [...text.matchAll(/vertical-?align"?:\s*"?(-?\d+(?:\.\d+)?px)/gi)].map(
        (m) => `${name}: ${m[1] ?? ""}`,
      ),
    );
    expect(found).toEqual([]);
  });
});
