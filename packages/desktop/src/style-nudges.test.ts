// Marks beside text are centred by their row (inline-flex, align-items: center), never nudged
// down a few pixels: a nudge holds for one font size only, and the owner chip's mark sat low
// once its size changed (2026-12-13). A person's mark has one style, `.map-owner`.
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

/** Nudges made before this rule; each goes when its place is next touched. Never add to it. */
const OLD_NUDGES = [
  "styles/settings.css: -2px",
  "styles/chat.css: -3px",
  "styles/chat.css: -1px",
  "styles/chat.css: -1px",
  "editor/live-preview/style.ts: -1px",
];

describe("marks beside text", () => {
  it("are never nudged by pixels", () => {
    const found = sources.flatMap(({ name, text }) =>
      [...text.matchAll(/vertical-?align"?:\s*"?(-\d+(?:\.\d+)?px)/gi)].map(
        (m) => `${name}: ${m[1] ?? ""}`,
      ),
    );
    expect(found.sort()).toEqual([...OLD_NUDGES].sort());
  });
});
