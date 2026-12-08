import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { parseConversations, readExport, unzipCommand } from "./claude-export.ts";
import {
  fileNameFor,
  isInside,
  listClaudeCode,
  listKiro,
  titleFrom,
  transcript,
  turnsOf,
} from "./past-chats.ts";

const jsonl = (rows: unknown[]) => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
const person = (text: string, extra: object = {}) => ({
  type: "user",
  cwd: "/Users/me/Research",
  message: { role: "user", content: text },
  ...extra,
});
const claude = (...blocks: object[]) => ({
  type: "assistant",
  message: { role: "assistant", content: blocks },
});

function claudeDir() {
  const dir = mkdtempSync(path.join(tmpdir(), "anur-cc-"));
  const proj = path.join(dir, "projects", "-Users-me-Research");
  mkdirSync(proj, { recursive: true });
  writeFileSync(
    path.join(proj, "a.jsonl"),
    jsonl([
      { type: "queue-operation" },
      person("<command-name>/clear</command-name>"),
      person("Map the patent landscape for robotic arms"),
      claude(
        { type: "thinking", thinking: "" },
        { type: "text", text: "Let's split it in three." },
      ),
      claude({ type: "tool_use", name: "Bash", input: {} }),
      { type: "user", message: { content: [{ type: "tool_result", content: "ok" }] } },
      claude({ type: "text", text: "Haptics, tracking, software." }),
      person("And Intuitive's force sensing?"),
      { type: "custom-title", customTitle: "Robotic arm patent research" },
    ]),
  );
  // One of Anur's own map chats: left out.
  writeFileSync(
    path.join(proj, "b.jsonl"),
    jsonl([person("# Anur: a thread on one section\n\nThis thread is about…")]),
  );
  // Nothing typed: left out.
  writeFileSync(path.join(proj, "c.jsonl"), jsonl([{ type: "queue-operation" }]));
  utimesSync(path.join(proj, "a.jsonl"), new Date("2026-11-30"), new Date("2026-11-30"));
  return dir;
}

function kiroDir() {
  const dir = mkdtempSync(path.join(tmpdir(), "anur-kiro-"));
  const s = path.join(dir, "sessions", "6f46", "sess_1");
  mkdirSync(s, { recursive: true });
  writeFileSync(
    path.join(s, "session.json"),
    JSON.stringify({ title: "Draft claims", workspacePaths: ["/Users/me/Patents"] }),
  );
  writeFileSync(
    path.join(s, "messages.jsonl"),
    jsonl([
      { payload: { type: "agent_note", content: "<session_context>" } },
      { payload: { type: "user", content: "Draft claims for the gripper" } },
      { payload: { type: "assistant", operationType: "Reasoning", content: "thinking…" } },
      { payload: { type: "assistant", operationType: "Say", content: "Here are three claims." } },
      { payload: { type: "tool_call", toolName: "read_file" } },
    ]),
  );
  // A session with only its summary file, and one of Anur's: both left out.
  mkdirSync(path.join(dir, "sessions", "6f46", "sess_2"));
  writeFileSync(path.join(dir, "sessions", "6f46", "sess_2", "session.json"), "{}");
  const anur = path.join(dir, "sessions", "6f46", "sess_3");
  mkdirSync(anur);
  writeFileSync(
    path.join(anur, "messages.jsonl"),
    jsonl([{ payload: { type: "user", content: "# Anur: a thread on one section" } }]),
  );
  return dir;
}

describe("past chats", () => {
  it("lists Claude Code chats by the person's name for them, leaving out Anur's and empty ones", async () => {
    const chats = await listClaudeCode(claudeDir());
    expect(chats).toEqual([
      expect.objectContaining({
        agent: "claude-code",
        title: "Robotic arm patent research",
        folder: "/Users/me/Research",
        at: "2026-11-30T00:00:00.000Z",
      }),
    ]);
  });

  it("lists Kiro chats by their title and folder, leaving out Anur's and empty ones", async () => {
    const chats = await listKiro(kiroDir());
    expect(chats.map((c) => [c.agent, c.title, c.folder])).toEqual([
      ["kiro", "Draft claims", "/Users/me/Patents"],
    ]);
  });

  it("keeps only what each side said, a reply in pieces read as one", async () => {
    const [cc] = await listClaudeCode(claudeDir());
    expect(await turnsOf("claude-code", cc?.id ?? "")).toEqual([
      { who: "person", text: "Map the patent landscape for robotic arms" },
      { who: "agent", text: "Let's split it in three.\n\nHaptics, tracking, software." },
      { who: "person", text: "And Intuitive's force sensing?" },
    ]);
    const [k] = await listKiro(kiroDir());
    expect(await turnsOf("kiro", k?.id ?? "")).toEqual([
      { who: "person", text: "Draft claims for the gripper" },
      { who: "agent", text: "Here are three claims." },
    ]);
  });

  it("writes a transcript that says where the chat came from", () => {
    expect(
      transcript({
        title: "Draft claims",
        source: "Kiro",
        agentName: "Kiro",
        at: "2026-11-19T10:00:00Z",
        folder: "/Users/me/Patents",
        turns: [
          { who: "person", text: "Draft claims" },
          { who: "agent", text: "Here." },
        ],
      }),
    ).toBe(
      "# Draft claims\n\nA Kiro chat from 2026-11-19, in /Users/me/Patents, brought into Anur.\n\n**You:** Draft claims\n\n**Kiro:** Here.\n",
    );
  });

  it("reads Claude's export, newest first, skipping empty chats", () => {
    const chats = parseConversations(
      JSON.stringify([
        {
          uuid: "1",
          name: "Old",
          updated_at: "2026-01-01",
          chat_messages: [{ sender: "human", text: "hi" }],
        },
        {
          uuid: "2",
          name: "",
          updated_at: "2026-11-27",
          chat_messages: [
            { sender: "human", content: [{ type: "text", text: "Robotic arms for training" }] },
            { sender: "assistant", text: "Let's map it." },
          ],
        },
        { uuid: "3", name: "Empty", updated_at: "2026-11-28", chat_messages: [] },
      ]),
    );
    expect(chats.map((c) => [c.id, c.title, c.turns.length])).toEqual([
      ["2", "Robotic arms for training", 2],
      ["1", "Old", 1],
    ]);
  });

  it("makes a safe file name and title, and keeps reads inside the agent's folder", () => {
    expect(fileNameFor('Plan: "v2" / next?')).toBe("Plan v2 next.md");
    expect(titleFrom(`${"a".repeat(100)}\nsecond line`)).toHaveLength(80);
    expect(isInside("/Users/me/.kiro", "/Users/me/.kiro/sessions/x")).toBe(true);
    expect(isInside("/Users/me/.kiro", "/Users/me/.ssh/id_rsa")).toBe(false);
    expect(isInside("/Users/me/.kiro", "/Users/me/.kiro/../.ssh")).toBe(false);
  });

  it("opens Claude's export .zip, and says no to a zip without conversations.json", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-export-"));
    writeFileSync(
      path.join(dir, "conversations.json"),
      JSON.stringify([
        {
          uuid: "1",
          name: "Gripper",
          updated_at: "2026-11-27",
          chat_messages: [{ sender: "human", text: "hi" }],
        },
      ]),
    );
    writeFileSync(path.join(dir, "other.txt"), "x");
    execFileSync("/usr/bin/zip", ["-q", "export.zip", "conversations.json"], { cwd: dir });
    execFileSync("/usr/bin/zip", ["-q", "other.zip", "other.txt"], { cwd: dir });
    expect((await readExport(path.join(dir, "export.zip")))?.map((c) => c.title)).toEqual([
      "Gripper",
    ]);
    expect(await readExport(path.join(dir, "other.zip"))).toBeNull();
  });
});

it("a zip is read with the system's own program: unzip on a Mac, tar on Windows", () => {
  expect(unzipCommand("/tmp/e.zip", "conversations.json", "darwin")).toEqual({
    command: "/usr/bin/unzip",
    args: ["-p", "/tmp/e.zip", "conversations.json"],
  });
  expect(
    unzipCommand("C:\\e.zip", "conversations.json", "win32", { SystemRoot: "D:\\Windows" }),
  ).toEqual({
    command: "D:\\Windows\\System32\\tar.exe",
    args: ["-xOf", "C:\\e.zip", "conversations.json"],
  });
});
