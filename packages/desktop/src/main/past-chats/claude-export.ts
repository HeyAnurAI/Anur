/**
 * Chats from the Claude app or claude.ai, from the .zip Claude's Settings →
 * Privacy → Export data sends: its `conversations.json` lists every chat.
 */
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import type { Turn } from "./past-chats.ts";

const run = promisify(execFile);

export type ExportChat = { id: string; title: string; at: string; turns: Turn[] };

type Raw = {
  uuid?: unknown;
  name?: unknown;
  updated_at?: unknown;
  created_at?: unknown;
  chat_messages?: unknown;
};
type RawMessage = { sender?: unknown; text?: unknown; content?: unknown };

function textOf(m: RawMessage): string {
  if (Array.isArray(m.content)) {
    const parts = m.content
      .filter(
        (b): b is { type: "text"; text: string } =>
          !!b &&
          typeof b === "object" &&
          (b as { type?: unknown }).type === "text" &&
          typeof (b as { text?: unknown }).text === "string",
      )
      .map((b) => b.text);
    if (parts.length) return parts.join("\n").trim();
  }
  return typeof m.text === "string" ? m.text.trim() : "";
}

/** The chats in an export's `conversations.json`, newest first; empty ones left out. */
export function parseConversations(json: string): ExportChat[] {
  const list: unknown = JSON.parse(json);
  if (!Array.isArray(list)) return [];
  const out: ExportChat[] = [];
  for (const c of list as Raw[]) {
    if (typeof c.uuid !== "string" || !Array.isArray(c.chat_messages)) continue;
    const turns: Turn[] = [];
    for (const m of c.chat_messages as RawMessage[]) {
      const text = textOf(m);
      if (!text) continue;
      const who = m.sender === "human" ? "person" : m.sender === "assistant" ? "agent" : null;
      if (who) turns.push({ who, text });
    }
    if (!turns.length) continue;
    const at =
      typeof c.updated_at === "string"
        ? c.updated_at
        : typeof c.created_at === "string"
          ? c.created_at
          : "";
    const title =
      typeof c.name === "string" && c.name.trim() ? c.name.trim() : (turns[0]?.text ?? "Chat");
    out.push({ id: c.uuid, title, at, turns });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * The system's own program that prints one file from a zip: `unzip` on a Mac,
 * and on Windows its `tar`, which reads zips and has shipped with it since 2018.
 */
export function unzipCommand(
  zip: string,
  file: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): { command: string; args: string[] } {
  return platform === "win32"
    ? {
        command: path.win32.join(env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"),
        args: ["-xOf", zip, file],
      }
    : { command: "/usr/bin/unzip", args: ["-p", zip, file] };
}

/** An export's chats, read with the system's own unzip; null when it isn't Claude's export. */
export async function readExport(zip: string): Promise<ExportChat[] | null> {
  try {
    const { command, args } = unzipCommand(zip, "conversations.json");
    const { stdout } = await run(command, args, {
      maxBuffer: 1024 * 1024 * 1024,
      encoding: "utf8",
    });
    return stdout.trim() ? parseConversations(stdout) : null;
  } catch {
    return null;
  }
}
