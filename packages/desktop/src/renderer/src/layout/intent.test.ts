import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.hoisted(() => vi.fn());
vi.mock("../bridge.ts", () => ({ anur: { call } }));

import type { Seen } from "./action-match.ts";
import {
  READERS,
  exactReader,
  learnedReader,
  readAnswer,
  readIntent,
  type IntentReader,
  type Reading,
} from "./intent.ts";

const seen = (picked: string[] = []): Seen => ({
  boxes: [
    { id: "t", name: "Launch", parent: null },
    { id: "pricing", name: "Pricing", parent: "t" },
    { id: "aud", name: "Audience", parent: "t" },
    { id: "sheet", name: "Write the run sheet", parent: "t", status: "pending" },
  ],
  picked,
});

/** A reader that says one thing, and counts how often it is asked. */
const fake = (name: string, says: Reading): IntentReader & { asked: number } => {
  const r = {
    name,
    asked: 0,
    read: () => {
      r.asked += 1;
      return says;
    },
  };
  return r;
};

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  });
});

describe("a told line's readers", () => {
  it("asks each in turn and stops at the first that can tell", async () => {
    const dark = { kind: "run" as const, calls: [{ id: "theme.set", value: "dark" }] };
    const first = fake("first", "unsure");
    const second = fake("second", dark);
    const third = fake("third", null);
    expect(await readIntent("make everything dark", seen(), [first, second, third])).toEqual({
      read: dark,
      by: "second",
    });
    expect([first.asked, second.asked, third.asked]).toEqual([1, 1, 0]);
    // None can tell: a chat.
    expect(await readIntent("hm", seen(), [first])).toEqual({ read: null, by: "none" });
  });

  it("never waits on the agent: a line no reader knows is a chat at once", async () => {
    expect(await readIntent("write three taglines for this", seen())).toEqual({
      read: null,
      by: "none",
    });
    expect(call).not.toHaveBeenCalled();
    expect(READERS.map((r) => r.name)).not.toContain("agent");
  });

  it("is read by another reader with nothing else changed", async () => {
    // A different way of knowing put in the agent's place: the chain and the rest don't know.
    const other = fake("small model", { kind: "run", calls: [{ id: "map.fit" }] });
    const got = await readIntent("I'm lost, show the whole thing", seen(), [exactReader, other]);
    expect(got).toEqual({ read: { kind: "run", calls: [{ id: "map.fit" }] }, by: "small model" });
    // Words the exact reader knows never reach it.
    await readIntent("fit", seen(), [exactReader, other]);
    expect(other.asked).toBe(1);
  });

  it("remembers what a later reader made of a wording, for any box", async () => {
    const agent = fake("agent", {
      kind: "run",
      calls: [{ id: "box.status", value: "blocked", targets: ["sheet"] }],
    });
    const chain = [exactReader, learnedReader, agent];
    await readIntent("the run sheet is held up", seen(), chain);
    // The same words of another box: read at once, the agent not asked again.
    expect(await readIntent("pricing is held up", seen(), chain)).toEqual({
      read: { kind: "run", calls: [{ id: "box.status", value: "blocked", targets: ["pricing"] }] },
      by: "learned",
    });
    expect(agent.asked).toBe(1);
    // A chat is remembered as a chat.
    const chat = fake("agent", null);
    await readIntent("who are our rivals", seen(), [exactReader, learnedReader, chat]);
    await readIntent("who are our rivals", seen(), [exactReader, learnedReader, chat]);
    expect(chat.asked).toBe(1);
  });

  it("doesn't remember a name the person gave, nor use a wording without its box", async () => {
    const adds = fake("agent", {
      kind: "run",
      calls: [{ id: "box.add-under", text: "Refunds", targets: ["pricing"] }],
    });
    const chain = [exactReader, learnedReader, adds];
    await readIntent("put a box called Refunds inside pricing", seen(), chain);
    await readIntent("put a box called Refunds inside pricing", seen(), chain);
    expect(adds.asked).toBe(2);
    // Learned on the picked box; with nothing picked it isn't known.
    const colors = fake("agent", {
      kind: "run",
      calls: [{ id: "box.color", value: "red", targets: ["aud"] }],
    });
    await readIntent("turn this crimson", seen(["aud"]), [exactReader, learnedReader, colors]);
    await readIntent("turn this crimson", seen(), [exactReader, learnedReader, colors]);
    expect(colors.asked).toBe(2);
  });

  it("takes from the agent's answer only what exists", () => {
    const s = seen(["aud"]);
    expect(readAnswer('{"action":"theme.set","value":"dark","boxes":[]}', s)).toEqual({
      kind: "run",
      calls: [{ id: "theme.set", value: "dark" }],
    });
    expect(readAnswer('Sure! {"action":"box.deeper","value":null,"boxes":["aud"]}', s)).toEqual({
      kind: "run",
      calls: [{ id: "box.deeper", targets: ["aud"] }],
    });
    expect(readAnswer('{"action":null}', s)).toBeNull();
    // No such action, no such value, no such box, no name, or not JSON: not known.
    for (const bad of [
      '{"action":"app.quit"}',
      '{"action":"theme.set","value":"sepia"}',
      '{"action":"box.deeper","boxes":["nope"]}',
      '{"action":"box.deeper","boxes":[]}',
      '{"action":"box.rename","boxes":["aud"],"text":""}',
      "I think you want dark mode",
    ])
      expect(readAnswer(bad, s)).toBe("unsure");
  });
});
