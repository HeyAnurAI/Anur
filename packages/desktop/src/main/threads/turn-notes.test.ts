import type { ThreadLine } from "@anur/core";
import { describe, expect, it } from "vitest";
import { actionOf } from "./turn-notes.ts";

const turn = (event: "start" | "end", id: string, stopReason?: string) =>
  ({
    kind: "turn",
    event,
    turn: id,
    dev: "mac1",
    ...(stopReason ? { stopReason } : {}),
  }) as unknown as ThreadLine;

describe("a run's turn cut off, as when Anur quit mid-run (38.8)", () => {
  it("reads as failed, not done, so a kept plan holds on it", () => {
    const cut = actionOf([turn("start", "t1")], false, undefined, [], "mac1");
    expect(cut).toMatchObject({ state: "failed", detail: "Anur closed during this reply" });
    // Another Mac's turn, running there: not this Mac's to call cut off.
    expect(actionOf([turn("start", "t1")], false, undefined, [], "mac2").state).not.toBe("failed");
    // Running now, or ended: as before.
    expect(actionOf([turn("start", "t1")], true, undefined, []).state).toBe("running");
    expect(
      actionOf([turn("start", "t1"), turn("end", "t1", "end_turn")], false, undefined, []).state,
    ).toBe("done");
    // An earlier turn ended, the latest cut off.
    const later = [turn("start", "t1"), turn("end", "t1", "end_turn"), turn("start", "t2")];
    expect(actionOf(later, false, undefined, [], "mac1").state).toBe("failed");
  });
});
