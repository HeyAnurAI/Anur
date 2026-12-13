import { chmod, mkdir, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import {
  DecisionScope,
  decisionNamed,
  decisionWordingProblem,
  scopeFromWords,
  settleRule,
} from "@anur/core";
import { aboutFiles, filesFrom, type About } from "@anur/system";
import type { ToolAnswer } from "../threads/anur-socket.ts";
import { runActionAnswer } from "../../shared/run-action-tool.ts";
import { markedReport, marksFrom, type AgentMark } from "../threads/agent-marks.ts";
import { readSections } from "../threads/read-section.ts";
import { WEB_ACT_TOOL, WEB_OPEN_TOOL, WEB_READ_TOOL, webUrlOf } from "../../agent/tool-list.ts";
export type { AgentMark };
import {
  decisionsHome,
  repoRoot,
  type CommittedDecisions,
  type KeptEntry,
} from "../committed-decisions.ts";

/**
 * The tools an agent in the person's own terminal reaches through the
 * `/anur` skill (6.4 to 6.9). There is no thread: each call works on the
 * folder open in Anur's front window, reading docs as they are on disk.
 */

export type TerminalDeps = {
  /** The part or line files are about (23.1); the system's own lookup by default. */
  about?: (folder: string, files: string[]) => About | null;
  /** The folder open in the front window, and that window's id; null when none. */
  front: () => { folder: string; docs: string[]; webContentsId: number } | null;
  /**
   * Every open window's folder, the front one first. Decisions go to the one that
   * holds the session, whichever is in front; the front one alone when not given.
   */
  openFolders?: () => { folder: string; docs: string[] }[];
  outline: (folder: string, rel: string, text: string) => Promise<string | null>;
  /** Sections' marks set together; each one's heading path, or null when there's no such section. */
  mark: (
    folder: string,
    rel: string,
    text: string,
    marks: AgentMark[],
    /** Filled with why a mark wasn't set, beside each null. */
    why?: (string | null)[],
  ) => Promise<(string[] | null)[]>;
  bundle: (folder: string, rel: string, text: string, section: string) => Promise<string | null>;
  threads: (folder: string, rel: string, text: string) => Promise<string | null>;
  /** A section's links in and out (8.4); the title's when no section is named. */
  links: (folder: string, rel: string, text: string, section: string | null) => Promise<ToolAnswer>;
  /** anur_search_sections: sections across the folder with every word. */
  search: (words: string) => Promise<ToolAnswer>;
  propose: (
    folder: string,
    rel: string,
    text: string,
    section: string,
    body: string,
    summary: string | null,
  ) => Promise<string | null>;
  /** Make a doc with this text in the front window's folder; its path, or why not. */
  create: (
    webContentsId: number,
    name: string,
    markdown: string,
  ) => Promise<{ path: string } | { error: string }>;
  keepChat: (
    folder: string,
    rel: string,
    text: string,
    chat: {
      summary: string;
      transcript: string | null;
      inputs: {
        source: "file" | "fetch" | "command" | "mcp";
        label: string;
        ref: string;
        content: string | null;
      }[];
    },
  ) => Promise<string | null>;
  /**
   * Show a doc in the front window, at a section if given; a new map opens as its map.
   * False when nothing can show it, as with Anur closed.
   */
  open: (webContentsId: number, rel: string, section: string | null, view?: "map") => boolean;
  /**
   * Show a Markdown file outside the front window's folder, or reached through a
   * link into it, as Finder's Open With does: null once shown, else why not.
   * Absent with Anur closed.
   */
  openFile?: (file: string, section: string | null) => Promise<string | null>;
  /**
   * Open a page in a tab behind the one in front, in that window (`anur_web_open`);
   * absent with Anur closed, false when the person hasn't let agents use the browser.
   */
  openWeb?: (webContentsId: number, url: string) => boolean;
  /** Read one of the terminal's own pages (its Claude Code group) in that window (`anur_web_read`). */
  readWeb?: (webContentsId: number, args: unknown) => Promise<ToolAnswer>;
  /** Act on one of the terminal's own pages in that window (`anur_web_act`). */
  actWeb?: (webContentsId: number, args: unknown) => Promise<ToolAnswer>;
  /**
   * Run one of the app's actions (`anur_run_action`) on a doc in that window, shown as
   * its map first. Absent with Anur closed.
   */
  runAction?: (
    webContentsId: number,
    rel: string,
    call: { action: string; value: string | null; text: string | null; boxes: string[] },
  ) => Promise<{ ok: boolean; says: string }>;
  /** The front window's folder and the doc it shows; null when no window is open. */
  shown?: () => { folder: string; doc: string | null } | null;
  /** A section named by heading, as its heading path; null when there's none. */
  sectionPath: (
    folder: string,
    rel: string,
    text: string,
    section: string,
  ) => Promise<string[] | null>;
  /** Decisions and kept findings committed where the session works (23.4), from `base`. */
  committed: (base: string) => Pick<CommittedDecisions, "keep" | "keepFor" | "drop" | "all">;
  /** The person's name, as decisions show it. */
  me: () => Promise<string | null>;
  /** The session's transcript; Claude Code's own file for that folder unless given. */
  transcript?: (cwd: string) => Promise<string | null>;
};

/**
 * What the person typed in a Claude Code session, from its transcript: their
 * own messages, not tool results, command echoes or Claude Code's notes.
 */
export function personSaid(transcript: string | null): { id: string; text: string }[] {
  if (!transcript) return [];
  const out: { id: string; text: string }[] = [];
  transcript.split("\n").forEach((row, i) => {
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(row) as Record<string, unknown>;
    } catch {
      return;
    }
    if (o.type !== "user" || o.isMeta === true) return;
    const m = o.message as { role?: unknown; content?: unknown } | undefined;
    if (m?.role !== "user") return;
    const texts =
      typeof m.content === "string"
        ? [m.content]
        : Array.isArray(m.content)
          ? (m.content as { type?: unknown; text?: unknown }[]).flatMap((c) =>
              c.type === "text" && typeof c.text === "string" ? [c.text] : [],
            )
          : [];
    const id = typeof o.uuid === "string" ? o.uuid : `line-${String(i)}`;
    for (const t of texts) {
      // A slash command's own words, such as "/anur keep it at three": what follows the command is theirs.
      const args =
        /^\s*<command-(?:message|name)>[\s\S]*?<command-args>([\s\S]*?)<\/command-args>/.exec(
          t,
        )?.[1];
      if (args?.trim()) out.push({ id, text: args.trim() });
      else if (
        t.trim() &&
        !/^\s*<(command-|local-command|system-reminder)/.test(t) &&
        !t.startsWith("Caveat:")
      )
        out.push({ id, text: t });
    }
  });
  return out;
}

/** A doc named by path in the folder, full path, or name. */
function resolveDoc(folder: string, docs: string[], given: string): string | null {
  const g = given.trim();
  const rel = path.isAbsolute(g) ? path.relative(folder, g) : g.replace(/^\.?\//, "");
  const norm = rel.split(path.sep).join("/");
  const withMd = /\.md$/i.test(norm) ? norm : `${norm}.md`;
  const lower = withMd.toLowerCase();
  return (
    docs.find((d) => d.toLowerCase() === lower) ??
    docs.find((d) => d.toLowerCase().endsWith(`/${lower}`)) ??
    null
  );
}

/** The newest Claude Code transcript for a terminal's folder, as Claude Code files them. */
async function latestTranscript(cwd: string): Promise<string | null> {
  const dir = path.join(os.homedir(), ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"));
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".jsonl"));
  } catch {
    return null;
  }
  let best: { file: string; at: number } | null = null;
  for (const n of names) {
    const s = await stat(path.join(dir, n)).catch(() => null);
    if (s && (!best || s.mtimeMs > best.at)) best = { file: path.join(dir, n), at: s.mtimeMs };
  }
  return best ? conversationIn(best.file).catch(() => null) : null;
}

/**
 * A transcript's conversation, read a line at a time: the person's and the
 * agent's own text, without tool calls and their results. A long session's
 * file runs past what fits in one string (838 MB, 2026-12-06), and its
 * words are a small part of it.
 */
export async function conversationIn(file: string): Promise<string> {
  const kept: string[] = [];
  const lines = createInterface({ input: createReadStream(file, "utf8"), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.includes('"type":"user"') && !line.includes('"type":"assistant"')) continue;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const m = o.message as { role?: unknown; content?: unknown } | undefined;
    if (!m || (m.role !== "user" && m.role !== "assistant")) continue;
    const content =
      typeof m.content === "string"
        ? m.content
        : Array.isArray(m.content)
          ? (m.content as { type?: unknown; text?: unknown }[]).filter(
              (c) => c.type === "text" && typeof c.text === "string",
            )
          : [];
    if (typeof content !== "string" && content.length === 0) continue;
    kept.push(
      JSON.stringify({
        type: o.type,
        uuid: o.uuid,
        isMeta: o.isMeta,
        message: { role: m.role, content },
      }),
    );
  }
  return kept.join("\n");
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * A Markdown file the folder open in Anur doesn't list, named by its full path
 * or by a path from the session's folder: one elsewhere on the disk, or one
 * reached through a link (a symlink), which the folder's list doesn't follow.
 */
async function fileOutside(
  front: { folder: string; docs: string[] } | null,
  given: string,
  cwd: string | null,
): Promise<string | null> {
  if (front && resolveDoc(front.folder, front.docs, given)) return null;
  const home = given.startsWith("~/") ? path.join(os.homedir(), given.slice(2)) : given;
  const full = path.isAbsolute(home) ? home : cwd ? path.resolve(cwd, home) : null;
  if (!full) return null;
  for (const file of /\.(md|markdown)$/i.test(full) ? [full] : [`${full}.md`]) {
    const isFile = await stat(file).then(
      (s) => s.isFile(),
      () => false,
    );
    if (isFile) return file;
  }
  return null;
}

export function terminalHandler(d: TerminalDeps) {
  return async (tool: string, raw: unknown): Promise<ToolAnswer> => {
    const args = (raw ?? {}) as Record<string, unknown>;
    if (tool === "anur_shown") {
      const now = d.shown?.() ?? null;
      if (!now) return { error: "Anur shows no doc: it is closed, or no folder is open." };
      return {
        text: now.doc
          ? `Anur shows ${now.doc}, in the folder ${now.folder}.`
          : `Anur has the folder ${now.folder} open and shows no doc.`,
      };
    }
    const front = d.front();
    if (tool === "anur_open") {
      const given = str(args.doc);
      const at = str(args.section);
      const file = given ? await fileOutside(front, given, str(args._cwd)) : null;
      if (file) {
        if (!d.openFile)
          return {
            error: "Anur is closed, so it can't show the doc. Ask the person to open Anur.",
          };
        const why = await d.openFile(file, at);
        return why
          ? { error: `Anur couldn't open ${file}: ${why}` }
          : { text: `Opened ${file} in Anur${at ? `, at "${at}"` : ""}.` };
      }
    }
    // Recorded where the session works, whichever window is in front, or none (2026-12-10).
    if (
      tool === "anur_note_decision" ||
      tool === "anur_propose_finding" ||
      tool === "anur_drop_decision"
    )
      return decisionTool(d, tool, args, d.openFolders?.() ?? (front ? [front] : []));

    if (!front)
      return { error: "Anur has no folder open. Ask the person to open one, then try again." };
    const { folder, docs, webContentsId } = front;

    if (tool === WEB_READ_TOOL.name)
      return d.readWeb?.(webContentsId, args) ?? { error: "Anur can't read pages here." };
    if (tool === WEB_ACT_TOOL.name)
      return d.actWeb?.(webContentsId, args) ?? { error: "Anur can't use pages here." };
    if (tool === WEB_OPEN_TOOL.name) {
      const url = webUrlOf(args.url);
      if (!url) return { error: "Give the page's full http or https address." };
      return d.openWeb?.(webContentsId, url)
        ? { text: `Opened ${url} in a tab in Anur, behind the one the person is on.` }
        : {
            error:
              "Anur's browser is off for agents (Settings → Browser). Ask the person to switch it on.",
          };
    }

    if (tool === "anur_create_doc") {
      const name = str(args.name);
      const markdown = typeof args.markdown === "string" ? args.markdown : null;
      if (!name || markdown === null) return { error: "Give the doc a name and its Markdown." };
      // Checked first, so marks that can't be read leave no doc behind.
      const marks = Array.isArray(args.marks) && args.marks.length ? marksFrom(args) : [];
      if ("error" in marks) return marks;
      const made = await d.create(
        webContentsId,
        /\.md$/i.test(name) ? name : `${name}.md`,
        markdown,
      );
      if ("error" in made) return made;
      const summary = str(args.summary);
      if (summary) {
        const cwd = str(args._cwd);
        const inputs = Array.isArray(args.inputs) ? (args.inputs as Record<string, unknown>[]) : [];
        const kept = await Promise.all(
          inputs.flatMap((i) => {
            const ref = str(i.ref);
            if (!ref) return [];
            const kind = i.kind;
            return [
              (async () => {
                if (kind === "file") {
                  // Agents sometimes add a note after the path: "notes.txt — what it says".
                  const bare = ref.split(/\s+[—–-]\s+/)[0]?.replace(/^`|`$/g, "") ?? ref;
                  const full = path.isAbsolute(bare) ? bare : path.join(cwd ?? folder, bare);
                  const content = await readFile(full, "utf8").catch(() => null);
                  // Named as the chat would: relative to where it ran, else by its name.
                  const near = cwd ? path.relative(cwd, full) : null;
                  const label = near && !near.startsWith("..") ? near : path.basename(full);
                  return { source: "file" as const, label, ref: full, content };
                }
                if (kind === "url")
                  return { source: "fetch" as const, label: ref, ref, content: null };
                if (kind === "command")
                  return { source: "command" as const, label: `$ ${ref}`, ref, content: null };
                return { source: "mcp" as const, label: ref, ref, content: null };
              })(),
            ];
          }),
        );
        await d.keepChat(folder, made.path, markdown, {
          summary,
          transcript: cwd ? await latestTranscript(cwd) : null,
          inputs: kept,
        });
      }
      // The map opens with its marks already on its boxes.
      let marked = "";
      if (marks.length) {
        const text = await readFile(path.join(folder, made.path), "utf8").catch(() => markdown);
        const why: (string | null)[] = [];
        const at = await d.mark(folder, made.path, text, marks, why);
        const r = markedReport(made.path, marks, at, why);
        marked = [r.done, r.missing].filter(Boolean).join(" ");
      }
      const shown = d.open(webContentsId, made.path, null, "map");
      return {
        text: `Made ${made.path} in ${shown ? "Anur's open folder, and opened it" : folder}.${summary ? " This chat is kept on its title." : ""}${marked ? ` ${marked}` : ""}`,
      };
    }

    if (tool === "anur_search_sections") {
      const words = str(args.words);
      return words ? d.search(words) : { error: "Say which words to look for." };
    }

    const given = str(args.doc);
    if (!given) return { error: "Say which doc." };
    const rel = resolveDoc(folder, docs, given);
    if (!rel) return { error: `There's no ${given} in ${folder}.` };
    const text = await readFile(path.join(folder, rel), "utf8").catch(() => null);
    if (text === null) return { error: `${rel} couldn't be read.` };
    const section = str(args.section);

    if (tool === "anur_outline") {
      const out = await d.outline(folder, rel, text);
      return out ? { text: out } : { error: `${rel} couldn't be read as sections.` };
    }
    if (tool === "anur_set_mark") {
      const marks = marksFrom(args);
      if ("error" in marks) return marks;
      const why: (string | null)[] = [];
      const at = await d.mark(folder, rel, text, marks, why);
      const r = markedReport(rel, marks, at, why);
      return r.done
        ? { text: [r.done, r.missing].filter(Boolean).join(" ") }
        : { error: r.missing };
    }
    if (tool === "anur_list_threads") {
      const out = await d.threads(folder, rel, text);
      return out ? { text: out } : { error: `${rel} couldn't be read as sections.` };
    }
    if (tool === "anur_links") return d.links(folder, rel, text, section);
    if (tool === "anur_read_section") {
      if (!section) return { error: "Say which section, by its heading." };
      const more = Array.isArray(args.more)
        ? args.more.filter((m): m is string => typeof m === "string" && m.trim() !== "").slice(0, 9)
        : [];
      return readSections(text, rel, [section, ...more], false);
    }
    if (tool === "anur_section_bundle") {
      if (!section) return { error: "Say which section." };
      const out = await d.bundle(folder, rel, text, section);
      return out ? { text: out } : { error: `There's no section "${section}" in ${rel}.` };
    }
    if (tool === "anur_propose_preview") {
      const body = typeof args.text === "string" ? args.text : null;
      if (!section || body === null) return { error: "Say which section, and its new text." };
      const at = await d.propose(folder, rel, text, section, body, str(args.summary));
      return at
        ? {
            text: `Changed "${at}" in ${rel}.`,
          }
        : { error: `There's no section "${section}" in ${rel}.` };
    }
    if (tool === "anur_run_action") {
      const action = str(args.action);
      if (!action) return { error: "Give the action's ID, from the list." };
      if (!d.runAction)
        return { error: "Anur is closed, so it can't run an action. Ask the person to open Anur." };
      const done = await d.runAction(webContentsId, rel, {
        action,
        value: str(args.value),
        text: str(args.text),
        boxes: Array.isArray(args.boxes)
          ? args.boxes.filter((x): x is string => typeof x === "string")
          : [],
      });
      return done.ok ? { text: runActionAnswer(done) } : { error: runActionAnswer(done) };
    }
    if (tool === "anur_open")
      return d.open(webContentsId, rel, section)
        ? { text: `Opened ${rel} in Anur${section ? `, at "${section}"` : ""}.` }
        : { error: "Anur is closed, so it can't show the doc. Ask the person to open Anur." };
    return { error: `Anur has no tool ${tool}.` };
  };
}

/** Where the terminal's socket and token go: a file only this account can read (6.4). */
export async function writeTerminalFile(
  file: string,
  socket: string,
  token: string,
  /** Where the meaning model and this Mac's index are, so search by meaning works with Anur closed. */
  meaning?: { model: string; onnx: string; store: string },
  /** Agents may use Anur's browser: the terminal's MCP server lists `anur_web_open`. */
  browser = false,
): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await chmod(path.dirname(file), 0o700);
  const body = { socket, token, ...(meaning ? { meaning } : {}), ...(browser ? { browser } : {}) };
  await writeFile(file, JSON.stringify(body), {
    mode: 0o600,
  });
  await chmod(file, 0o600);
}

/** The open folder holding a session's folder, the deepest of several; null when none does. */
async function holdingFolder(
  open: readonly { folder: string; docs: string[] }[],
  cwd: string,
): Promise<{ folder: string; docs: string[]; at: string; dir: string } | null> {
  let best: { folder: string; docs: string[]; at: string; dir: string } | null = null;
  for (const f of open) {
    const at = await realpath(f.folder).catch(() => f.folder);
    const dir = path.relative(at, cwd);
    if (dir === ".." || dir.startsWith(`..${path.sep}`) || path.isAbsolute(dir)) continue;
    if (!best || at.length > best.at.length) best = { ...f, at, dir };
  }
  return best;
}

/**
 * Decisions and findings from a plain Claude Code session (23.4, 23.11),
 * written to the committed file where the session works: the doc's repo
 * when a doc is named, else the repo or folder the session is in. A
 * decision settles only on the person's own words, as in a thread; a
 * question or an unsure one, and every finding, waits for the person to
 * agree in the chat.
 */
async function decisionTool(
  d: TerminalDeps,
  tool: "anur_note_decision" | "anur_propose_finding" | "anur_drop_decision",
  args: Record<string, unknown>,
  open: readonly { folder: string; docs: string[] }[],
): Promise<ToolAnswer> {
  const asSent = str(args._cwd);
  // As git names it, through any symlink, so inside reads the same as with Anur closed.
  const cwd = asSent ? await realpath(asSent).catch(() => asSent) : null;
  // The open folder that holds the session, the deepest when several do, so which window
  // is in front never matters (2026-12-10); with no session folder, the front one.
  const holding = cwd
    ? await holdingFolder(open, cwd)
    : open[0]
      ? { ...open[0], at: open[0].folder, dir: "" }
      : null;
  if (!holding && !cwd)
    return { error: "Anur has no folder open. Ask the person to open one, then try again." };

  const given = str(args.doc);
  let doc: { rel: string; path: string[] } | null = null;
  if (given) {
    if (!holding)
      return {
        error: `${given} isn't in a folder open in Anur; leave out doc to record it for this repo.`,
      };
    const rel = resolveDoc(holding.folder, holding.docs, given);
    if (!rel) return { error: `There's no ${given} in ${holding.folder}.` };
    const text = await readFile(path.join(holding.folder, rel), "utf8").catch(() => null);
    const section = str(args.section);
    const at =
      text === null || !section ? [] : await d.sectionPath(holding.folder, rel, text, section);
    if (at === null) return { error: `There's no section "${section ?? ""}" in ${rel}.` };
    doc = { rel, path: at };
  }

  // Outside every open folder: the session's own repo, from its root, as offline.ts finds it.
  // Inside one: that folder, or the repo within it nearest above the session (decisionsHome),
  // except that a space sitting in a repo's subfolder hands a decision about no doc to its
  // repo's root, so recording never makes a .anur/ in a repo's subfolder.
  let base = holding?.folder ?? "";
  let dir = holding?.dir ?? "";
  if (cwd && (!holding || !doc)) {
    const within = holding
      ? await decisionsHome(holding.folder, path.join(holding.dir, ".anur-here"))
      : null;
    const repo = !holding
      ? await repoRoot(cwd)
      : within === path.resolve(holding.folder)
        ? await repoRoot(holding.at)
        : null;
    if (repo !== null && (!holding || repo !== holding.at)) {
      base = repo;
      dir = path.relative(repo, cwd);
    }
  }
  // Where the session is, from base as given, so files it names read from there.
  const sessionAt = path.join(base, dir);
  const store = d.committed(base);

  // Everywhere only when the person's words say so (2026-11-19 review).
  const everywhere =
    DecisionScope.safeParse(args.scope).data === "everywhere" &&
    scopeFromWords(str(args.quote) ?? "", "everywhere", undefined) === "everywhere";
  // The home folder's .anur/decisions/ holds what's kept for everywhere: a session there,
  // in no repo, would file a repo's decision as everyone's.
  if (!doc && !everywhere && tool !== "anur_drop_decision") {
    const home = await decisionsHome(base, path.join(dir, ".anur-here"));
    const mine = await realpath(os.homedir()).catch(() => os.homedir());
    if ((await realpath(home).catch(() => home)) === mine)
      return {
        error:
          "This session isn't in a repo, it's in the home folder, where decisions kept for every project live. Ask the person which repo it's for and record it from a session there, or, if their words say it holds everywhere, give scope everywhere.",
      };
  }
  // The part or line the files are about (23.1); the repo when they name none.
  const files = Array.isArray(args.about)
    ? args.about.filter((f): f is string => typeof f === "string")
    : [];
  const about: About | null =
    !doc && !everywhere && files.length
      ? (d.about ?? aboutFiles)(base, filesFrom(base, sessionAt, files))
      : null;
  const where = everywhere
    ? "every project"
    : doc
      ? `${doc.rel}${doc.path.length ? ` › ${doc.path.join(" › ")}` : ""}`
      : about
        ? about.kind === "part"
          ? `the ${about.on} part`
          : `the line ${about.on}`
        : "this repo";

  if (tool === "anur_drop_decision") {
    const id = str(args.id);
    if (!id) return { error: "Give the id Anur gave when it was recorded." };
    // Said only when something was taken back: "Taken back" for an ID that matched nothing left it in place (2026-12-09).
    return (await store.drop(doc ? doc.rel : path.join(dir, ".anur-here"), id))
      ? { text: "Taken back. It no longer reaches anyone's agent." }
      : {
          error: `No decision or finding with id ${id} is kept here. Give the id Anur gave when it was recorded, from the session it was recorded in.`,
        };
  }

  const confirmed = args.confirmed === true;
  const ref = `term-${randomUUID()}`;
  let entry: KeptEntry;
  if (tool === "anur_note_decision") {
    const quote = str(args.quote);
    const decision = str(args.decision);
    if (!quote || !decision) return { error: "Give the person's exact words and the decision." };
    const wording = decisionWordingProblem(decision);
    if (wording) return { error: wording };
    const said = personSaid(asSent ? await (d.transcript ?? latestTranscript)(asSent) : null);
    const rule = settleRule(quote, typeof args.confidence === "number" ? args.confidence : 0, said);
    if (rule.kind === "refuse") return { error: rule.reason };
    if (rule.kind === "propose" && !confirmed)
      return {
        text: `Not recorded yet: ${rule.why === "question" ? "their words read as a question" : "it may be a one-off"}. Ask the person in one line whether to keep "${decision}" as a decision; if they say yes, call again with confirmed: true.`,
      };
    // Going against one already kept here (18.4), named by its words as listed.
    const againstWords = str(args.against);
    let against: string | null = null;
    if (againstWords) {
      const kept = (await store.all(dir ? [dir] : [])).flatMap((e) =>
        e.kind === "decision" ? [{ id: e.id, claim: e.decision }] : [],
      );
      against = decisionNamed(againstWords, kept);
      if (!against)
        return {
          error: `No decision kept here reads "${againstWords}" alone. Give its words as CLAUDE.md or AGENTS.md lists them.`,
        };
    }
    entry = {
      kind: "decision",
      decision: decision.slice(0, 400),
      quote: quote.slice(0, 600),
      instead: str(args.instead)?.slice(0, 300) ?? null,
      until: str(args.until)?.slice(0, 200) ?? null,
      who: await d.me(),
      ...(against ? { against } : {}),
    };
  } else {
    const claim = str(args.claim);
    if (!claim) return { error: "Give the finding, one claim." };
    if (!confirmed)
      return {
        text: `Not kept yet: ask the person in one line whether to keep "${claim}" for later work on ${where}; if they say yes, call again with confirmed: true.`,
      };
    entry = { kind: "finding", claim: claim.slice(0, 600), source: str(args.source) };
  }
  // How far it reaches (18.3): the repo by default; with a doc, the doc unless the person's
  // words keep it to a section; or everywhere.
  const asked = DecisionScope.safeParse(args.scope).data;
  const scope =
    doc && entry.kind === "decision"
      ? scopeFromWords(str(args.quote) ?? "", asked, undefined)
      : asked;
  const id =
    scope === "everywhere"
      ? await store.keep(doc ? doc.rel : path.join(dir, ".anur-here"), "", ref, entry, "everywhere")
      : doc
        ? await store.keep(doc.rel, doc.path.join(" › "), ref, entry, scope ?? "doc")
        : await store.keepFor(dir, ref, entry, about);
  if (!id)
    return {
      error:
        "Anur couldn't tell whose file to write: set git's user.email in this repo, then try again.",
    };
  const disputes =
    entry.kind === "decision" && entry.against
      ? " It disagrees with the decision you named, so neither holds until someone picks one in Anur: tell the person both stand, and don't rely on either."
      : "";
  return {
    text: `Recorded on ${where}, in .anur/decisions/ so it's committed with the code and reaches the team's agents.${disputes} Tell the person in one line. To take it back, call anur_drop_decision with id ${ref}.`,
  };
}
