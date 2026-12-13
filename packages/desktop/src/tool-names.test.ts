// Every tool Anur gives an agent has a name a person reads, done and while
// running, so a thread never shows an id like mcp__anur__anur_propose_action.
import { describe, expect, it } from "vitest";
import {
  TERMINAL_TOOLS,
  TOOLS,
  WEB_ACT_TOOL,
  WEB_OPEN_TOOL,
  WEB_READ_TOOL,
} from "./agent/tool-list.ts";
import { TOOL_NAMES } from "./renderer/src/regions/step-label.ts";

describe("Anur's tools in a thread", () => {
  const tools = [
    ...new Set(
      [...TOOLS, ...TERMINAL_TOOLS, WEB_OPEN_TOOL, WEB_READ_TOOL, WEB_ACT_TOOL].map((t) => t.name),
    ),
  ];

  it("finds the tools the server gives", () => {
    expect(tools.length).toBeGreaterThan(10);
  });

  it("names each one, done and running", () => {
    expect(tools.filter((t) => !t || !TOOL_NAMES[t])).toEqual([]);
  });
});
