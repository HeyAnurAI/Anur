import { describe, expect, it } from "vitest";
import { kiroContext } from "./kiro-context.ts";

const report = (share: number, parts: Record<string, number>) => ({
  sessionUpdate: "session_info_update",
  _meta: {
    kiro: {
      kind: "context_usage",
      contextUsage: { usagePercentage: share, summarizationThreshold: 80 },
      breakdown: Object.fromEntries(Object.entries(parts).map(([k, tokens]) => [k, { tokens }])),
    },
  },
});

describe("Kiro's own report of its context", () => {
  it("adds its parts up, and takes the window its share implies as a size models have", () => {
    // As Kiro sent it for a new session: 1.1% of a 1M window, said to a tenth of a percent.
    const got = kiroContext(
      report(1.1, { contextFiles: 194, tools: 7791, yourPrompts: 4407, kiroResponses: 0 }),
    );
    expect(got).toEqual({ used: 12_392, size: 1_000_000 });
  });

  it("keeps a window that is near no known size, to the thousand", () => {
    expect(kiroContext(report(10, { tools: 60_000 }))).toEqual({ used: 60_000, size: 600_000 });
  });

  it("is none for an update that isn't one: another notice, or nothing in use yet", () => {
    expect(
      kiroContext({
        sessionUpdate: "session_info_update",
        _meta: { kiro: { kind: "display_error" } },
      }),
    ).toBeNull();
    expect(kiroContext(report(0, { tools: 0 }))).toBeNull();
    expect(kiroContext({ sessionUpdate: "agent_message_chunk" })).toBeNull();
    expect(kiroContext(null)).toBeNull();
  });
});
