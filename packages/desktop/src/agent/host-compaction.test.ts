import { describe, expect, it } from "vitest";
import { compactionReport } from "./host.ts";

const turn = { thread: "t1", turn: "u1" };

describe("a compaction the agent reports (ACP compaction_update, 2026-12-11)", () => {
  it("shows as a step while it runs, and says nothing more yet", () => {
    const r = compactionReport(
      { sessionUpdate: "compaction_update", compactionId: "c1", status: "in_progress" },
      turn,
    );
    expect(r.idle).toBe(false);
    expect(r.messages).toEqual([
      expect.objectContaining({
        type: "tool",
        thread: "t1",
        turn: "u1",
        toolUse: "compaction-c1",
        title: "Compact the conversation",
        status: "in_progress",
      }),
    ]);
  });

  it("once done, ends the step and tells main the agent compacted", () => {
    const r = compactionReport({ compactionId: "c1", status: "completed" }, turn);
    expect(r.messages.map((m) => m.type)).toEqual(["tool", "compacted"]);
    expect(r.messages[0]).toMatchObject({ status: "completed" });
    expect(r.messages[1]).toEqual({ type: "compacted", thread: "t1", turn: "u1" });
  });

  it("a failed or cancelled one ends the step, and nothing was compacted", () => {
    for (const status of ["failed", "cancelled"]) {
      const r = compactionReport({ compactionId: "c1", status }, turn);
      expect(r.messages.map((m) => m.type)).toEqual(["tool"]);
      expect(r.messages[0]).toMatchObject({ status: "failed" });
    }
  });

  it("one done while no turn runs, as when idle, waits for the next turn", () => {
    expect(compactionReport({ compactionId: "c1", status: "completed" }, null)).toEqual({
      messages: [],
      idle: true,
    });
    expect(compactionReport({ compactionId: "c1", status: "in_progress" }, null).idle).toBe(false);
  });
});
