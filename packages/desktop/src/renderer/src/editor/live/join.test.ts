import { describe, expect, it } from "vitest";
import { joinStep } from "./join.ts";

describe("joining a page teammates have open", () => {
  it("does nothing when the page already has the room's text", () => {
    expect(joinStep({ room: "a\nb\n", mine: "a\nb\n", base: null })).toEqual({ kind: "level" });
  });

  it("takes the room's text when this Mac changed nothing since git shared it", () => {
    const shared = "# Plan\n\nOne\n";
    const room = "# Plan\n\nOne\nTwo, typed just now\n";
    expect(joinStep({ room, mine: shared, base: shared })).toEqual({ kind: "take", text: room });
  });

  it("keeps this Mac's unshared lines and the room's, when they are on different lines", () => {
    const base = "# Plan\n\nOne\n\nTwo\n\nThree\n";
    const mine = "# Plan\n\nOne, mine\n\nTwo\n\nThree\n";
    const room = "# Plan\n\nOne\n\nTwo\n\nThree, theirs\n";
    expect(joinStep({ room, mine, base })).toEqual({
      kind: "take",
      text: "# Plan\n\nOne, mine\n\nTwo\n\nThree, theirs\n",
    });
  });

  it("takes the room's version of lines both changed, and sets this Mac's aside", () => {
    const base = "# Plan\n\nOne\n";
    const step = joinStep({ room: "# Plan\n\nOne, theirs\n", mine: "# Plan\n\nOne, mine\n", base });
    expect(step.kind).toBe("take");
    if (step.kind !== "take") return;
    expect(step.text).toBe("# Plan\n\nOne, theirs\n");
    expect(step.kept?.mine).toBe("One, mine");
    expect(step.kept?.theirs).toBe("One, theirs");
  });

  it("stays off live typing when there is nothing to tell its own changes by", () => {
    expect(joinStep({ room: "a\n", mine: "b\n", base: null })).toEqual({ kind: "hold" });
  });
});
