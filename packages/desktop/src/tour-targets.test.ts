import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ACTION_NAME } from "./renderer/src/layout/name-command.ts";
import { TOUR } from "./renderer/src/layout/tour.ts";

/**
 * The tour drifts when the thing a tip points at is renamed or removed and nothing
 * fails. This reads the app's own code: every class and label a tip's selectors
 * name must still be written somewhere in what draws the window.
 */
describe("every tip still points at something the app draws", () => {
  const SRC = path.join(import.meta.dirname, "renderer/src");
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? e.name === "node_modules"
          ? []
          : files(path.join(dir, e.name))
        : /\.tsx$/.test(e.name)
          ? [path.join(dir, e.name)]
          : [],
    );
  // The Mac app's window, and the web map, which shows the same tips in its own page.
  const code = [...files(SRC), ...files(path.join(import.meta.dirname, "../../web/src"))]
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  const drawn = (word: string) => new RegExp(`(^|[^\\w-])${word}([^\\w-]|$)`, "m").test(code);

  for (const tip of TOUR) {
    const selectors = [
      ...tip.targets,
      ...(tip.near ? [tip.near] : []),
      ...(tip.otherwise?.targets ?? []),
    ];
    it(`"${tip.title}"`, () => {
      for (const selector of selectors) {
        for (const [, cls] of selector.matchAll(/\.([a-z][\w-]*)/g))
          expect(
            drawn(cls ?? ""),
            `The tip "${tip.title}" points at .${cls ?? ""} (${selector}), which the app no longer draws. Update layout/tour.ts.`,
          ).toBe(true);
        for (const [, attr, value] of selector.matchAll(/\[([\w-]+)="([^"]+)"\]/g))
          expect(
            code.includes(`${attr ?? ""}="${value ?? ""}"`),
            `The tip "${tip.title}" points at ${attr ?? ""}="${value ?? ""}" (${selector}), which the app no longer draws. Update layout/tour.ts.`,
          ).toBe(true);
      }
    });
  }

  it("the tip about the actions names each of them as the app does", () => {
    const tip = TOUR.find((t) => t.id === "actions");
    for (const name of Object.values(ACTION_NAME)) expect(tip?.text).toContain(name);
  });
});
