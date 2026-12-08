import { describe, expect, it } from "vitest";
import { latestModels, modelName, newestOfIds } from "./latest-models.ts";

const menu = [
  "Default (recommended)",
  "Opus 5.5",
  "Fable 5.2",
  "Sonnet 5.5",
  "Haiku 5.5",
  "Fable 5.1",
  "Haiku 4.5",
  "Sonnet 5",
  "Opus 5",
  "Fable 5",
  "Opus 4.8",
  "Opus 4.7",
  "Opus 4.6",
  "Sonnet 4.6",
].map((name) => ({ value: name.toLowerCase().replace(/\W+/g, "-"), name, description: null }));
const names = (cs: { name: string }[]) => cs.map((c) => c.name);

describe("the model menu", () => {
  it("keeps the newest of each family", () => {
    expect(names(latestModels(menu, "opus-5-5"))).toEqual([
      "Opus 5.5",
      "Fable 5.2",
      "Sonnet 5.5",
      "Haiku 5.5",
    ]);
  });

  it("keeps the current pick, even an older model or the default", () => {
    expect(names(latestModels(menu, "opus-4-7"))).toContain("Opus 4.7");
    expect(names(latestModels(menu, "default-recommended-"))).toContain("Default (recommended)");
  });

  it("leaves a menu with no versioned names as it came", () => {
    const plain = [{ value: "a", name: "Fast", description: null }];
    expect(latestModels(plain, "a")).toEqual(plain);
  });
});

describe("a menu of bare ids, as Kiro's", () => {
  const ids = [
    "auto",
    "amazon-ergo",
    "claude-opus-5.5",
    "claude-sonnet-5.5",
    "gpt-5.6-terra",
    "gpt-5.6-luna",
    "minimax-m2.5",
    "minimax-m2.1",
    "glm-5",
    "qwen3-coder-next",
  ].map((value) => ({ value, name: value, description: null }));
  const values = (cs: { value: string }[]) => cs.map((c) => c.value);

  it("drops only a model with a newer version of the very same family", () => {
    expect(values(newestOfIds(ids, "auto"))).toEqual(
      ids.map((c) => c.value).filter((v) => v !== "minimax-m2.1"),
    );
  });

  it("keeps the older one while it is the one picked", () => {
    expect(values(newestOfIds(ids, "minimax-m2.1"))).toContain("minimax-m2.1");
  });

  it("reads an id as a name, and leaves a name the agent gave", () => {
    expect(ids.map((c) => modelName(c.value, c.name))).toEqual([
      "Auto",
      "Amazon Ergo",
      "Claude Opus 5.5",
      "Claude Sonnet 5.5",
      "GPT 5.6 Terra",
      "GPT 5.6 Luna",
      "MiniMax M2.5",
      "MiniMax M2.1",
      "GLM 5",
      "Qwen3 Coder Next",
    ]);
    expect(modelName("opus", "Opus 5.5")).toBe("Opus 5.5");
  });
});
