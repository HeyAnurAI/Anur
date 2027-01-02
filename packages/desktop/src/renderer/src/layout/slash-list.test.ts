import type { AgentCommand } from "@anur/core";
import { describe, expect, it } from "vitest";
import { sentAction } from "./name-command.ts";
import { pickHolds, runsName, slashItems, type SlashAction } from "./slash-list.ts";

const actions: SlashAction[] = [
  { run: "deeper", word: "/deeper", says: "Smaller ideas" },
  { run: "plan", word: "/plan", says: "The tasks" },
];
const c = (name: string, invoke = `/${name}`): AgentCommand => ({
  name,
  invoke,
  description: null,
  hint: null,
  kind: null,
  from: null,
});
const agent = [c("compact"), c("plan"), c("pdf", "$pdf"), c("model")];
const words = (text: string) => slashItems(text, actions, agent).map((i) => `${i.by} ${i.word}`);

describe("the chat's / list", () => {
  it("has Anur's actions first, then the agent's, without what Anur has controls for", () => {
    expect(words("/")).toEqual([
      "anur /deeper",
      "anur /plan",
      "agent /compact",
      "agent /plan",
      "agent /pdf",
    ]);
  });

  it("narrows as a name is typed, those that start with it first", () => {
    expect(words("/p")).toEqual([
      "anur /plan",
      "anur /deeper",
      "agent /plan",
      "agent /pdf",
      "agent /compact",
    ]);
  });

  it("has the name typed in full at the top, whoever's it is", () => {
    const more = [c("design:critique"), c("design"), c("deep")];
    const top = (text: string) => slashItems(text, actions, more).map((i) => `${i.by} ${i.word}`);
    expect(top("/design")).toEqual(["agent /design", "agent /design:critique"]);
    expect(top("/deep")).toEqual(["agent /deep", "anur /deeper"]);
    expect(words("/plan")[0]).toBe("anur /plan");
  });

  it("is shut for anything but a slash that starts the message, and once its input begins", () => {
    for (const text of ["", "a /", "and/or", " /p", "/plan the launch", "/plan ", "/nothing-such"])
      expect(words(text), text).toEqual([]);
  });

  it("keeps a pick while its name still starts the message", () => {
    expect(pickHolds("/plan", "/plan")).toBe(true);
    expect(pickHolds("/plan\nthe launch", "/plan")).toBe(true);
    expect(pickHolds("/planner", "/plan")).toBe(false);
    expect(pickHolds("the /plan", "/plan")).toBe(false);
  });
});

describe("the name the box colours", () => {
  const named = (text: string, picked?: string, by = actions) => {
    const at = runsName(text, by, agent, picked);
    return at && text.slice(at.from, at.to);
  };

  it("is a skill, a command or an action that sending would run", () => {
    expect(named("/pdf")).toBe("/pdf");
    expect(named("/pdf the report, and/or /plan")).toBe("/pdf");
    expect(named("  /compact\nkeep the prices")).toBe("/compact");
    expect(named("/plan the launch")).toBe("/plan");
  });

  it("is nothing in what is only words", () => {
    for (const said of ["", "/", "/pd", "/pdfs", "pdf", "use /pdf on it", "and/or", "/Users/me/x"])
      expect(named(said), said).toBeNull();
  });

  it("is a name Anur has too only where Anur's runs, or the agent's was picked", () => {
    expect(named("/plan it", undefined, [])).toBeNull();
    expect(named("/plan it", "/plan", [])).toBe("/plan");
  });
});

describe("one of Anur's actions sent in a chat", () => {
  it("runs alone, or with a note after it", () => {
    expect(sentAction("/plan")).toEqual({ run: "plan", note: "" });
    expect(sentAction(" /plan the launch party ")).toEqual({
      run: "plan",
      note: "the launch party",
    });
    expect(sentAction("/check")).toEqual({ run: "check", note: "" });
  });

  it("is nothing else", () => {
    for (const said of ["plan", "/plans", "a /plan", "/planning it", "/compact"])
      expect(sentAction(said), said).toBeNull();
  });
});
