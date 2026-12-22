import { describe, expect, it } from "vitest";
import { editsLand } from "./edits-land.ts";

const mode = (current: string) => [
  {
    id: "mode",
    name: "Mode",
    current,
    choices: ["default", "acceptEdits", "plan", "auto"].map((value) => ({
      value,
      name: value,
      description: null,
    })),
  },
];

describe("whether edits land as they come", () => {
  it("follows the thread's mode: acting modes land, asking and planning propose", () => {
    expect(editsLand(mode("auto"))).toBe(true);
    expect(editsLand(mode("acceptEdits"))).toBe(true);
    expect(editsLand(mode("default"))).toBe(false);
    expect(editsLand(mode("plan"))).toBe(false);
    expect(editsLand(undefined)).toBe(false);
  });

  it("follows Codex's modes, which have no plan among them: only read-only asks first", () => {
    const codex = (current: string) => [
      { id: "model", name: "Model", current: "gpt-5.4", choices: [] },
      {
        id: "mode",
        name: "Mode",
        current,
        choices: ["read-only", "workspace-write", "agent", "agent-full-access"].map((value) => ({
          value,
          name: value,
          description: null,
        })),
      },
    ];
    expect(editsLand(codex("workspace-write"))).toBe(true);
    expect(editsLand(codex("agent"))).toBe(true);
    expect(editsLand(codex("agent-full-access"))).toBe(true);
    expect(editsLand(codex("read-only"))).toBe(false);
  });
});
