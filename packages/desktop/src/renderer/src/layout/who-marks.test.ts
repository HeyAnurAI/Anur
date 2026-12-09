import { describe, expect, it } from "vitest";
import { whoMarks } from "./who-marks.ts";

const me = (i: number) => ({ i, mine: true, theirs: false, agent: "" });
const them = (i: number, agent: string) => ({ i, mine: false, theirs: true, agent });

describe("which agent answered, shown in a chat", () => {
  it("shows once for a chat with one agent", () => {
    expect([
      ...whoMarks([me(0), them(1, "claude"), me(2), them(3, "claude"), me(4), them(5, "claude")]),
    ]).toEqual([1]);
  });

  it("shows again where the agent changes, and only there", () => {
    const turns = [
      me(0),
      them(1, "claude"),
      me(2),
      them(3, "kiro"),
      me(4),
      them(5, "kiro"),
      me(6),
      them(7, "claude"),
    ];
    expect([...whoMarks(turns)]).toEqual([1, 3, 7]);
  });

  it("marks a turn's first reply, not each of its steps", () => {
    expect([...whoMarks([me(0), them(1, "claude"), them(2, "claude"), them(3, "kiro")])]).toEqual([
      1,
    ]);
  });

  it("doesn't show again after replies carried over from the same agent", () => {
    expect([...whoMarks([me(0), them(1, "claude")], "claude")]).toEqual([]);
    expect([...whoMarks([me(0), them(1, "kiro")], "claude")]).toEqual([1]);
  });
});
