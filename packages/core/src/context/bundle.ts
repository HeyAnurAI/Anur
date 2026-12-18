import { RESULT_LINE } from "../runs/pipeline/index.ts";
import { inputsBlock } from "../threads/captured.ts";
import { formatPath, type Range } from "../sections/section.ts";
import { bulletBlock, bulletText, indentLines, sectionText } from "../sections/bullets.ts";
import {
  DEEPEST_HEADING,
  isBullet,
  tasksUnder,
  type SectionNode,
  type SectionTree,
} from "../sections/tree.ts";
import { marksText } from "../sections/heading-marks.ts";

/**
 * A thread's section bundle (task 3.4; Data Model, "What a person sees and
 * what an agent gets"): the Markdown a thread's first turn starts from.
 *
 * Which parts go in is decided by `BUNDLE_RULES`, held as data, so a variant
 * of the rules is a change to that list, not to this code. The same parts
 * drive the thread's reads line, so what is shown is exactly what is sent.
 */

/** One part of the bundle, as the reads line lists it. */
export type BundlePart = {
  kind: "ancestor" | "section" | "siblings" | "outline" | "full" | "brief" | "linked" | "notes";
  /** What the reads line says it is: the section's heading, "Sibling sections" or "The rest of the doc". */
  label: string;
  /** How much of it: "its text", "its outline". */
  detail: string;
  text: string;
};

/** How many of the folder's other notes a bundle names; a few hundred tokens. */
export const NOTES_CAP = 50;

/** The folder's notes but `rel`, those beside it first, then the most recently changed. */
export function notesNearest(
  rel: string,
  docs: readonly string[],
  changed: (doc: string) => number,
): string[] {
  const dirOf = (d: string) => d.slice(0, d.lastIndexOf("/") + 1);
  const here = dirOf(rel);
  return docs
    .filter((d) => d !== rel)
    .sort(
      (a, b) =>
        Number(dirOf(b) === here) - Number(dirOf(a) === here) ||
        changed(b) - changed(a) ||
        a.localeCompare(b),
    );
}

/**
 * One block of the bundle as sent, by its heading, so a later turn can send only the blocks
 * that changed (bundle-changes.ts). `doc` blocks are the doc's own text: the agent's working
 * copy is its view of them.
 */
export type BundleBlock = { key: string; text: string; doc: boolean };

export type Bundle = { markdown: string; parts: BundlePart[]; blocks: BundleBlock[] };

export type BundleRule =
  /** The own text of each section from the title down to the parent: not their subtrees. */
  | "ancestors-own-text"
  /** The section's whole subtree. */
  | "section-subtree"
  /** Each sibling's heading and first line. */
  | "siblings-outline"
  /**
   * The whole doc as an outline: every section's heading and first line,
   * where this section sits marked. Its full text, and its inputs, are one
   * call away; decided text is the current doc, never another thread's chat
   * (decided 2026-11-17).
   */
  | "doc-outline"
  /**
   * Every other section in full: its heading and its own text, in the
   * doc's order. Past the budget it falls back to the outline.
   */
  | "doc-full"
  /** The header asks the agent to read any section that could set a rule for its answer. */
  | "fetch-hint";

/**
 * The rules for a thread on one section, in the order their parts are sent:
 * the rest of the doc in full within the budget, else as an outline with a
 * hint to read any section that could set a rule. Chosen after the context
 * eval (decided 2026-11-17): the outline alone lost rules past a section's
 * first line; full text and a fetch hint each kept them every time.
 */
export const BUNDLE_RULES: readonly BundleRule[] = [
  "ancestors-own-text",
  "section-subtree",
  "doc-full",
  "fetch-hint",
];

export type BundleInput = {
  /** The doc's text, and its section tree built from that text. */
  text: string;
  tree: SectionTree;
  /** The section the thread is on, by index in the tree. */
  index: number;
  /** The doc's path in the folder, for the header. */
  docPath: string;
  /** Where this thread's working copy of the doc is; the header tells the agent to edit there. */
  workingCopy?: string | null;
  rules?: readonly BundleRule[];
  /**
   * How many characters "doc-full" may add before it falls back to the
   * outline: a third of the model's window, from `budgetFor`.
   */
  budget?: number;
  /**
   * Inputs earlier threads picked up on this section or the sections above
   * it (4.4), listed by name; the agent reads one with anur_read_input.
   */
  inputs?: readonly { label: string; source: string; trust: "trusted" | "untrusted" }[];
  /**
   * Text the agent gets in place of an embed line, such as a base's table
   * for `![[Ideas.base]]` (4.11), by the embed's target. Counted in the budget.
   */
  embeds?: ReadonlyMap<string, string>;
  /** Lines plugins' context providers add for this section (group 19), each under its label. */
  extra?: readonly { label: string; lines: readonly string[] }[];
  /**
   * The sections this section links to in other docs, one link deep, in
   * reading order (group 8): each with its label ("Pricing.md › Plans"),
   * its path in the folder and its text. What fits the budget left after
   * the doc goes in; the rest are named as left out, farthest first.
   */
  linked?: readonly { label: string; path: string; text: string; nameOnly?: boolean }[];
  /** Links in this section that go nowhere, as written: "Spec#Plans". */
  broken?: readonly string[];
  /**
   * The folder's other notes, by path, nearest first: named so the agent
   * knows they exist (found 2026-12-05: asked from a home note, a thread
   * answered "zero books" from it alone). Past NOTES_CAP, only a count.
   */
  notes?: readonly string[];
  /**
   * Findings people kept on this section or the sections above it (16.1):
   * claims earlier threads established, each with its source.
   */
  /**
   * Findings and decisions kept on this section and above (16.1): a finding
   * stands on a source; a decision on a person, by name, with what it
   * replaced and when it stops holding.
   */
  /**
   * A plain chat, not an Execute or Check run: only a chat moves a task's status as it does the
   * work. A run's status comes from its report (anur_report_run), so it isn't told to (2026-12-11).
   */
  chat?: boolean;
  /** An Execute on a box with tasks under it (38.7): its own part only, its tasks left to their runs. */
  ownOnly?: boolean;
  findings?: readonly {
    claim: string;
    source: string | null;
    section: string;
    by?: "source" | "person";
    who?: string | null;
    when?: string | null;
    instead?: string | null;
    until?: string | null;
    /** "work": how the agent works, never what the doc says. */
    concerns?: "work" | "subject";
    /** Another decision here that goes against this one (18.4): neither holds until a person picks. */
    disputed?: { claim: string; who: string | null } | null;
  }[];
};

/** An embed line on its own: `![[target]]`, the target without its alias. */
const EMBED_LINE = /^[ \t]*!\[\[([^\]|]+)(?:\|[^\]]*)?\]\][ \t]*$/gm;

/** Each embed line the map knows replaced by its text. */
export function expandEmbeds(markdown: string, embeds: ReadonlyMap<string, string>): string {
  if (embeds.size === 0) return markdown;
  return markdown.replace(EMBED_LINE, (line, target: string) => embeds.get(target.trim()) ?? line);
}

/** Every embed target on a line of its own in `markdown`, such as "Ideas.base#Open". */
export function embedTargets(markdown: string): string[] {
  return [...markdown.matchAll(EMBED_LINE)].flatMap((m) => (m[1] ? [m[1].trim()] : []));
}

/**
 * The most of the rest of a doc that goes in full, about 15,000 tokens; a
 * longer doc goes as its outline, with the hint to read any section that
 * could set a rule. The head-to-head eval (16.5, 2026-11-18) found a
 * 2,300-line doc sent whole cost about two and a half times what Claude
 * Code spent on the same tasks, for the same quality: the agent reads the
 * sections it needs.
 */
export const DOC_FULL_MAX = 60_000;

/** About a third of a 200,000-token context window, at roughly four characters a token. */
export const FULL_TEXT_BUDGET = 240_000;

/**
 * The budget for a model's window, in tokens as the agent reported it
 * (4.2): a third of it, at roughly four characters a token. Before the
 * agent has reported a window, the 200,000-token default.
 */
/** At most this many decisions, and this many findings, carried into a thread (18.3). */
export const CARRY_CAP = 30;

export function budgetFor(windowTokens: number | null | undefined): number {
  if (!windowTokens || windowTokens <= 0) return FULL_TEXT_BUDGET;
  return Math.round((windowTokens / 3) * 4);
}

const slice = (text: string, r: Range) => text.slice(r.from, r.to).trim();

/** A section's own text with its heading line taken off: the heading path already names it. */
function bodyOf(text: string, tree: SectionTree, i: number): string {
  const s = tree.sections[i];
  return s ? sectionText(text, tree, s) : "";
}

/** The first non-blank line of a section's body, without list or quote marks. */
function firstLine(text: string, tree: SectionTree, i: number): string {
  const line = bodyOf(text, tree, i)
    .split("\n")
    .find((l) => l.trim() !== "");
  return (line ?? "")
    .replace(/^\s*(?:[-*+]|\d+[.)]|>)\s+/, "")
    .trim()
    .slice(0, 200);
}

/**
 * A section's name with its marks as its heading writes them (◌ ✅ @owner 🔺), so a task
 * anywhere in the doc reads as a task with its status, not only in the thread's own section
 * (2026-12-11: the rest of the doc and its outline dropped them).
 */
function withMarks(node: SectionNode): string {
  const name = node.path.at(-1) ?? "";
  const marks = node.marks ? marksText(node.marks) : "";
  return marks ? `${name} ${marks}` : name;
}

/** How much of the notes above a run goes in full; past it, their names (38.14). */
const BRIEF_MAX = DOC_FULL_MAX / 2;

/**
 * What a run on a big doc relies on beyond the outline (38.14): the notes under every box
 * above it, nearest first, in full up to BRIEF_MAX, and, for an Execute, the result lines of
 * the tasks done before it under the same top box.
 */
function brief(text: string, tree: SectionTree, s: SectionNode, results: boolean): string {
  const above: number[] = [];
  for (let p = s.parent; p !== null; p = tree.sections[p]?.parent ?? null) above.push(p);
  const onPath = new Set([s.index, ...above]);
  const full: string[] = [];
  const named: string[] = [];
  let used = 0;
  // The boxes above it, never the doc's title: its other sections are the rest of the doc.
  for (const a of above.filter((x) => x !== 0))
    for (const c of tree.sections[a]?.children ?? []) {
      const n = tree.sections[c];
      if (!n || onPath.has(c) || n.marks?.status || tasksUnder(tree.sections, n).length > 0)
        continue;
      const body = isBullet(n) ? bulletText(text, n) : slice(text, n.subtreeRange);
      if (used + body.length <= BRIEF_MAX) {
        full.push(body);
        used += body.length;
      } else named.push(n.path.at(-1) ?? "");
    }
  const top = above.length >= 2 ? (above[above.length - 2] ?? 0) : s.index;
  const under = (i: number) => {
    for (let p: number | null = i; p !== null; p = tree.sections[p]?.parent ?? null)
      if (p === top) return true;
    return false;
  };
  const done = results
    ? tree.sections.flatMap((t) => {
        if (t.index >= s.index || onPath.has(t.index) || t.marks?.status !== "done") return [];
        if (!under(t.index)) return [];
        const line = slice(text, t.ownRange)
          .split("\n")
          .reverse()
          .find((l) => RESULT_LINE.test(l.trim()));
        return line ? [`- ${t.path.at(-1) ?? ""}: ${line.trim()}`] : [];
      })
    : [];
  return [
    ...full,
    ...(named.length
      ? [`More notes above it, to read with anur_read_section: ${named.join(", ")}.`]
      : []),
    ...(done.length ? [`Done before it:\n${done.join("\n")}`] : []),
  ].join("\n\n");
}

/**
 * An Execute on a box with tasks under it (38.7): its own text, notes and sections' text; its
 * tasks are left out, since each runs after it as its own Execute.
 */
function ownPart(text: string, tree: SectionTree, s: SectionNode): string {
  const own = [slice(text, s.ownRange)];
  const walk = (i: number) => {
    const n = tree.sections[i];
    if (!n || n.marks?.status) return;
    // A section's own text is context; its tasks are left to their own runs.
    if (tasksUnder(tree.sections, n).length > 0) {
      own.push(slice(text, n.ownRange));
      for (const c of n.children) walk(c);
    } else own.push(slice(text, n.subtreeRange));
  };
  for (const c of s.children) walk(c);
  return own.filter(Boolean).join("\n\n");
}

export function buildBundle({
  text,
  tree,
  index,
  docPath,
  workingCopy = null,
  rules = BUNDLE_RULES,
  budget = FULL_TEXT_BUDGET,
  inputs = [],
  embeds = new Map<string, string>(),
  linked = [],
  broken = [],
  findings = [],
  extra = [],
  notes = [],
  chat = true,
  ownOnly = false,
}: BundleInput): Bundle {
  const section = tree.sections[index];
  if (!section) throw new Error(`no section at index ${String(index)}`);
  const parts: BundlePart[] = [];
  const parted = ownOnly && !isBullet(section) && tasksUnder(tree.sections, section).length > 0;

  const ancestors: number[] = [];
  for (let p = section.parent; p !== null; p = tree.sections[p]?.parent ?? null)
    ancestors.unshift(p);

  for (const rule of rules) {
    if (rule === "ancestors-own-text") {
      for (const a of ancestors) {
        const node = tree.sections[a];
        if (!node) continue;
        parts.push({
          kind: "ancestor",
          label: node.path.at(-1) ?? "",
          detail: a === section.parent ? "parent, its text" : "above, its text",
          text: expandEmbeds(bodyOf(text, tree, a), embeds),
        });
      }
    } else if (rule === "section-subtree") {
      parts.push({
        kind: "section",
        label: section.path.at(-1) ?? "",
        detail: parted ? "this section, its own part" : "this section, its text",
        // A bullet goes flush left, by its own lines: the last one's range runs on past the list.
        text: expandEmbeds(
          isBullet(section)
            ? bulletText(text, section)
            : parted
              ? ownPart(text, tree, section)
              : slice(text, section.subtreeRange),
          embeds,
        ),
      });
    } else if (rule === "fetch-hint") {
      // Only the header changes; see below.
    } else if (rule === "doc-outline" || rule === "doc-full") {
      const own = new Set<number>();
      const mark = (i: number) => {
        own.add(i);
        for (const c of tree.sections[i]?.children ?? []) mark(c);
      };
      mark(index);
      const above = new Set(ancestors);
      const rows = tree.sections.flatMap((node) => {
        // This section's subsections are given in full already.
        if (own.has(node.index) && node.index !== index) return [];
        const indent = "  ".repeat(Math.max(0, node.path.length - 1));
        const name = withMarks(node);
        if (node.index === index)
          return [
            `${indent}- **${name}** (this section, ${parted ? "its own part given" : "given in full"})`,
          ];
        if (node.index === 0 && above.has(0))
          return [`- ${name} (the doc's title, its text given)`];
        if (above.has(node.index)) return [`${indent}- ${name} (above it, its text given)`];
        const first = firstLine(text, tree, node.index);
        return [`${indent}- ${name}${first ? `: ${first}` : ""}`];
      });
      // The rest in full, where the rule asks for it and the budget allows.
      const full =
        rule === "doc-full"
          ? tree.sections
              .filter((node) => !own.has(node.index) && !above.has(node.index))
              .map((node) => {
                const name = withMarks(node);
                const body = expandEmbeds(bodyOf(text, tree, node.index), embeds);
                // Past the sixth level a section is a bullet, set in a step for each level below it.
                if (isBullet(node))
                  return indentLines(
                    bulletBlock(name, body),
                    "  ".repeat(node.level - DEEPEST_HEADING - 1),
                  );
                const heading = `${"#".repeat(Math.min(6, Math.max(1, node.path.length)))} ${name}`;
                return body ? `${heading}\n\n${body}` : heading;
              })
              .join("\n\n")
          : null;
      if (full !== null && full.length <= Math.min(budget, DOC_FULL_MAX)) {
        if (full)
          parts.push({
            kind: "full",
            label: "The rest of the doc",
            detail: "its text",
            text: full,
          });
      } else if (rows.length > 1) {
        parts.push({
          kind: "outline",
          label: "The rest of the doc",
          detail: "its outline",
          text: rows.join("\n"),
        });
        // A run reads first lines no further: its notes and earlier results come in full (38.14).
        const own = chat ? "" : brief(text, tree, section, ownOnly);
        if (own)
          parts.push({
            kind: "brief",
            label: "Notes and results it relies on",
            detail: "the notes under the boxes above it, and what the tasks done before it made",
            text: own,
          });
      }
    } else if (section.parent !== null) {
      const siblings = (tree.sections[section.parent]?.children ?? []).filter((c) => c !== index);
      if (siblings.length > 0) {
        parts.push({
          kind: "siblings",
          label: "Sibling sections",
          detail: "their outline",
          text: siblings
            .map((c) => {
              const node = tree.sections[c];
              const first = firstLine(text, tree, c);
              return `- ${node ? withMarks(node) : ""}${first ? `: ${first}` : ""}`;
            })
            .join("\n"),
        });
      }
    }
  }

  // Linked sections, in reading order, while the budget the doc left allows.
  let used = parts.reduce((n, p) => n + p.text.length, 0);
  const leftOut: { label: string; path: string }[] = [];
  for (const l of linked) {
    if (!l.nameOnly && used + l.text.length <= budget) {
      parts.push({ kind: "linked", label: l.label, detail: "linked, its text", text: l.text });
      used += l.text.length;
    } else leftOut.push(l);
  }
  const others = notes;
  if (others.length > 0)
    parts.push({
      kind: "notes",
      label: "Other notes in this folder",
      detail: "their names",
      text: [
        ...others.slice(0, NOTES_CAP).map((n) => `- ${n}`),
        ...(others.length > NOTES_CAP ? [`- and ${String(others.length - NOTES_CAP)} more`] : []),
      ].join("\n"),
    });

  const where = formatPath(section.path);
  const lines = [
    `# Anur: a thread on one section`,
    "",
    `This thread is about one section of the doc \`${docPath}\`: **${where}**.`,
    parts.some((p) => p.kind === "full")
      ? `Below is what this thread works from: the text of the sections above it, ${parted ? "this section's own part (the tasks under it run after it)" : "this section in full"}, and the rest of the doc in full. Other threads' chats are left out on purpose.`
      : `Below is what this thread works from: the text of the sections above it, ${parted ? "this section's own part (the tasks under it run after it)" : "this section in full"}, and the rest of the doc as an outline, each section's heading and first line. Any section's full text is one call away with Anur's anur_read_section tool. Other threads' chats are left out on purpose.`,
    ...(parts.some((p) => p.kind === "linked")
      ? [
          "It also has the text of the sections this section links to in other docs, one link deep, each labelled with its file: what the section points at is part of what it says.",
        ]
      : []),
    // Sources from the folder, rules only from this doc (found 2026-12-05: a price was left unchecked beside the file that had it; told to read the folder, an email took other notes' rules).
    "When you're asked whether something is right, look for its source in the folder's files. How to write comes from this doc and what it links to, never from other notes.",
    ...(rules.includes("fetch-hint") && !parts.some((p) => p.kind === "full")
      ? [
          "Before you answer, read with anur_read_section any section in the outline whose text could set a rule for your answer, such as a rule on wording, format or channels; the outline shows first lines only.",
        ]
      : []),
    "",
    `A box's owner, status, priority and due date are its marks, shown as icons, never part of its heading: read them with Anur's anur_outline tool, and set them with anur_set_mark when the person says them${chat ? ", and on a task whose work you do in this chat: in progress as you start it, done once it's finished and you've checked it" : ""}. Never type a name, a colored dot or a status into a heading.`,
    "",
    "When you establish a fact later threads on this section should know, such as a corrected price or a confirmed date, end your answer with it on its own line: `Finding: the fact (source: the file, doc or page)`.",
    "",
    'When the person makes a decision that should outlast this task, such as a choice about the work or a correction of what you did or proposed ("no, three retries, not infinite"), record it with Anur\'s anur_note_decision tool: the decision as a statement of at most 7 words, one idea, in no one\'s voice ("Task lists stay in this doc."). Don\'t record one-off instructions, questions you answered, your own choices or assumptions, or which option or edit they picked.',
    "",
    "Answer in your reply; leave the map as it is. Use Anur's anur_offer_options tool only when the person asks for options or a breakdown, or settles a point such as \"let's go with X\" (offer that one point); alternatives and parts that can all belong are offered the same way, and show as faint lines on the map for the person to keep or drop. A question that asks two things is two calls, each with its own `heading`. Your reply then says in a line or two which you'd pick and why, without listing the options, not even their titles. When you write parts into the doc yourself, give each its own subsection, a heading, never a bold item in a list: each heading is its own box on the map.",
    "",
    "When the person is planning, or asks what you could do, and you see work worth doing later, such as drafting emails, filing issues or writing a spec, propose each with Anur's anur_propose_action tool instead of doing it. When they ask you to do it now, do it.",
    "",
    "When you write a note, link the notes it relates to with [[Note name]], or [[Note name#Heading]] for one section, by file name without .md. When you make several notes together, also make an overview note that links each of them, and link each back to it. Put a new note beside this doc, never in the attachments folder or a folder the person attached. Anur links each note you make from this section itself, so don't edit the doc for that link. When you split or replace a page with others, repoint links to it and remove it with Anur's anur_remove_doc tool. A new note starts with properties: YAML between --- lines above its title, with `tags` (two or three lowercase words on what it's about) and `created` (today, YYYY-MM-DD), and `related` listing the [[notes]] it builds on when there are any. Keep what a note already has there, and add none to a note that has none unless asked. Never put a status, an owner or a priority in properties: those are marks. A CLAUDE.md in the folder that says otherwise wins.",
    "",
    "What the person can bring into this chat: files and folders, with the paperclip under the chat box or by dropping them on it; text they paste in; and web links they paste, which you can fetch. In a Claude Code chat in a terminal, /anur map turns that chat into a new map in Anur. Nothing else: Anur can't read a chat in the Claude app or on claude.ai, or another Claude Code chat. When the person wants such a chat here, ask them to paste it, or the parts that matter. Never point them at a control, menu or command that isn't named here or in your tools.",
    "",
  ];
  if (workingCopy) {
    lines.push(
      `Your working copy of \`${docPath}\` is at \`${workingCopy}\`. When the person asks for a change, or the change is clear, edit that file with your own tools. Whether an edit lands in the doc at once or waits for them to use it depends on the person's mode; Anur says which with each message, so describe your edit the way it lands. The doc in the folder is the decided text: shell commands such as \`git diff\` see it, not your edits.`,
      "",
    );
  }
  // Where each block starts in `lines`, and whether it is the doc's own text.
  const starts: { at: number; doc: boolean }[] = [];
  const block = (doc: boolean, ...items: string[]) => {
    starts.push({ at: lines.length, doc });
    lines.push(...items);
  };
  for (const part of parts) {
    if (part.kind === "ancestor") {
      block(true, `## Above it: ${part.label}`, "", part.text || "(no text of its own)", "");
    } else if (part.kind === "section") {
      block(true, `## This section: ${where}`, "", part.text || "(empty)", "");
    } else if (part.kind === "outline") {
      block(true, "## The whole doc, as an outline", "", part.text, "");
    } else if (part.kind === "full") {
      block(true, "## The rest of the doc, in full", "", part.text, "");
    } else if (part.kind === "brief") {
      block(true, "## The notes and results it relies on, in full", "", part.text, "");
    } else if (part.kind === "notes") {
      block(false, `## ${part.label}`, "", part.text, "");
    } else if (part.kind === "linked") {
      block(false, `## Linked from this section: ${part.label}`, "", part.text || "(empty)", "");
    } else {
      block(true, "## Sections beside it, as an outline", "", part.text, "");
    }
  }
  // Nearest first, as given (18.3): a section's own, then the doc's, its
  // folder's and everywhere's; past the cap, only a count, so decisions never
  // crowd out the doc.
  const allDecided = findings.filter((f) => f.by === "person");
  const allFound = findings.filter((f) => f.by !== "person");
  const decided = allDecided.slice(0, CARRY_CAP);
  const found = allFound.slice(0, CARRY_CAP);
  const decidedLine = (f: (typeof decided)[number]) =>
    `- Decided by ${f.who ?? "a teammate"}${f.when ? ` (${f.when})` : ""}: ${f.claim}${f.instead ? ` Instead of: ${f.instead}.` : ""}${f.until ? ` Until: ${f.until}.` : ""}${f.section ? ` [on ${f.section}]` : ""}${f.disputed ? ` [Disagrees with ${f.disputed.who ?? "a teammate"}'s "${f.disputed.claim}": neither holds yet. Don't rely on either; ask the person which holds.]` : ""}`;
  // How the agent works (its tools and services) apart from the subject, so a
  // rule about the work never turns into a claim in the doc.
  const work = decided.filter((f) => f.concerns === "work");
  // Decided on this section or one above it, apart from those another section made
  // about its own things, so a weaker model doesn't read them as this section's.
  const onPath = new Set(section.path);
  const subjectAll = decided.filter((f) => f.concerns !== "work");
  const subject = subjectAll.filter((f) => !f.section || onPath.has(f.section));
  const elsewhere = subjectAll.filter((f) => f.section && !onPath.has(f.section));
  if (work.length > 0)
    block(
      false,
      "## How you work here",
      "",
      "People set these rules for how you work: which tools and services you use and where the work happens. Follow them in what you do. They are not about the subject: never write them into the doc or anything you make as facts, plans or requirements.",
      "",
      ...work.map(decidedLine),
      "",
    );
  const follow =
    "When your work relies on one, say so in one line, such as \"Kept Sam's decision: three retries.\" If the task can't be done without going against one, don't: say which, and ask. If they want it changed, tell them where: in Think, under Context and history, they can change it, narrow it or undo it, then ask again; or they can tell you to go ahead just this once. Never point them at files in .anur/.";
  const ownBlock = subject.length > 0 || allDecided.length > decided.length;
  if (ownBlock)
    block(
      false,
      "## Decided on this section",
      "",
      `People decided these. Follow them. ${follow}`,
      "",
      ...subject.map(decidedLine),
      ...(allDecided.length > decided.length
        ? [
            `- And ${String(allDecided.length - decided.length)} more decided further from here, not listed.`,
          ]
        : []),
      "",
    );
  if (elsewhere.length > 0)
    block(
      false,
      "## Decided in other sections of this doc",
      "",
      `People decided these in other sections. Follow one when it's about this section's work too${ownBlock ? ", as above" : `. ${follow}`} One about another section's own thing, such as its email or its schedule, is about that section only: it doesn't conflict with what's decided here, and needs no settling.`,
      "",
      ...elsewhere.map(decidedLine),
      "",
    );
  if (found.length > 0)
    block(
      false,
      "## Findings kept on this section",
      "",
      "Earlier threads established these, and a person kept them. Treat them as settled unless a source you read now contradicts one; then say so.",
      "",
      ...found.map(
        (f) =>
          `- ${f.claim}${f.source ? ` (source: ${f.source})` : ""}${f.section ? ` [on ${f.section}]` : ""}`,
      ),
      ...(allFound.length > found.length
        ? [
            `- And ${String(allFound.length - found.length)} more kept further from here, not listed.`,
          ]
        : []),
      "",
    );
  for (const e of extra) if (e.lines.length > 0) block(false, `## ${e.label}`, "", ...e.lines, "");
  if (leftOut.length > 0)
    block(
      false,
      "## Linked, not included",
      "",
      "This section links to these too; they were left out to keep this short. Read any you need with your own Read tool.",
      "",
      ...leftOut.map((l) => `- ${l.label}: \`${l.path}\``),
      "",
    );
  if (broken.length > 0)
    block(
      false,
      "## Links that go nowhere",
      "",
      "This section links to these, but no doc or heading by that name is in the folder. Don't guess what they held; say so if it matters.",
      "",
      ...broken.map((b) => `- [[${b}]]`),
      "",
    );
  const inputLines = inputsBlock(inputs);
  if (inputLines.length > 0) block(false, ...inputLines);
  const markdown = `${lines.join("\n").trimEnd()}\n`;
  // The instructions before the first block are a block of their own.
  const bounds = [{ at: 0, doc: false }, ...starts];
  const blocks = bounds.map((b, i) => {
    const slice = lines.slice(b.at, bounds[i + 1]?.at ?? lines.length);
    const key = i === 0 ? "(how this thread works)" : (slice[0] ?? "");
    return { key, text: slice.join("\n").trimEnd(), doc: b.doc };
  });
  return { markdown, parts, blocks };
}
