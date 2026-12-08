import { describe, expect, it } from "vitest";
import { pickLabel } from "./pick-label.ts";

const model = (current: string) => ({
  id: "model",
  current,
  choices: [
    { value: "opus", name: "Opus" },
    { value: "sonnet", name: "Sonnet" },
    { value: "auto", name: "Auto" },
  ],
});
const mode = (current: string) => ({
  id: "mode",
  current,
  choices: [
    { value: "default", name: "Manual" },
    { value: "plan", name: "Plan" },
    { value: "auto", name: "Auto" },
  ],
});
const effort = (current: string) => ({
  id: "effort",
  current,
  choices: [
    { value: "medium", name: "Medium" },
    { value: "high", name: "High" },
  ],
});

describe("what the message box's picker says", () => {
  it("names the model alone while the mode is on Auto", () => {
    expect(pickLabel([model("opus"), mode("auto")])).toBe("Opus");
  });

  it("names a mode that isn't Auto", () => {
    expect(pickLabel([model("opus"), mode("plan")])).toBe("Opus · Plan");
  });

  it("names every other choice an agent offers, the model first, then in the agent's order", () => {
    expect(pickLabel([model("opus"), effort("medium"), mode("auto")])).toBe("Opus · Medium");
    expect(pickLabel([mode("plan"), effort("high"), model("sonnet")])).toBe("Sonnet · Plan · High");
  });

  // Kiro as it reports itself (kiro-cli 3.9): Mode before Model, no Auto mode, a model called Auto.
  const kiroMode = (current: string) => ({
    id: "mode",
    current,
    choices: [
      { value: "vibe", name: "Default" },
      { value: "spec", name: "Spec" },
      { value: "plan", name: "Plan" },
    ],
  });
  const kiroModel = { id: "model", current: "auto", choices: [{ value: "auto", name: "Auto" }] };

  it("leaves Kiro's own first mode unsaid, as Auto is for Claude Code", () => {
    // Not "Default · Auto": the model alone, though it's called Auto.
    expect(pickLabel([kiroMode("vibe"), kiroModel])).toBe("Auto");
    expect(pickLabel([kiroMode("plan"), kiroModel])).toBe("Auto · Plan");
  });

  it("follows an agent whose choices come and go: an effort only once a model is picked", () => {
    expect(pickLabel([kiroMode("vibe"), model("sonnet"), effort("high")])).toBe("Sonnet · High");
  });

  it("falls back to the value where its name isn't among the choices, and says a lone Auto mode", () => {
    expect(pickLabel([{ id: "model", current: "new-one", choices: [] }])).toBe("new-one");
    expect(pickLabel([mode("auto")])).toBe("Auto");
    expect(pickLabel([])).toBe("");
  });
});

describe("a switch among the agent's choices, as Claude's Fast mode", () => {
  const fast = (current: string) => ({
    id: "fast",
    name: "Fast mode",
    current,
    choices: [
      { value: "off", name: "Off" },
      { value: "on", name: "On" },
    ],
  });

  it("is said by its own name while on, and not at all while off", () => {
    expect(pickLabel([model("opus"), effort("high"), fast("on")])).toBe("Opus · High · Fast mode");
    expect(pickLabel([model("opus"), effort("high"), fast("off")])).toBe("Opus · High");
  });
});
