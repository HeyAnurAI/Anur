import { describe, expect, it } from "vitest";
import type { ThreadItem } from "../../../shared/ipc-contract.ts";
import { withSent } from "./thread-events.ts";

const NOW = Date.parse("2026-12-07T10:00:30.000Z");
const said = (role: "person" | "agent", text: string, at: string): ThreadItem => ({
  kind: "message",
  turn: "t1",
  role,
  text,
  at,
});

describe("a message just sent, shown at once", () => {
  it("is added while the thread's own record of it hasn't come", () => {
    const items = [said("person", "Hi", "2026-12-07T09:00:00.000Z"), said("agent", "Hello", "")];
    const out = withSent(items, "Plan the launch", NOW);
    expect(out).toHaveLength(3);
    expect(out.at(-1)).toMatchObject({ role: "person", text: "Plan the launch" });
  });

  it("isn't added twice when that record landed first", () => {
    const items = [said("person", "Plan the launch", "2026-12-07T10:00:29.000Z")];
    expect(withSent(items, "Plan the launch", NOW)).toBe(items);
    // Even with the agent's first words already under it.
    const going = [...items, said("agent", "On it", "2026-12-07T10:00:30.000Z")];
    expect(withSent(going, "Plan the launch", NOW)).toBe(going);
  });

  it("is added when the same words were sent before, not just now", () => {
    const items = [
      said("person", "yes", "2026-12-07T09:58:00.000Z"),
      said("agent", "Done.", "2026-12-07T09:58:20.000Z"),
    ];
    expect(withSent(items, "yes", NOW)).toHaveLength(3);
  });
});
