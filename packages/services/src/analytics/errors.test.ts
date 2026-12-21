import { describe, expect, it } from "vitest";
import { errorEvent, errorLimit, framesOf, scrub } from "./errors.ts";

describe("scrub", () => {
  it("takes out paths, quoted text and emails, keeping Anur's own code", () => {
    expect(
      scrub(`ENOENT: no such file, open '/Users/ada/Docs/Secret plan.md' for ada@example.com`),
    ).toBe(`ENOENT: no such file, open "…" for <email>`);
    expect(scrub("at read (/Users/ada/Library/x.js:1:2)")).toBe("at read (<path>:1:2)");
    expect(
      scrub("at go (/Applications/Anur.app/Contents/Resources/app.asar/out/main/index.js:9:3)"),
    ).toBe("at go (/Applications/Anur.app/Contents/Resources/app.asar/out/main/index.js:9:3)");
    expect(scrub("at go (file:///Users/ada/x/app.asar/out/renderer/a.js:1:1)")).toBe(
      "at go (app.asar/out/renderer/a.js:1:1)",
    );
    expect(scrub('Cannot read "Plan for Q3" of null')).toBe('Cannot read "…" of null');
  });
});

describe("errorEvent", () => {
  it("names the error's kind and keeps a scrubbed message and stack", () => {
    const e = new TypeError("bad '/Users/ada/a.md'");
    e.stack = "TypeError: bad '/Users/ada/a.md'\n    at f (/Users/ada/x.js:1:2)";
    expect(errorEvent(e, "main")).toEqual({
      type: "TypeError",
      message: 'bad "…"',
      stack: 'TypeError: bad "…"\n    at f (<path>:1:2)',
      where: "main",
    });
    expect(errorEvent("plain", "web")).toEqual({ type: "string", message: "plain", where: "web" });
  });
});

describe("errorLimit", () => {
  it("lets the same error through 3 times, and 30 in all", () => {
    const allow = errorLimit();
    const e = (m: string) => ({ type: "E", message: m, where: "web" as const });
    expect([1, 2, 3, 4].map(() => allow(e("x")))).toEqual([true, true, true, false]);
    const rest = Array.from({ length: 40 }, (_, i) => allow(e(String(i))));
    expect(rest.filter(Boolean)).toHaveLength(27);
  });
});

describe("framesOf", () => {
  it("reads V8 stack lines into frames, innermost last", () => {
    expect(
      framesOf(
        "Error: x\n    at inner (app.asar/out/main/a.js:3:4)\n    at app.asar/out/main/b.js:5:6",
      ),
    ).toEqual([
      {
        platform: "web:javascript",
        function: "?",
        filename: "app.asar/out/main/b.js",
        lineno: 5,
        colno: 6,
        in_app: true,
      },
      {
        platform: "web:javascript",
        function: "inner",
        filename: "app.asar/out/main/a.js",
        lineno: 3,
        colno: 4,
        in_app: true,
      },
    ]);
  });
});

describe("text made to be slow to read", () => {
  it("is scrubbed and split at once", () => {
    const from = performance.now();
    scrub("+".repeat(200_000));
    framesOf(`E\n at ${"a (a".repeat(50_000)}`);
    expect(performance.now() - from).toBeLessThan(1000);
  });

  it("leaves no part of an address behind, however two are joined", () => {
    expect(scrub("to a.b+c@d.com, or a@b.co+d@e.fr")).toBe("to <email>, or <email>@e.fr");
  });
});
