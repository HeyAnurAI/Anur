import type { KnownThreadLine } from "@anur/core";
import { describe, expect, it } from "vitest";
import { claudeResumeUrl, claudeSessionOf } from "./threads.ts";

/** A session line as the thread files hold it; only what Open in Claude reads is filled. */
const session = (id: string, dev: string, agent?: string) =>
  ({
    kind: "session",
    session: id,
    event: "started",
    dev,
    ...(agent ? { agent } : {}),
  }) as never as KnownThreadLine;

/** Transcripts on this Mac: those of s1, s2 and s3. */
const onThisMac = (s: string) => ["s1", "s2", "s3"].includes(s);

describe("Open in Claude", () => {
  it("opens the last conversation this Mac has, from Anur or Anur Dev alike", () => {
    const lines = [session("s1", "anur"), session("s2", "anur-dev"), session("s9", "mini")];
    expect(claudeSessionOf(lines, "claude-code", onThisMac)).toEqual({
      where: "here",
      session: "s2",
    });
  });

  it("says elsewhere when only another Mac has the conversation", () => {
    expect(claudeSessionOf([session("s9", "mini")], "claude-code", onThisMac)).toEqual({
      where: "elsewhere",
    });
  });

  it("offers nothing before the first turn, or on another agent", () => {
    expect(claudeSessionOf([], "claude-code", onThisMac)).toBeNull();
    expect(claudeSessionOf([session("s1", "anur", "codex")], "codex", onThisMac)).toBeNull();
  });

  it("skips a session on another agent when the chat came back to Claude Code", () => {
    const lines = [session("s1", "anur", "claude-code"), session("s2", "anur", "codex")];
    expect(claudeSessionOf(lines, "claude-code", onThisMac)).toEqual({
      where: "here",
      session: "s1",
    });
  });

  it("reads a line from before agents were recorded as Claude Code's", () => {
    expect(claudeSessionOf([session("s1", "anur")], "claude-code", onThisMac)?.where).toBe("here");
  });

  it("hands the Claude app the link Anur My Team uses", () => {
    expect(claudeResumeUrl("3f0c-9a")).toBe("claude://resume?session=3f0c-9a");
    expect(claudeResumeUrl("a&b=c")).toBe("claude://resume?session=a%26b%3Dc");
  });
});
