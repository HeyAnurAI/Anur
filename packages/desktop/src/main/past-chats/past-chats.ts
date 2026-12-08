/**
 * Past chats from the agents Anur runs, read where each agent keeps them on
 * this Mac, so one can be attached to a map's chat as a Markdown transcript.
 * Claude Code: `<claude dir>/projects/<folder>/<session>.jsonl`.
 * Kiro: `~/.kiro/sessions/<hash>/<session>/session.json` and `messages.jsonl`.
 * Anur's own map chats run on these agents too, and are left out.
 */
import { open, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

export type ChatAgent = "claude-code" | "kiro";

export type PastChat = {
  agent: ChatAgent;
  /** The chat's file (Claude Code) or folder (Kiro): what `transcriptOf` reads. */
  id: string;
  title: string;
  /** The folder the chat ran in, when it says. */
  folder: string | null;
  /** When it last changed, ISO. */
  at: string;
};

export type Turn = { who: "person" | "agent"; text: string };

/** Only this many of an agent's latest chats are read for their titles. */
export const LATEST = 300;
/** How much of a chat's start and end is read to list it. */
const PEEK = 64 * 1024;

/** Prompts Anur writes for its own map chats begin with this. */
const ANUR_PROMPT = /^#\s*Anur:/;

async function peek(file: string): Promise<{ head: string; tail: string }> {
  const h = await open(file, "r");
  try {
    const { size } = await h.stat();
    const read = async (at: number, n: number) => {
      const buf = Buffer.alloc(n);
      const { bytesRead } = await h.read(buf, 0, n, at);
      return buf.subarray(0, bytesRead).toString("utf8");
    };
    const head = await read(0, Math.min(size, PEEK));
    const tail = size > PEEK ? await read(size - PEEK, PEEK) : "";
    return { head, tail };
  } finally {
    await h.close();
  }
}

/** Each whole JSON line; a line cut by a peek is skipped. */
function lines(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const l of text.split("\n")) {
    if (!l.startsWith("{")) continue;
    try {
      out.push(JSON.parse(l) as Record<string, unknown>);
    } catch {
      // Cut off at the peek's edge.
    }
  }
  return out;
}

/** A first line as a title: one line, at most 80 characters. */
export function titleFrom(text: string): string {
  const first = text.trim().split("\n")[0]?.trim() ?? "";
  return first.length > 80 ? `${first.slice(0, 79).trimEnd()}…` : first;
}

/** The text blocks of a message's content, joined. */
function textBlocks(content: unknown[]): string {
  return content
    .map((b) =>
      b && typeof b === "object" && (b as { type?: unknown }).type === "text"
        ? (b as { text?: unknown }).text
        : null,
    )
    .filter((t): t is string => typeof t === "string")
    .join("\n");
}

/** A Claude Code line's words from the person, or null when it isn't one they typed. */
function claudePersonText(e: Record<string, unknown>): string | null {
  if (e.type !== "user" || e.isMeta || e.isSidechain) return null;
  const content = (e.message as { content?: unknown } | undefined)?.content;
  const text =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? textBlocks(content as unknown[])
        : "";
  const t = text.trim();
  // Slash commands, their output and interruptions are Claude Code's, not the person's.
  if (!t || t.startsWith("<") || t.startsWith("[Request interrupted")) return null;
  return t;
}

function claudeAgentText(e: Record<string, unknown>): string | null {
  if (e.type !== "assistant" || e.isSidechain) return null;
  const content = (e.message as { content?: unknown } | undefined)?.content;
  if (!Array.isArray(content)) return null;
  const t = textBlocks(content as unknown[]).trim();
  return t || null;
}

/** The newest files first, at most `n`, with their change times. */
async function newest(files: string[], n: number) {
  const timed = await Promise.all(
    files.map(async (f) => ({ f, at: (await stat(f).catch(() => null))?.mtimeMs ?? 0 })),
  );
  return timed
    .filter((t) => t.at > 0)
    .sort((a, b) => b.at - a.at)
    .slice(0, n);
}

/** Claude Code's chats under `claudeDir`, newest first. */
export async function listClaudeCode(claudeDir: string, n = LATEST): Promise<PastChat[]> {
  const projects = path.join(claudeDir, "projects");
  const dirs = await readdir(projects, { withFileTypes: true }).catch(() => []);
  const files: string[] = [];
  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const inside = await readdir(path.join(projects, d.name)).catch(() => []);
    for (const f of inside) if (f.endsWith(".jsonl")) files.push(path.join(projects, d.name, f));
  }
  const out: PastChat[] = [];
  for (const { f, at } of await newest(files, n)) {
    const chat = await claudeChat(f, at);
    if (chat) out.push(chat);
  }
  return out;
}

/** One Claude Code chat, or null when it's empty or one of Anur's own. */
async function claudeChat(f: string, at: number): Promise<PastChat | null> {
  const { head, tail } = await peek(f).catch(() => ({ head: "", tail: "" }));
  const first = lines(head);
  const said = first.map(claudePersonText).find((t) => t !== null);
  if (!said || ANUR_PROMPT.test(said)) return null;
  const cwd = first.find((e) => typeof e.cwd === "string")?.cwd as string | undefined;
  if (cwd?.includes(`${path.sep}Application Support${path.sep}Anur`)) return null;
  // The person's name for it wins, then Claude Code's own, then their first words.
  let custom: string | null = null;
  let named: string | null = null;
  for (const e of [...first, ...lines(tail)]) {
    if (typeof e.customTitle === "string") custom = e.customTitle;
    else if (typeof e.aiTitle === "string") named = e.aiTitle;
    else if (e.type === "summary" && typeof e.summary === "string") named ??= e.summary;
  }
  return {
    agent: "claude-code",
    id: f,
    title: titleFrom(custom ?? named ?? said),
    folder: cwd ?? null,
    at: new Date(at).toISOString(),
  };
}

const kiroPersonText = (p: Record<string, unknown>) =>
  p.type === "user" && typeof p.content === "string" && p.content.trim() ? p.content.trim() : null;

/** Kiro's own words: what it said, never its reasoning. */
const kiroAgentText = (p: Record<string, unknown>) =>
  p.type === "assistant" && p.operationType === "Say" && typeof p.content === "string"
    ? p.content.trim() || null
    : null;

const payload = (e: Record<string, unknown>) =>
  (e.payload && typeof e.payload === "object" ? e.payload : e) as Record<string, unknown>;

/** Kiro's chats under `kiroDir` (`~/.kiro`), newest first. */
export async function listKiro(kiroDir: string, n = LATEST): Promise<PastChat[]> {
  const root = path.join(kiroDir, "sessions");
  const groups = await readdir(root, { withFileTypes: true }).catch(() => []);
  const files: string[] = [];
  for (const g of groups) {
    if (!g.isDirectory() || g.name.startsWith(".")) continue;
    for (const s of await readdir(path.join(root, g.name), { withFileTypes: true }).catch(
      () => [],
    )) {
      if (s.isDirectory() && !s.name.startsWith("."))
        files.push(path.join(root, g.name, s.name, "messages.jsonl"));
    }
  }
  const out: PastChat[] = [];
  for (const { f, at } of await newest(files, n)) {
    const chat = await kiroChat(f, at);
    if (chat) out.push(chat);
  }
  return out;
}

/** One Kiro chat, from its messages file, or null when it's empty or one of Anur's own. */
async function kiroChat(f: string, at: number): Promise<PastChat | null> {
  const dir = path.dirname(f);
  const { head } = await peek(f).catch(() => ({ head: "" }));
  const said = lines(head)
    .map(payload)
    .map(kiroPersonText)
    .find((t) => t !== null);
  if (!said || ANUR_PROMPT.test(said)) return null;
  type Meta = { title?: unknown; workspacePaths?: unknown };
  const meta: Meta = await readFile(path.join(dir, "session.json"), "utf8")
    .then((t) => JSON.parse(t) as Meta)
    .catch(() => ({}));
  const first: unknown = Array.isArray(meta.workspacePaths) ? meta.workspacePaths[0] : undefined;
  const title =
    typeof meta.title === "string" && meta.title && meta.title !== "New Session"
      ? meta.title
      : said;
  return {
    agent: "kiro",
    id: dir,
    title: titleFrom(title),
    folder: typeof first === "string" ? first : null,
    at: new Date(at).toISOString(),
  };
}

/** The chat `id` names, read on its own, or null when it isn't one to bring in. */
export async function chatAt(agent: ChatAgent, id: string): Promise<PastChat | null> {
  const file = agent === "kiro" ? path.join(id, "messages.jsonl") : id;
  const at = (await stat(file).catch(() => null))?.mtimeMs;
  if (!at) return null;
  return agent === "kiro" ? kiroChat(file, at) : claudeChat(file, at);
}

/** A chat's turns, the person's and the agent's words only, in order. */
export async function turnsOf(agent: ChatAgent, id: string): Promise<Turn[]> {
  const file = agent === "kiro" ? path.join(id, "messages.jsonl") : id;
  const all = lines(await readFile(file, "utf8"));
  const turns: Turn[] = [];
  for (const e of all) {
    const p = agent === "kiro" ? payload(e) : e;
    const person = agent === "kiro" ? kiroPersonText(p) : claudePersonText(p);
    const said = agent === "kiro" ? kiroAgentText(p) : claudeAgentText(p);
    const turn: Turn | null = person
      ? { who: "person", text: person }
      : said
        ? { who: "agent", text: said }
        : null;
    if (!turn) continue;
    // One reply in pieces, between tool calls, reads as one.
    const last = turns.at(-1);
    if (last && last.who === turn.who) last.text += `\n\n${turn.text}`;
    else turns.push(turn);
  }
  return turns;
}

/** A chat as Markdown the agent and the person can read: who said what, in order. */
export function transcript(o: {
  title: string;
  source: string;
  agentName: string;
  at: string | null;
  folder: string | null;
  turns: readonly Turn[];
}): string {
  const when = o.at ? ` from ${o.at.slice(0, 10)}` : "";
  const where = o.folder ? `, in ${o.folder}` : "";
  const body = o.turns
    .map((t) => `**${t.who === "person" ? "You" : o.agentName}:** ${t.text}`)
    .join("\n\n");
  return `# ${o.title}\n\nA ${o.source} chat${when}${where}, brought into Anur.\n\n${body}\n`;
}

/** A name for the transcript's file: the title, safe on every system. */
export function fileNameFor(title: string): string {
  const base =
    title
      .replace(/[\\/:*?"<>|#^[\]\n]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80)
      .trim() || "Chat";
  return `${base}.md`;
}

/** Whether `file` is inside `dir`, so a request can't read elsewhere. */
export function isInside(dir: string, file: string): boolean {
  const rel = path.relative(path.resolve(dir), path.resolve(file));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** Keep a transcript in `dir` under its title, a number added if taken; returns its path. */
export async function keepTranscript(
  dir: string,
  title: string,
  markdown: string,
): Promise<string> {
  const name = fileNameFor(title);
  const stem = name.replace(/\.md$/, "");
  for (let n = 1; ; n++) {
    const full = path.join(dir, n === 1 ? name : `${stem} ${String(n)}.md`);
    try {
      await writeFile(full, markdown, { flag: "wx" });
      return full;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
}
