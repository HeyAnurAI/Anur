import { describe, expect, it } from "vitest";
import { toolProblems, type ToolState } from "./tool-check.ts";

const step = (name: string) => ({ path: ["Launch week", name] });

describe("check before start (38.26)", () => {
  const tools: ToolState[] = [
    { name: "claude.ai Gmail", state: "ready" },
    { name: "plugin:design:gmail", state: "failed" },
    { name: "plugin:design:figma", state: "sign-in" },
    { name: "claude.ai Linear", state: "sign-in" },
    { name: "plugin:eng:github", state: "failed" },
    { name: "claude.ai Notion", state: "starting" },
  ];

  it("names a task whose tool needs sign-in, and no server for it is ready", () => {
    expect(
      toolProblems(
        [step("Cover image in Figma"), step("File the Linear issue"), step("Open the GitHub PR")],
        tools,
      ),
    ).toEqual([
      {
        path: ["Launch week", "Cover image in Figma"],
        tool: "Figma",
        why: "sign-in",
        connect: null,
      },
      {
        path: ["Launch week", "File the Linear issue"],
        tool: "Linear",
        why: "sign-in",
        connect: "https://claude.ai/settings/connectors",
      },
    ]);
  });

  it("says nothing when one is ready or starting, one only failed, none at all, or no tool", () => {
    expect(
      toolProblems(
        [
          step("Email the list"),
          step("Write the Notion page"),
          step("Post it in Slack"),
          step("Write the tagline"),
        ],
        tools,
      ),
    ).toEqual([]);
    expect(toolProblems([step("Cover image in Figma")], [])).toEqual([]);
  });

  it("matches a renamed connector by whole words, and checks only a tool the task names", () => {
    const slack: ToolState[] = [
      { name: "claude.ai Slack 2b63e330", state: "ready" },
      { name: "plugin:productivity:slack", state: "sign-in" },
    ];
    expect(toolProblems([step("Post it in Slack")], slack)).toEqual([]);
    const gmail: ToolState[] = [{ name: "claude.ai Gmail", state: "sign-in" }];
    // "Email the team" could be any mail: no guess at Gmail.
    expect(toolProblems([step("Email the team")], gmail)).toEqual([]);
    expect(toolProblems([step("Email the team in Gmail")], gmail)).toHaveLength(1);
  });
});
