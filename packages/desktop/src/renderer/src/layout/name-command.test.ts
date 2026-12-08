import { describe, expect, it } from "vitest";
import {
  commandsFor,
  commandWord,
  finishCommand,
  pillStays,
  takeCommand,
  typingCommand,
} from "./name-command.ts";

describe("a command typed in a box's name", () => {
  it("leaves the name once typed in full, at the end", () => {
    expect(takeCommand("Draft the launch email /execute")).toEqual({
      name: "Draft the launch email",
      run: "build",
    });
    expect(takeCommand("Pricing /fact-check")).toEqual({ name: "Pricing", run: "check" });
  });

  it("leaves the name at the start or between words", () => {
    expect(takeCommand("/execute Draft the email")).toEqual({
      name: "Draft the email",
      run: "build",
    });
    expect(takeCommand("Draft /fact-check the email")).toEqual({
      name: "Draft the email",
      run: "check",
    });
    expect(takeCommand("/EXECUTE")).toEqual({ name: "", run: "build" });
  });

  it("stays in the name while it's still being typed, or is part of a word", () => {
    for (const typed of [
      "Draft /exec",
      "Draft /executed",
      "and/execute",
      "a/execute b",
      "Pricing /fact",
      "Pricing /fact-checks",
    ])
      expect(takeCommand(typed)).toEqual({ name: typed, run: null });
  });
});

describe("the list under a box while a command is being typed", () => {
  it("offers both from the slash, then only what still fits", () => {
    expect(typingCommand("/", 1)).toEqual({
      from: 0,
      to: 1,
      offers: ["build", "check", "deeper", "plan"],
    });
    expect(typingCommand("test /exec", 10)).toEqual({ from: 5, to: 10, offers: ["build"] });
    expect(typingCommand("test /F more", 7)).toEqual({ from: 5, to: 7, offers: ["check"] });
  });

  it("stays away from other words, and once a command is whole", () => {
    expect(typingCommand("test", 4)).toBeNull();
    expect(typingCommand("test /exit", 10)).toBeNull();
    expect(typingCommand("and/ex", 6)).toBeNull();
    expect(typingCommand("test /exec ", 11)).toBeNull();
    expect(typingCommand("/execute", 8)).toBeNull();
    expect(typingCommand("/fact-check", 11)).toBeNull();
    expect(typingCommand("/check", 6)).toBeNull();
  });

  it("picked, takes what was typed of the command out of the name", () => {
    expect(finishCommand("test /exec", { from: 5, to: 10 }, "build")).toBe("test");
    expect(finishCommand("/", { from: 0, to: 1 }, "check")).toBe("");
    expect(finishCommand("test /f more", { from: 5, to: 7 }, "check")).toBe("test more");
  });
});

describe("the smart map's commands (31.5)", () => {
  it("knows /check and /deeper, and /fact-check still checks", () => {
    expect(takeCommand("Pricing /check")).toEqual({ name: "Pricing", run: "check" });
    expect(takeCommand("/deeper")).toEqual({ name: "", run: "deeper" });
    expect(takeCommand("Pricing /fact-check")).toEqual({ name: "Pricing", run: "check" });
  });

  it("offers each once while typed, and writes /fact-check when Fact-check is picked", () => {
    expect(commandWord("check")).toBe("/fact-check");
    expect(typingCommand("/f", 2)?.offers).toEqual(["check"]);
    expect(typingCommand("/c", 2)?.offers).toEqual(["check"]);
    expect(typingCommand("/d", 2)?.offers).toEqual(["deeper"]);
    expect(finishCommand("/c", { from: 0, to: 2 }, "check")).toBe("");
  });
});

describe("/ on a picked box", () => {
  it("lists every command, Execute last, and narrows as letters follow", () => {
    expect(commandsFor("")).toEqual(["deeper", "check", "plan", "build"]);
    expect(commandsFor("p")).toEqual(["plan"]);
    expect(commandsFor("c")).toEqual(["check"]);
    expect(commandsFor("fact")).toEqual(["check"]);
    expect(commandsFor("EX")).toEqual(["build"]);
    expect(commandsFor("q")).toEqual([]);
  });
});

describe("the pill once a command is typed", () => {
  it("stays while the name is typed after it", () => {
    // `/execute ` then the task: the command left the name at the first letter.
    expect(pillStays("E")).toBe(true);
    expect(pillStays("Email the pre-read")).toBe(true);
    expect(pillStays("")).toBe(true);
  });

  it("goes when the command still written in the name is edited away", () => {
    // A line just made shows `/execute` as typed; deleting into it drops the command.
    expect(pillStays("/execute")).toBe(false);
    expect(pillStays("Draft /check")).toBe(false);
  });
});
