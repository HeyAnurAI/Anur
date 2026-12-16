import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

/**
 * The link that opens a chat's session in the Claude Code app: a Code session in the
 * chat's folder, its prompt box holding `/resume` and what finds the session there.
 * The app has no link that resumes a session by itself (claude://code/new takes only
 * a folder and a prompt), and its /resume list searches titles, not session IDs: so
 * the session's own title when Claude Code gave it one, else its ID.
 */
export function claudeAppLink(
  folder: string,
  session: string | null,
  title: string | null = null,
): string {
  const q = new URLSearchParams({ folder });
  if (session) q.set("q", `/resume ${title ?? session}`);
  return `claude://code/new?${q.toString().replace(/\+/g, "%20")}`;
}

/** The folder Claude Code keeps a working folder's sessions in: its path, each other character a dash. */
export const projectDirName = (cwd: string) => cwd.replace(/[^a-zA-Z0-9]/g, "-");

/** A session's newest `ai-title` in one session file; null when it has none. */
function titleIn(text: string): string | null {
  let title: string | null = null;
  for (const line of text.split("\n")) {
    if (!line.includes('"ai-title"')) continue;
    try {
      const e = JSON.parse(line) as { type?: unknown; aiTitle?: unknown };
      if (e.type === "ai-title" && typeof e.aiTitle === "string" && e.aiTitle.trim())
        title = e.aiTitle.trim();
    } catch {
      // A line cut short as Claude Code writes it: the one before stands.
    }
  }
  return title;
}

/**
 * The title Claude Code last gave a session, as its /resume list shows it: the session's
 * newest `ai-title` line, looked for first in the project folder of `cwd`, where Claude Code
 * keeps the chat's folder's sessions, then in every other one. Null when none was written
 * yet, or the session isn't on this Mac.
 */
export async function sessionTitle(
  session: string,
  cwd: string | null = null,
  claudeDir = process.env.CLAUDE_CONFIG_DIR ?? path.join(homedir(), ".claude"),
): Promise<string | null> {
  const projects = path.join(claudeDir, "projects");
  const read = (dir: string) =>
    readFile(path.join(projects, dir, `${session}.jsonl`), "utf8").catch(() => null);
  // A Mac can have thousands of project folders: the chat's own is nearly always the one.
  const own = cwd ? projectDirName(cwd) : null;
  if (own) {
    const text = await read(own);
    if (text !== null) return titleIn(text);
  }
  const dirs = await readdir(projects).catch(() => [] as string[]);
  for (const dir of dirs) {
    if (dir === own) continue;
    const text = await read(dir);
    if (text !== null) return titleIn(text);
  }
  return null;
}
