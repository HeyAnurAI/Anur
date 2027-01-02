// Not in the root vitest projects: run with npx vitest run --config <empty config> --root evals.
import { describe, expect, it } from "vitest";
import { aliasNote, gotModel, HAIKU, isAlias, shownAs, SONNET, listedAs } from "./models.ts";

describe("the benchmarks' models", () => {
  it("are asked for by full name, never by alias", () => {
    expect(isAlias(SONNET)).toBe(false);
    expect(isAlias(HAIKU)).toBe(false);
  });

  it("tells an alias from a full name", () => {
    for (const alias of ["sonnet", "haiku", "opus", "fable"]) expect(isAlias(alias)).toBe(true);
    for (const full of ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-6"])
      expect(isAlias(full)).toBe(false);
  });

  it("knows the name Claude Code shows for a full name", () => {
    expect(shownAs("claude-haiku-5-5")).toBe("Haiku 5.5");
    expect(shownAs("claude-sonnet-5-6")).toBe("Sonnet 5.6");
    expect(shownAs("sonnet")).toBeNull();
  });

  it("takes the family's alias as the model asked for only while it shows the same version", () => {
    // Asked by full name, answered by full name.
    expect(gotModel("claude-sonnet-5-5", "claude-sonnet-5-5", "Sonnet 5.5")).toBe(true);
    // The family's newest comes back as its alias (seen 2026-12-31 for Haiku 5.5).
    expect(gotModel("claude-haiku-5-5", "haiku", "Haiku 5.5 · Fastest for quick answers")).toBe(
      true,
    );
    // The alias has moved on: not the model asked for.
    expect(gotModel("claude-sonnet-5-5", "sonnet", "Sonnet 5.6 · Most efficient")).toBe(false);
    expect(gotModel("claude-haiku-5-5", "haiku", "Haiku 5.50")).toBe(false);
    // An alias asked for is taken as it comes.
    expect(gotModel("sonnet", "sonnet", "Sonnet 5.6")).toBe(true);
    expect(gotModel("sonnet", "haiku", "Haiku 5.5")).toBe(false);
  });

  it("says what an alias stood for, and nothing for a full name", () => {
    expect(aliasNote("sonnet", "Sonnet 5.6")).toContain("today it is Sonnet 5.6");
    expect(aliasNote(SONNET, "Sonnet 5.5")).toBe("");
  });
});

describe("asking for a model by its full name", () => {
  const offered = [
    { value: "default", name: "Default (recommended)" },
    { value: "haiku", name: "Haiku 5.5" },
    { value: "sonnet", name: "Sonnet 5.6" },
    { value: "claude-sonnet-5-5", name: "Sonnet 5.5" },
    { value: "claude-sonnet-5", name: "Sonnet 5" },
  ];

  it("takes the name where it's listed, or the alias that is that version today", () => {
    expect(listedAs("claude-sonnet-5-5", offered)).toBe("claude-sonnet-5-5");
    expect(listedAs("claude-haiku-5-5", offered)).toBe("haiku");
    expect(listedAs("sonnet", offered)).toBe("sonnet");
  });

  it("takes no other version", () => {
    expect(listedAs("claude-haiku-5-4", offered)).toBeNull();
    expect(listedAs("claude-sonnet-5-7", offered)).toBeNull();
  });
});
