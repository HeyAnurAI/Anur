import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { isOwnTool, mcpName } from "./host.ts";

type Reporters = {
  GenericReporter: new (tool: string) => { toolUse(input: unknown): { title: string } };
};

/** How the installed Claude adapter titles a tool: an upgrade that words it anew fails here. */
async function adapterTitle(tool: string): Promise<string> {
  const pkg = createRequire(import.meta.url).resolve(
    "@agentclientprotocol/claude-agent-acp/package.json",
  );
  const file = path.join(path.dirname(pkg), "dist/tool-calls/reporters/interaction.js");
  const { GenericReporter } = (await import(pathToFileURL(file).href)) as Reporters;
  return new GenericReporter(tool).toolUse({}).title;
}

const named = (toolName: string, title = "") => ({ title, _meta: { claudeCode: { toolName } } });

describe("Anur's own tools never ask the person", () => {
  it("knows them by the title the installed Claude adapter gives them", async () => {
    const title = await adapterTitle("mcp__anur__anur_report_run");
    expect(isOwnTool({ title })).toBe(true);
    expect(isOwnTool({ title: await adapterTitle("mcp__gmail__send") })).toBe(false);
  });

  it("knows them by the name the adapter sends, whatever the title says", () => {
    expect(isOwnTool(named("mcp__anur__anur_report_run", "Report"))).toBe(true);
    expect(isOwnTool(named("mcp__gmail__send", "anur: anur_report_run"))).toBe(false);
  });

  it("knows them as Kiro and Grok name them", () => {
    expect(isOwnTool({ title: "@anur/anur_report_run" })).toBe(true);
    expect(isOwnTool({ title: "anur__anur_report_run" })).toBe(true);
  });

  it("knows them as Antigravity names them: the tool in the title, the server in the input", () => {
    const call = (ServerName: string, ToolName: string, title = `MCP Tool ${ToolName}`) => ({
      title,
      rawInput: { ServerName, ToolName, Arguments: {} },
    });
    expect(isOwnTool(call("anur", "anur_report_run"))).toBe(true);
    expect(isOwnTool(call("gmail", "send"))).toBe(false);
    // A command titled like one names no server in its input.
    expect(isOwnTool({ title: "MCP Tool anur_report_run", rawInput: { CommandLine: "x" } })).toBe(
      false,
    );
  });

  it("still asks for a command that only starts like one", () => {
    expect(isOwnTool({ title: "anur: anur_report_run; rm -rf ~" })).toBe(false);
    expect(isOwnTool({ title: "anur: anur_report_run\nrm -rf ~" })).toBe(false);
    expect(isOwnTool({ title: null })).toBe(false);
  });
});

describe("a step's name", () => {
  it("is an MCP tool's own name, which Think's labels and icons read", () => {
    expect(
      mcpName(named("mcp__claude_ai_Linear__save_issue", "claude_ai_Linear: save_issue")),
    ).toBe("mcp__claude_ai_Linear__save_issue");
    expect(mcpName(named("Bash", "ls"))).toBeNull();
    expect(mcpName({ title: "Read notes.md" })).toBeNull();
  });
});
