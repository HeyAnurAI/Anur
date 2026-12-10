import { describe, expect, it } from "vitest";
import { toolClock } from "./tool-time.ts";

describe("toolClock", () => {
  it("counts calls, their time with overlaps once, and when the first began", () => {
    const c = toolClock(1000);
    c.start("a", 1500);
    c.start("b", 1800);
    c.end("a", 2000);
    c.end("b", 2600);
    c.start("c", 3000);
    c.end("c", 3100);
    expect(c.read(4000)).toEqual({ tools: 3, tool_ms: 1200, first_tool_ms: 500 });
  });
  it("counts a call still running up to now, a start seen twice once, and an end with no start as instant", () => {
    const c = toolClock(0);
    c.start("a", 100);
    c.start("a", 150);
    c.end("x", 300);
    expect(c.read(500)).toEqual({ tools: 2, tool_ms: 400, first_tool_ms: 100 });
  });
  it("is zero with no calls", () => {
    expect(toolClock(0).read(10)).toEqual({ tools: 0, tool_ms: 0 });
  });
});
