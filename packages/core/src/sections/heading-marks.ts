import type {
  HexColor,
  MarkKey,
  NamedColor,
  SectionColor,
  SectionMarks,
  SectionPriority,
  SectionStatus,
} from "../map/marks.ts";
import { isHexColor, issueKey } from "../map/marks.ts";
import type { TextEdit } from "./bullets.ts";
import { BULLET_LINE, buildSectionTree, isBullet, type SectionNode } from "./tree.ts";

/**
 * A section's marks are written at the end of its heading, so Obsidian and
 * GitHub show them too: `## Add WaitList ✅ @itduyduc 🔺`. Status, then owner
 * (the handle, which never changes, as an `owner` property keeps it), then
 * priority. The signs are Duy's own markers (a dotted circle for Pending, as the map draws it) and the Obsidian Tasks plugin's
 * priorities (Duy, 2026-12-02).
 */
export const STATUS_SIGN: Record<SectionStatus, string> = {
  pending: "◌",
  in_progress: "◐",
  quarter: "◐",
  three_quarters: "◐",
  done: "✅",
  blocked: "⛔",
  cancelled: "❌",
};

export const PRIORITY_SIGN: Record<SectionPriority, string> = {
  "one-thing": "🔺",
  high: "⏫",
  medium: "🔼",
  low: "🔽",
};

const SIGN_STATUS: Record<string, SectionStatus> = {
  "◌": "pending",
  "◐": "in_progress",
  // In progress before 2026-12-18 (Harshit, 38.29): still read, written as ◐ from then on.
  "🚧": "in_progress",
  "✅": "done",
  "⛔": "blocked",
  "❌": "cancelled",
};
/** How a plan runs at a box (38.18), signs picked by Harshit on 2026-12-17. */
export const TOGETHER_SIGN = "⇉";
/** Ask me, removed 2026-12-19: read and dropped, so an old heading's words stay its own. */
const RETIRED_SIGNS = ["✋"];
const SIGN_RUN: Record<string, "together"> = {
  [TOGETHER_SIGN]: "together",
};
const SIGN_PRIORITY = Object.fromEntries(
  Object.entries(PRIORITY_SIGN).map(([k, v]) => [v, k as SectionPriority]),
) as Record<string, SectionPriority>;
/** A box's named color (36.3) as a colored square, so Obsidian and GitHub show it too. */
export const COLOR_SIGN: Record<NamedColor, string> = {
  red: "🟥",
  orange: "🟧",
  yellow: "🟨",
  green: "🟩",
  blue: "🟦",
  purple: "🟪",
  brown: "🟫",
  gray: "⬛",
};
/** A color of the person's own has no square: it is a comment, which GitHub and Obsidian's reading view hide. */
const HEX_AT_END = /(^|\s)<!--\s*(#[0-9a-fA-F]{6})\s*-->$/u;
const colorText = (c: SectionColor) => (isHexColor(c) ? `<!-- ${c} -->` : COLOR_SIGN[c]);
const SIGN_COLOR = Object.fromEntries(
  Object.entries(COLOR_SIGN).map(([k, v]) => [v, k as NamedColor]),
) as Record<string, NamedColor>;
const SIGNS = [
  ...RETIRED_SIGNS,
  ...Object.keys(SIGN_RUN),
  ...Object.keys(SIGN_STATUS),
  ...Object.keys(SIGN_PRIORITY),
  ...Object.keys(SIGN_COLOR),
];

/** A due date at the end, as the Obsidian Tasks plugin writes one: `📅 2027-04-14` (35.4). */
const DUE_AT_END = /(^|\s)📅\uFE0F?\s*(\d{4}-\d{2}-\d{2})$/u;
export const DUE_SIGN = "📅";

/**
 * A linked issue at the end, as a Markdown link named by its number, which its
 * address holds too: `[PIC-128](https://linear.app/team/issue/PIC-128/...)`
 * (Duy, 2026-12-08). Any task tracker's issue reads the same way, such as
 * `[PROJ-12](https://acme.atlassian.net/browse/PROJ-12)`.
 */
const ISSUE_AT_END = /(^|\s)\[([A-Z0-9]+-\d+)\]\((https:\/\/[^\s()]+)\)$/u;

/** `@handle` at the end; a name with spaces is written with `_` (handles never have one). */
const OWNER_AT_END = /(^|\s)@([\p{L}\p{N}][\p{L}\p{N}._-]*)$/u;

/**
 * A heading's words and the marks at their end. `end` is where the words stop
 * in `words`; a heading that is only signs keeps them as its words.
 */
export function splitMarks(words: string): { words: string; end: number; marks: SectionMarks } {
  const marks: SectionMarks = {};
  let rest = words.replace(/\s+$/, "");
  for (;;) {
    const bare = rest.replace(/️$/, "");
    const sign = SIGNS.find((s) => bare.endsWith(s));
    if (sign) {
      const status = SIGN_STATUS[sign];
      const priority = SIGN_PRIORITY[sign];
      const color = SIGN_COLOR[sign];
      const run = SIGN_RUN[sign];
      if (RETIRED_SIGNS.includes(sign)) {
        // Only before another mark, as Ask me was written; last, it is the person's own word.
        if (Object.keys(marks).length === 0) break;
      } else if (run && !marks[run]) marks[run] = "on";
      else if (status && !marks.status) marks.status = status;
      else if (priority && !marks.priority) marks.priority = priority;
      else if (color && !marks.color) marks.color = color;
      else break;
      rest = bare.slice(0, -sign.length).replace(/\s+$/, "");
      continue;
    }
    const hex = HEX_AT_END.exec(rest);
    if (hex?.[2] && !marks.color) {
      marks.color = hex[2].toLowerCase() as HexColor;
      rest = rest.slice(0, hex.index).replace(/\s+$/, "");
      continue;
    }
    const due = DUE_AT_END.exec(rest);
    if (due?.[2] && !marks.due) {
      marks.due = due[2];
      rest = rest.slice(0, due.index).replace(/\s+$/, "");
      continue;
    }
    const issue = ISSUE_AT_END.exec(rest);
    if (issue?.[3] && !marks.issue && issueKey(issue[3]) === issue[2]) {
      marks.issue = issue[3];
      rest = rest.slice(0, issue.index).replace(/\s+$/, "");
      continue;
    }
    const owner = OWNER_AT_END.exec(rest);
    if (owner?.[2] && !marks.owner) {
      marks.owner = owner[2].replace(/_/g, " ");
      rest = rest.slice(0, owner.index).replace(/\s+$/, "");
      continue;
    }
    break;
  }
  if (!/\S/.test(rest)) {
    const all = words.replace(/\s+$/, "");
    return { words: all, end: all.length, marks: {} };
  }
  return { words: rest, end: rest.length, marks };
}

/** Whether a person's key can be written as an owner mark and read back the same: `@Duy_Tran`, never `@a@b.com`. */
export function ownerWritable(owner: string): boolean {
  const at = `@${owner.trim().replace(/\s+/g, "_")}`;
  return OWNER_AT_END.exec(at)?.index === 0 && at.length > 1;
}

/**
 * The marks as written after a heading's words; empty when it has none. The color
 * goes before the due date, which the Obsidian Tasks plugin reads at the very end.
 */
export function marksText(marks: SectionMarks): string {
  return [
    marks.together ? TOGETHER_SIGN : undefined,
    marks.status ? STATUS_SIGN[marks.status] : undefined,
    // An owner that wouldn't read back is left out, or its text would join the heading's name.
    marks.owner && ownerWritable(marks.owner)
      ? `@${marks.owner.trim().replace(/\s+/g, "_")}`
      : undefined,
    marks.priority ? PRIORITY_SIGN[marks.priority] : undefined,
    marks.color ? colorText(marks.color) : undefined,
    marks.issue ? `[${issueKey(marks.issue) ?? "issue"}](${marks.issue})` : undefined,
    marks.due ? `${DUE_SIGN} ${marks.due}` : undefined,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Where a section's heading words are, and where its marks after them end:
 * positions in `text`. Null for a section with no heading (the title of a doc
 * without one).
 */
export function headingParts(
  text: string,
  s: SectionNode,
): { from: number; to: number; marksTo: number; marks: SectionMarks } | null {
  const h = s.headingRange;
  if (!h) return null;
  const nl = text.indexOf("\n", h.from);
  let lineTo = nl < 0 || nl > h.to ? h.to : nl;
  if (lineTo > h.from && text[lineTo - 1] === "\r") lineTo -= 1;
  const line = text.slice(h.from, lineTo);
  let at: number;
  let content: string;
  if (isBullet(s)) {
    const m = BULLET_LINE.exec(line);
    if (!m) return null;
    at = (m[1] ?? "").length + (m[2] ?? "").length + (m[3] ?? "").length + (m[4] ?? "").length;
    content = m[5] ?? "";
  } else {
    const atx = /^(\s{0,3}#{1,6}(?:[ \t]+|$))(.*?)([ \t]+#+[ \t]*|[ \t]*)$/.exec(line);
    if (atx) {
      at = (atx[1] ?? "").length;
      content = atx[2] ?? "";
    } else {
      // A setext heading: its words are its first line.
      const lead = line.length - line.trimStart().length;
      at = lead;
      content = line.slice(lead).replace(/\s+$/, "");
    }
  }
  const split = splitMarks(content);
  const from = h.from + at;
  return {
    from,
    to: from + split.end,
    marksTo: from + content.replace(/\s+$/, "").length,
    marks: split.marks,
  };
}

/** A change to a section's marks: a value sets one, null clears it, one left out stays. */
export type MarksPatch = { [K in MarkKey]?: SectionMarks[K] | null | undefined };

/** The edit that writes `patch` into a section's heading; null when nothing changes. */
export function marksEdit(text: string, s: SectionNode, patch: MarksPatch): TextEdit | null {
  const parts = headingParts(text, s);
  if (!parts) return null;
  const pick = <K extends MarkKey>(k: K): SectionMarks[K] | undefined => {
    const v: SectionMarks[K] | null | undefined = patch[k];
    return v === undefined ? parts.marks[k] : v === null ? undefined : v;
  };
  const status = pick("status");
  const owner = pick("owner");
  const priority = pick("priority");
  const due = pick("due");
  const color = pick("color");
  const issue = pick("issue");
  const together = pick("together");
  const next: SectionMarks = {
    ...(together ? { together } : {}),
    ...(status ? { status } : {}),
    ...(owner ? { owner } : {}),
    ...(priority ? { priority } : {}),
    ...(color ? { color } : {}),
    ...(issue ? { issue } : {}),
    ...(due ? { due } : {}),
  };
  const written = marksText(next);
  const insert = written ? ` ${written}` : "";
  if (text.slice(parts.to, parts.marksTo) === insert) return null;
  return { from: parts.to, to: parts.marksTo, insert };
}

export type IssueMarks = Pick<MarksPatch, "status" | "owner" | "priority" | "due">;

/**
 * `text` with the marks of every heading linked to one of these issues set
 * to what its issue holds, by issue address, so every reader of the file sees it.
 */
export function withIssueMarks(
  text: string,
  fileName: string,
  patches: ReadonlyMap<string, IssueMarks>,
): string {
  // One heading at a time, each on the text the last one left: a heading's offsets move.
  for (let from = 1; ;) {
    const sections = buildSectionTree(text, { fileName }).sections;
    let edited = false;
    for (let i = from; i < sections.length && !edited; i++) {
      const s = sections[i];
      const patch = s?.marks?.issue ? patches.get(s.marks.issue) : undefined;
      const edit = s && patch ? marksEdit(text, s, patch) : null;
      from = i + 1;
      if (!edit) continue;
      text = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
      edited = true;
    }
    if (!edited) return text;
  }
}
