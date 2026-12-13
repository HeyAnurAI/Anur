import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../shared/ipc-contract.ts";
import type { KnownThreadLine } from "@anur/core";
import { holderDone, waitingTasks } from "./waiting-tasks.ts";

const set = (
  options: { id: string; title: string; task?: boolean }[],
  more: { used?: string | null; added?: string[]; skipped?: string[]; drafting?: boolean } = {},
) => ({
  kind: "options" as const,
  turn: "u1",
  options: options.map((o) => ({ text: "", ...o })),
  used: more.used ?? null,
  explored: [],
  within: null,
  heading: null,
  several: true,
  added: more.added ?? [],
  skipped: more.skipped ?? [],
  ...(more.drafting ? { drafting: true } : {}),
});
const chat = (box: string, items: unknown[], more: Partial<ThreadView> = {}) =>
  ({
    id: box,
    section: box,
    path: ["Plan", box],
    title: "/plan",
    closed: false,
    busy: false,
    items,
    ...more,
  }) as unknown as ThreadView;

describe("the doc's tasks waiting for the person", () => {
  it("are tasks neither kept nor dropped, with the box they hang on", () => {
    const views = [
      chat("LinkedIn", [
        set(
          [
            { id: "a", title: "Make a sample post for Wed Dec 16", task: true },
            { id: "b", title: "Schedule the Wednesday LinkedIn draft", task: true },
            { id: "c", title: "Write the LinkedIn skill", task: true },
          ],
          { added: ["c"], skipped: ["b"] },
        ),
      ]),
    ];
    expect(waitingTasks(views)).toEqual([
      { title: "Make a sample post for Wed Dec 16", box: "LinkedIn" },
    ]);
  });

  it("count a /plan chat's options as tasks, and never an idea offered in a chat", () => {
    expect(
      waitingTasks([chat("X", [set([{ id: "a", title: "Pick a skill" }])], { plans: true })]),
    ).toEqual([{ title: "Pick a skill", box: "X" }]);
    expect(waitingTasks([chat("X", [set([{ id: "a", title: "A bolder hook" }])])])).toEqual([]);
  });

  it("leave out a set still being written, a closed chat, and one whose box is gone", () => {
    const t = [{ id: "a", title: "Pick a skill", task: true }];
    expect(waitingTasks([chat("X", [set(t, { drafting: true })])])).toEqual([]);
    expect(waitingTasks([chat("X", [set(t)], { closed: true })])).toEqual([]);
    expect(waitingTasks([chat("X", [set(t)], { path: null })])).toEqual([]);
  });

  it("name the box a task was proposed for, not its chat's (2026-12-12)", () => {
    const t = { ...set([{ id: "a", title: "Get a quote", task: true }]), box: ["Plan", "Budget"] };
    expect(waitingTasks([chat("Risks", [t])])).toEqual([{ title: "Get a quote", box: "Budget" }]);
  });

  it("leave out the one picked from a set of choices", () => {
    expect(
      waitingTasks([
        chat("X", [set([{ id: "a", title: "Pick a skill", task: true }], { used: "a" })]),
      ]),
    ).toEqual([]);
  });
});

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
