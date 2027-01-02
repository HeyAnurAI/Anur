import { describe, expect, it } from "vitest";
import {
  agentCommand,
  commandOf,
  isSkill,
  offeredCommands,
  type AgentCommand,
} from "./agent-command.ts";

describe("a command for the agent typed in a chat", () => {
  it("is a slash and a name at the start, with or without words after", () => {
    expect(agentCommand("/compact")).toBe("compact");
    expect(agentCommand("  /compact keep the plan\n")).toBe("compact");
    expect(agentCommand("/clear")).toBe("clear");
    expect(agentCommand("/review src/app.ts")).toBe("review");
    expect(agentCommand("/mcp:server-tool")).toBe("mcp:server-tool");
  });

  it("is never one of Anur's own, which become its prompts", () => {
    for (const own of [
      "/plan",
      "/plan add owners",
      "/deeper",
      "/execute",
      "/fact-check",
      "/check",
      "/draw",
    ])
      expect(agentCommand(own)).toBeNull();
  });

  it("is never a message that only has a slash in it", () => {
    expect(agentCommand("What does /compact do?")).toBeNull();
    expect(agentCommand("/ that was a typo")).toBeNull();
    // A pasted path isn't one: its name runs on into the next slash.
    expect(agentCommand("/Users/me/plan.md is the file")).toBeNull();
    expect(agentCommand("")).toBeNull();
  });
});

describe("the agent's commands and skills", () => {
  const c = (name: string, more: Partial<AgentCommand> = {}): AgentCommand => ({
    name,
    invoke: `/${name}`,
    description: null,
    hint: null,
    kind: null,
    from: null,
    ...more,
  });
  const offered = [
    c("compact"),
    c("plan"),
    c("pdf", { invoke: "$pdf", kind: "skill" }),
    c("model"),
  ];
  const run = (message: string, picked?: string) => {
    const r = commandOf(message, offered, picked);
    return r ? [r.command.invoke, r.input] : null;
  };

  it("run when a message starts with one it offers, with the words after it", () => {
    expect(run("/pdf report.pdf\nfor Ana")).toEqual(["$pdf", "report.pdf\nfor Ana"]);
    expect(run("  /compact ")).toEqual(["/compact", ""]);
  });

  it("leave every other slash as words", () => {
    for (const said of [
      "and/or",
      "Use /pdf here",
      "/Users/ana/notes.md is missing",
      "/pdfs",
      "`/pdf` is a skill",
      "1/2/2027",
      "/",
      "/ pdf",
    ])
      expect(run(said), said).toBeNull();
  });

  it("give way to Anur's own of the same name, unless picked as the agent's", () => {
    expect(run("/plan the launch")).toBeNull();
    expect(run("/plan the launch", "/plan")).toEqual(["/plan", "the launch"]);
    // Picked, then typed over: the words say what runs.
    expect(run("/pdf x", "/plan")).toBeNull();
  });

  it("are listed without what Anur has controls for, and skills are told apart", () => {
    expect(offeredCommands(offered).map((x) => x.name)).toEqual(["compact", "plan", "pdf"]);
    expect(offeredCommands([c("model", { from: "user" })])).toHaveLength(1);
    expect(isSkill(c("x", { from: "project" }))).toBe(true);
    expect(isSkill(c("x", { kind: "agent", from: "user" }))).toBe(false);
    expect(isSkill(c("compact"))).toBe(false);
  });
});
