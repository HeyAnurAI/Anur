import { describe, expect, it } from "vitest";
import { choicesIn } from "./choices.ts";
import { normalise } from "./edges.ts";
import { categoryOf } from "./tasks.ts";

const N = 200_000;

describe("text made to be slow to read", () => {
  const cases: Record<string, () => unknown> = {
    "a choices heading of spaces": () => choicesIn(`choices${" ".repeat(N)}x`),
    "a choice of tabs": () => choicesIn(`Choices:\n* a${"\t".repeat(N)}x`),
    "a route of open braces": () => normalise("${{".repeat(N / 3)),
    "a line of requires": () => categoryOf("a.ts", `const ${"require(".repeat(N / 8)}`),
  };
  it.each(Object.entries(cases))("%s is read at once", (_, run) => {
    const from = performance.now();
    run();
    expect(performance.now() - from).toBeLessThan(1000);
  });
});

describe("a line that brings in sign-in", () => {
  it("is told from one that doesn't", () => {
    expect(categoryOf("a.ts", 'import x from "./auth.ts";')).toBe("auth");
    expect(categoryOf("a.ts", 'const a = require("b"), c = require("jwt");')).toBe("auth");
    expect(categoryOf("a.ts", "const token = 1;")).toBe("other");
  });
});
