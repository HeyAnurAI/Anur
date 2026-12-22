import { describe, expect, it } from "vitest";
import { newestChoices, offeredOnly, offers, optionsOf, staleModel } from "./host.ts";

describe("an agent's session choices", () => {
  it("lists the agent's own modes, not the person's custom agents or hidden entries", () => {
    const kiro = (source: string) => ({ kiro: { source } });
    const [mode] = optionsOf([
      {
        type: "select",
        id: "mode",
        name: "Mode",
        category: "mode",
        currentValue: "vibe",
        options: [
          { value: "vibe", name: "Default", _meta: kiro("bundled") },
          { value: "plan", name: "Plan", _meta: kiro("bundled") },
          { value: "kirocrew-lite", name: "kirocrew-lite", _meta: kiro("global") },
          { value: ".kirocrew-skill-projection-metadata/x", name: ".x", _meta: kiro("global") },
        ],
      },
    ]);
    expect(mode?.choices.map((c) => c.name)).toEqual(["Default", "Plan"]);
  });

  it("keeps a mode with no source, as Claude Code's are", () => {
    const [mode] = optionsOf([
      {
        type: "select",
        id: "mode",
        name: "Mode",
        category: "mode",
        currentValue: "default",
        options: [
          { value: "default", name: "Default" },
          { value: "plan", name: "Plan" },
        ],
      },
    ]);
    expect(mode?.choices).toHaveLength(2);
  });
});

describe("an agent's effort", () => {
  it("is offered beside its model, as Claude Code offers it", () => {
    const options = optionsOf([
      {
        type: "select",
        id: "model",
        name: "Model",
        category: "model",
        currentValue: "default",
        options: [{ value: "default", name: "Default (recommended)" }],
      },
      {
        type: "select",
        id: "effort",
        name: "Effort",
        category: "thought_level",
        currentValue: "default",
        options: [
          { value: "default", name: "Default" },
          { value: "low", name: "Low" },
          { value: "max", name: "Max" },
        ],
      },
      { type: "boolean", id: "fast", name: "Fast mode", category: "other", currentValue: false },
    ]);
    expect(options.map((o) => o.id)).toEqual(["model", "effort"]);
    expect(options[1]?.choices.map((c) => c.name)).toEqual(["Default effort", "Low", "Max"]);
  });

  it("sets only a choice the agent offers, so Claude Code's model never reaches Kiro", () => {
    const kiro = [
      {
        type: "select",
        id: "model",
        category: "model",
        currentValue: "auto",
        options: [{ value: "auto" }, { value: "claude-sonnet-4.5" }],
      },
    ];
    expect(offers(kiro, "model", "sonnet")).toBe(false);
    expect(offers(kiro, "model", "claude-sonnet-4.5")).toBe(true);
    // One it doesn't name, or Kiro's lone "Auto" before its models are listed, is left to the agent.
    expect(offers(kiro, "effort", "high")).toBe(true);
    expect(offers([{ ...kiro[0], options: [{ value: "auto" }] }], "model", "x")).toBe(true);
  });
});

describe("a session's choices as it opens", () => {
  const model = (...values: string[]) => [
    {
      type: "select",
      id: "model",
      category: "model",
      currentValue: values[0],
      options: values.map((value) => ({ value })),
    },
  ];
  const loneAuto = model("auto");
  const listed = model("auto", "claude-opus-5.5", "gpt-5.6-terra");

  it("takes the list the session said since, over the lone Auto it opened with (Kiro)", () => {
    expect(newestChoices(loneAuto, listed)).toBe(listed);
    expect(optionsOf(newestChoices(loneAuto, listed))[0]?.choices).toHaveLength(3);
  });

  it("keeps what opening answered when the session has said nothing since", () => {
    expect(newestChoices(listed, undefined)).toBe(listed);
    expect(newestChoices(loneAuto, undefined)).toBe(loneAuto);
  });

  it("never gives a list up for a lone model", () => {
    expect(newestChoices(listed, loneAuto)).toBe(listed);
  });
});

describe("an agent's speed switch", () => {
  it("is among its choices: Claude's Fast mode, off or on", () => {
    const [fast] = optionsOf([
      {
        type: "select",
        id: "fast",
        name: "Fast mode",
        category: "speed",
        currentValue: "off",
        options: [
          { value: "off", name: "Off" },
          { value: "on", name: "On" },
        ],
      },
    ]);
    expect(fast).toMatchObject({ id: "fast", name: "Fast mode", current: "off" });
    expect(fast?.choices.map((c) => c.value)).toEqual(["off", "on"]);
  });
});

describe("an agent's models, held to its own list (Codex)", () => {
  // As Codex 0.174 opens a session whose config names a model it no longer runs.
  const raw = [
    {
      type: "select",
      id: "model",
      name: "Model",
      category: "model",
      currentValue: "gpt-5.4",
      options: [
        { value: "gpt-5.4", name: "5.4" },
        { value: "gpt-6-luna", name: "6 Luna" },
        { value: "gpt-5.6-luna", name: "5.6 Luna" },
      ],
    },
    {
      type: "select",
      id: "mode",
      name: "Mode",
      category: "mode",
      currentValue: "agent",
      options: [{ value: "agent", name: "Auto review" }],
    },
  ];
  const listed = ["gpt-6-luna", "gpt-5.6-luna"];

  it("shows only the models the agent lists, and leaves its other choices as they are", () => {
    const [model, mode] = offeredOnly(raw, listed) as { options: { value: string }[] }[];
    expect(model?.options.map((c) => c.value)).toEqual(listed);
    expect(mode?.options).toHaveLength(1);
    // An agent that gave no list keeps every choice.
    expect(offeredOnly(raw, null)).toBe(raw);
  });

  it("moves a session off a model the agent no longer lists, to its first", () => {
    expect(staleModel(raw, listed)).toEqual({ id: "model", value: "gpt-6-luna" });
    expect(staleModel(raw, ["gpt-5.4", "gpt-6-luna"])).toBeNull();
    expect(staleModel(raw, null)).toBeNull();
  });
});
