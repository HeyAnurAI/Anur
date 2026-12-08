import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { resultLanded, workingOnMap } from "./working.ts";

const thread = (over: Partial<ThreadView>): ThreadView =>
  ({
    id: "t1",
    section: "s1",
    path: ["Plan", "Launch week"],
    title: "/plan",
    closed: false,
    busy: true,
    items: [{ kind: "message", turn: "u2", role: "person", text: "/plan" }],
    ...over,
  }) as ThreadView;

const options = (turn: string) => ({
  kind: "options" as const,
  turn,
  options: [{ id: "o1", title: "Book the ads", text: "…" }],
  used: null,
});

describe("a chat's spinner on the map ends when its result lands, not its closing reply", () => {
  it("stops once this turn's options are on the map, while the agent still writes", () => {
    const t = thread({
      items: [{ kind: "message", turn: "u2", role: "person", text: "/plan" }, options("u2")],
    } as Partial<ThreadView>);
    expect(t.busy).toBe(true);
    expect(resultLanded(t)).toBe(true);
    expect(workingOnMap(t)).toBe(false);
  });

  it("keeps working while the options are still being written, more to come", () => {
    const t = thread({
      items: [
        { kind: "message", turn: "u2", role: "person", text: "/plan" },
        { ...options("u2"), drafting: true },
      ],
    } as Partial<ThreadView>);
    expect(workingOnMap(t)).toBe(true);
  });

  it("keeps working when the options are from an earlier turn", () => {
    const t = thread({
      items: [
        { kind: "message", turn: "u1", role: "person", text: "/plan" },
        options("u1"),
        { kind: "message", turn: "u2", role: "person", text: "again, shorter" },
      ],
    } as Partial<ThreadView>);
    expect(workingOnMap(t)).toBe(true);
  });

  it("stops once an Execute has reported how it ended", () => {
    const t = thread({
      action: {
        state: "running",
        detail: "",
        ask: null,
        outcome: { kind: "done", note: "", send: null },
      },
    });
    expect(workingOnMap(t)).toBe(false);
  });

  it("keeps a plain chat, with no result to land, working until its turn ends", () => {
    expect(workingOnMap(thread({}))).toBe(true);
    expect(workingOnMap(thread({ busy: false }))).toBe(false);
  });
});
