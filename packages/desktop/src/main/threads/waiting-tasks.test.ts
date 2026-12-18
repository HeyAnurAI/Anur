import { describe, expect, it } from "vitest";
import type { KnownThreadLine } from "@anur/core";
import { holderDone } from "./waiting-tasks.ts";

describe("a chat that only holds tasks another chat filed on its box", () => {
  it("reads as proposed from another chat, never as a /plan no one ran", async () => {
    const { shownTitle } = await import("./threads.ts");
    const filed = [{ kind: "message", text: "Proposed from a chat on another box, for this one." }];
    expect(shownTitle({ title: "/plan" }, filed)).toBe("Proposed from another chat");
    // A /plan the person ran keeps its name.
    expect(shownTitle({ title: "/plan" }, [{ kind: "message", text: "/plan" }])).toBe("/plan");
    expect(shownTitle({ title: "Content plan" }, filed)).toBe("Content plan");
  });
});

describe("a chat that only held tasks another chat filed on its box, once all are decided", () => {
  const start = (title: string) => ({ title });
  const line = (l: Record<string, unknown>) => l as unknown as KnownThreadLine;
  const opening = line({
    kind: "message",
    role: "agent",
    text: 'Proposed in the chat "Plan", for this box.',
  });
  const offer = line({
    kind: "options",
    options: [{ id: "a", title: "Get a quote", text: "", task: true }],
  });

  it("is done once every task in it is kept or dropped, and not while one waits", () => {
    expect(holderDone(start("From Plan"), [opening, offer])).toBe(false);
    const kept = line({ kind: "option-used", option: "a", how: "subsection" });
    expect(holderDone(start("From Plan"), [opening, offer, kept])).toBe(true);
    const dropped = line({ kind: "option-skipped", option: "a", skipped: true });
    expect(
      holderDone(start("/plan"), [
        line({
          kind: "message",
          role: "agent",
          text: "Proposed from a chat on another box, for this one.",
        }),
        offer,
        dropped,
      ]),
    ).toBe(true);
    // Taken back with ⌘Z: it waits again.
    const back = line({ kind: "option-unused", option: "a" });
    expect(holderDone(start("From Plan"), [opening, offer, kept, back])).toBe(false);
  });

  it("is never a chat the person wrote in, or one Anur didn't make to hold tasks", () => {
    const said = line({ kind: "message", role: "person", text: "Quote the host" });
    const kept = line({ kind: "option-used", option: "a", how: "subsection" });
    expect(holderDone(start("From Plan"), [said, offer, kept])).toBe(false);
    expect(
      holderDone(start("Quotes"), [
        line({ kind: "message", role: "agent", text: "Hi" }),
        offer,
        kept,
      ]),
    ).toBe(false);
  });
});
