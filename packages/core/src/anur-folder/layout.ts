import { trimChars } from "../text/trim.ts";
import { z } from "zod";
import { FORMAT_VERSION } from "../format.ts";

/**
 * Where everything lives inside `.anur/` (Data Model, "`.anur/` on disk").
 * Paths are relative to `.anur/`, with forward slashes; desktop joins them
 * onto the folder. Every file that changes often has the writing device in
 * its name, so no file has two writers (but one Mac with two copies of a
 * folder: see `docs/anur-folder.md`, "Nobody is asked to merge `.anur/`").
 *
 *   .anur/
 *     format.json                  one format number
 *     .gitignore, .ignore          each "*"
 *     decisions/<person>.jsonl     committed with the code (23.2)
 *     personal/<person>.jsonl      a person's own rules for their agent: this Mac only
 *     open/<device>.json
 *     settings/<device>.json
 *     snapshots/<hash>
 *     snapshots/deleted/<device>.jsonl
 *     docs/<doc>/ids/<device>.jsonl
 *     docs/<doc>/layout/               looks only (see `ANUR_KINDS`):
 *       <device>.offsets.json            where boxes were moved on the map
 *       <device>.ink.json                pen strokes on the map
 *       <device>.tables.json             how wide a table's columns were dragged
 *     docs/<doc>/ink/<device>.json     (before 2026-12-10 only: ink is in layout/ now)
 *     docs/<doc>/marks/<device>.json   (before 2026-12-02 only: marks are in the headings now)
 *     docs/<doc>/threads/<thread>/<device>.jsonl
 *     docs/<doc>/inputs/<device>.jsonl
 *     docs/<doc>/previews/<device>/<preview>.json
 *     docs/<doc>/history/<section>/<device>.jsonl
 */
export const ANUR_DIR = ".anur";

/**
 * IDs become file and folder names, and `.anur/` can arrive from another
 * machine through sync or git, so a name must never climb out of its folder.
 */
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export function segment(kind: string, value: string): string {
  if (!SEGMENT.test(value))
    throw new Error(`unsafe ${kind} in an .anur/ path: ${JSON.stringify(value)}`);
  return value;
}

const seg = segment;

/**
 * The one folder for a doc's looks: how it is shown, never what it says or
 * what anyone decided. Everything in it can be deleted and the doc, its chats
 * and its decisions are whole; only how things were arranged is lost.
 */
const LOOKS_DIR = "layout";
/** Where a person's own rules for their agent live; listed in `DEVICE_ONLY`. */
export const PERSONAL_DIR = "personal";

const looksDir = (doc: string) => `docs/${seg("doc", doc)}/${LOOKS_DIR}`;

export const anurPaths = {
  format: () => "format.json",
  gitignore: () => ".gitignore",
  /** This folder is a space on this Mac (spaces): never committed, as each Mac chooses its own. */
  space: () => "space.json",
  attributes: () => ".gitattributes",
  /** A person's committed decisions and kept findings (23.2). */
  decisions: (person: string) => `decisions/${seg("person", person)}.jsonl`,
  /**
   * What a person keeps for themselves here: their rules for how their agent
   * works (`concerns: "work"`) and what their private chats kept. On this Mac,
   * never committed, never a teammate's (Harshit, 2026-12-11).
   */
  personal: (person: string) => `${PERSONAL_DIR}/${seg("person", person)}.jsonl`,
  ignore: () => ".ignore",
  open: (device: string) => `open/${seg("device", device)}.json`,
  /** Who uses a device: their handle and name, committed so teammates see names (people). */
  person: (device: string) => `people/${seg("device", device)}.json`,
  /** People added by name and each person's icon, from this device (owners). */
  peopleAdded: (device: string) => `people/added/${seg("device", device)}.json`,
  settings: (device: string) => `settings/${seg("device", device)}.json`,
  snapshot: (hash: string) => `snapshots/${seg("hash", hash)}`,
  deletedSnapshots: (device: string) => `snapshots/deleted/${seg("device", device)}.jsonl`,
  doc: (doc: string) => `docs/${seg("doc", doc)}`,
  ids: (doc: string, device: string) =>
    `docs/${seg("doc", doc)}/ids/${seg("device", device)}.jsonl`,
  /** Where people moved boxes on a doc's map (map/layout.ts). */
  layout: (doc: string, device: string) => `${looksDir(doc)}/${seg("device", device)}.offsets.json`,
  /** Pen strokes drawn on a doc's map. */
  ink: (doc: string, device: string) => `${looksDir(doc)}/${seg("device", device)}.ink.json`,
  /** Where ink was kept before 2026-12-10: read, and moved to `ink` when next written. */
  inkBefore: (doc: string, device: string) =>
    `docs/${seg("doc", doc)}/ink/${seg("device", device)}.json`,
  /** How wide people dragged each table's columns on the page (tables/widths.ts). */
  tableWidths: (doc: string, device: string) =>
    `${looksDir(doc)}/${seg("device", device)}.tables.json`,
  /** Each section's status and its owner, by section ID (map marks). */
  marks: (doc: string, device: string) =>
    `docs/${seg("doc", doc)}/marks/${seg("device", device)}.json`,
  thread: (doc: string, thread: string, device: string) =>
    `docs/${seg("doc", doc)}/threads/${seg("thread", thread)}/${seg("device", device)}.jsonl`,
  inputs: (doc: string, device: string) =>
    `docs/${seg("doc", doc)}/inputs/${seg("device", device)}.jsonl`,
  preview: (doc: string, device: string, preview: string) =>
    `docs/${seg("doc", doc)}/previews/${seg("device", device)}/${seg("preview", preview)}.json`,
  history: (doc: string, section: string, device: string) =>
    `docs/${seg("doc", doc)}/history/${seg("section", section)}/${seg("device", device)}.jsonl`,
} as const;

/**
 * What each thing in `.anur/` is, so the kinds stay apart as it grows (Harshit,
 * 2026-12-10: `.anur/` was thought to hold context and decisions only, and box
 * places had been sitting beside them unmarked).
 *
 * - knowledge: what was said, read, proposed and decided, and the IDs and
 *   history those hang on. What an agent's context is built from.
 * - looks: how a doc is shown: where a box was moved, what was drawn on the
 *   map, how wide a column is. Never read for context. All of it lives in a
 *   doc's `layout/` folder and nowhere else; a new one goes there.
 * - team: who the people are and how the folder is set up.
 * - device: one Mac's own, never committed.
 * - housekeeping: what makes `.anur/` a well-behaved folder.
 *
 * A path added to `anurPaths` without a kind fails the typecheck, and
 * `layout.test.ts` fails when a look sits outside `layout/` or anything else in it.
 */
export type AnurKind = "knowledge" | "looks" | "team" | "device" | "housekeeping";

export const ANUR_KINDS: Record<keyof typeof anurPaths, AnurKind> = {
  format: "housekeeping",
  gitignore: "housekeeping",
  attributes: "housekeeping",
  ignore: "housekeeping",
  space: "device",
  open: "device",
  personal: "device",
  decisions: "knowledge",
  snapshot: "knowledge",
  deletedSnapshots: "knowledge",
  doc: "knowledge",
  ids: "knowledge",
  marks: "knowledge",
  thread: "knowledge",
  inputs: "knowledge",
  preview: "knowledge",
  history: "knowledge",
  person: "team",
  peopleAdded: "team",
  settings: "team",
  layout: "looks",
  ink: "looks",
  inkBefore: "looks",
  tableWidths: "looks",
};

/** Whether a path inside `.anur/` is a doc's looks: under its `layout/` folder. */
export const isLooksPath = (relative: string) =>
  new RegExp(`^docs/[^/]+/${LOOKS_DIR}/`).test(relative);

/** Both ignore files hold "*": git and ripgrep skip the whole folder, and nothing at the folder root changes. */
export const IGNORE_ALL = "*\n";

/** What one Mac keeps for itself in `.anur/`: never committed, even when the rest is (18.10). */
export const DEVICE_ONLY = ["open/", "system/last-read.json", "space.json", `${PERSONAL_DIR}/`];

const DEVICE_ONLY_NOTE = "# Kept on each Mac, never committed";

/** True when the folder keeps `.anur/` out of git: its `.gitignore` has a "*" line. */
export function keepsAnurOut(gitignore: string | null): boolean {
  return gitignore?.split("\n").some((r) => r.trim() === "*") ?? false;
}

/**
 * `.anur/.gitignore` with the per-device files listed, the person's own
 * lines kept as they are; null when it needs no change.
 */
export function gitignoreWithDeviceOnly(current: string | null): string | null {
  const rows = (current ?? "").split("\n").map((r) => r.trim());
  const missing = DEVICE_ONLY.filter((d) => !rows.includes(d));
  if (!missing.length) return null;
  const body = !current ? "" : current.endsWith("\n") ? current : `${current}\n`;
  const note = rows.includes(DEVICE_ONLY_NOTE) ? [] : [DEVICE_ONLY_NOTE];
  return body + [...note, ...missing].join("\n") + "\n";
}

/** `.anur/` committed or kept out: the "*" line added or taken away, every other line kept. */
export function gitignoreCommitting(current: string | null, commit: boolean): string {
  const rows = (current ?? "").split("\n").filter((r) => r.trim() !== "*");
  const kept = trimChars(rows.join("\n"), "\n", "\n");
  const text = commit ? kept : ["*", kept].filter(Boolean).join("\n");
  return text ? `${text}\n` : "";
}

/** `.anur/.gitattributes`: GitHub collapses everything in `.anur/` in a PR's diff (18.12). */
const GENERATED = "** linguist-generated=true";
/**
 * Its logs only grow, a line at a time, and every reader orders lines by time and
 * counts each once by its ID. So where two copies both added lines, git keeps both
 * (its own `union` merge, in any git client) instead of asking a person to pick.
 */
const LOGS_KEEP_BOTH = "*.jsonl merge=union";
export const GENERATED_ATTRIBUTES = `${GENERATED}\n${LOGS_KEEP_BOTH}\n`;

/**
 * `.anur/.gitattributes` as it should be; null when it needs no change. A new
 * one gets both lines. One already there keeps the person's own lines, and
 * gains only the logs' merge line: without it, a pull can stop on Anur's files.
 */
export function attributesWithAnur(current: string | null): string | null {
  if (current === null) return GENERATED_ATTRIBUTES;
  if (current.split("\n").some((r) => r.trim() === LOGS_KEEP_BOTH)) return null;
  return `${current}${current === "" || current.endsWith("\n") ? "" : "\n"}${LOGS_KEEP_BOTH}\n`;
}

/**
 * `format.json`. Changes within one format number only add fields, so unknown
 * fields are kept; an app that finds a newer number opens the folder read-only.
 */
export const FormatFile = z.looseObject({ format: z.int().min(1) });
export type FormatFile = z.infer<typeof FormatFile>;

export function formatFileText(): string {
  return `${JSON.stringify({ format: FORMAT_VERSION })}\n`;
}

export type FolderAccess =
  | { mode: "writable"; format: number }
  | { mode: "read-only"; format: number | null; reason: string };

/** What a folder's `format.json` lets this app do. */
export function accessFor(formatJson: string): FolderAccess {
  let parsed: unknown;
  try {
    parsed = JSON.parse(formatJson);
  } catch {
    return {
      mode: "read-only",
      format: null,
      reason: ".anur/format.json is not valid JSON; Anur won't overwrite it.",
    };
  }
  const result = FormatFile.safeParse(parsed);
  if (!result.success) {
    return {
      mode: "read-only",
      format: null,
      reason: ".anur/format.json has no format number; Anur won't overwrite it.",
    };
  }
  const { format } = result.data;
  if (format > FORMAT_VERSION) {
    return {
      mode: "read-only",
      format,
      reason: `This folder uses Anur format ${String(format)}; this app reads up to ${String(FORMAT_VERSION)}. Update Anur to edit it.`,
    };
  }
  return { mode: "writable", format };
}
