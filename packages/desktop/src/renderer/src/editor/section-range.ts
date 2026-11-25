import type { EditorState, TransactionSpec } from "@codemirror/state";
import {
  DEEPEST_HEADING,
  bulletAppendEdit,
  bulletBlock,
  bulletBodyEdit,
  bulletInsertEdit,
  bulletRenameEdit,
  sectionBody,
  type SectionNode,
} from "@anur/core";
import { sectionsOf } from "./sections.ts";

/** Where a section's text sits in the page, for Think's section editor. */
export type Range = { from: number; to: number };

/** The section as the page has it now: by heading path, then which namesake it is. */
export function sectionNow(state: EditorState, fileName: string, section: SectionNode) {
  const tree = sectionsOf(state, fileName);
  const same = (s: SectionNode) =>
    s.path.length === section.path.length && s.path.every((p, i) => p === section.path[i]);
  return (
    tree.sections.find((x) => same(x) && x.ordinal === section.ordinal) ??
    tree.sections.find(same) ??
    null
  );
}

/** Where a section's own text is in the page now, without its heading or the blank lines around it. */
export function bodyRange(
  state: EditorState,
  fileName: string,
  section: SectionNode,
): Range | null {
  const s = sectionNow(state, fileName, section);
  if (!s) return null;
  const start = s.headingRange ? s.headingRange.to : s.ownRange.from;
  const text = state.doc.sliceString(start, s.ownRange.to);
  // Only the blank lines around the text are left out: spaces typed at its
  // end are part of it, or Backspace would miss them.
  const lead = /^(?:[ \t]*\n)*/.exec(text)?.[0].length ?? 0;
  const trail = /(?:\n[ \t]*)*$/.exec(text.slice(lead))?.[0].length ?? 0;
  const body = text.slice(lead, text.length - trail);
  // An empty body sits right after the heading: typing there starts a new paragraph.
  return body ? { from: start + lead, to: start + lead + body.length } : { from: start, to: start };
}

/** The edit that clears a heading's own text; null when it has no place. */
function bodyEdit(
  state: EditorState,
  fileName: string,
  section: SectionNode,
): { from: number; to: number; insert: string } | null {
  const r = bodyRange(state, fileName, section);
  return r && { from: r.from, to: r.to, insert: "" };
}

/** A reply's text added at the end of a section's own text. */
export function appendToSection(
  main: { state: EditorState; dispatch: (spec: TransactionSpec) => void },
  node: SectionNode,
  text: string,
): void {
  const bullet = bulletAppendEdit(main.state.doc.toString(), node, text);
  if (bullet) {
    main.dispatch({ changes: bullet, userEvent: "input.use-reply" });
    return;
  }
  const at = node.ownRange.to;
  const before = main.state.doc.sliceString(Math.max(0, at - 2), at);
  const lead = before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const bullets = node.level === DEEPEST_HEADING && at < node.subtreeRange.to;
  main.dispatch({
    // Before the bullets under a level-six heading, a blank line keeps the text its own paragraph.
    changes: {
      from: at,
      insert: `${lead}${text.trim()}\n${bullets ? "\n" : ""}`,
    },
    userEvent: "input.use-reply",
  });
}

/**
 * A section named `title` with `text`, as it is written inside the text of a
 * new section under `section`: a heading one level deeper, or a bullet where
 * Markdown has no heading that deep.
 */
export function nestedSection(section: SectionNode, title: string, text: string): string {
  if (section.level + 2 > DEEPEST_HEADING) return bulletBlock(title, text);
  return `${"#".repeat(Math.max(3, section.level + 2))} ${title}\n\n${text.trim()}`;
}

/** Rename a section on the page: only its heading's words change, never its level or marks. */
export function renameSection(
  main: { state: EditorState; dispatch: (spec: TransactionSpec) => void },
  fileName: string,
  section: SectionNode,
  name: string,
): boolean {
  const s = sectionNow(main.state, fileName, section);
  const h = s?.headingRange;
  if (!s || !h) return false;
  // A bullet: its words change, its mark and any checkbox stay.
  const bullet = bulletRenameEdit(main.state.doc.toString(), s, name);
  if (bullet) {
    if (s.path.at(-1) === name) return false;
    main.dispatch({ changes: bullet, userEvent: "input.rename" });
    return true;
  }
  const line = main.state.doc.sliceString(h.from, h.to);
  const atx = /^(\s{0,3}#{1,6}[ \t]+)(.*?)([ \t]+#+[ \t]*)?$/.exec(line.split("\n")[0] ?? "");
  const [from, to] = atx
    ? [h.from + (atx[1]?.length ?? 0), h.from + (atx[1]?.length ?? 0) + (atx[2]?.length ?? 0)]
    : // A setext heading: its words are its first line.
      [h.from, h.from + (line.split("\n")[0] ?? "").trimEnd().length];
  if (main.state.doc.sliceString(from, to) === name) return false;
  main.dispatch({ changes: { from, to, insert: name }, userEvent: "input.rename" });
  return true;
}

/**
 * A picked option's text goes into the page: in place of the section's own
 * text, or as a new subsection at the end of it. Returns false when the
 * section is gone.
 */
export function putOption(
  main: { state: EditorState; dispatch: (spec: TransactionSpec) => void },
  fileName: string,
  section: SectionNode,
  option: { title: string; text: string },
  how: "replace" | "subsection" | "beside",
  /** For "beside": the option already picked, whose text is the section's own. */
  picked: { title: string } | null = null,
): boolean {
  const s = sectionNow(main.state, fileName, section);
  if (!s) return false;
  const text = option.text.trim();
  const doc = main.state.doc.toString();
  // Past the sixth level a section is a bullet (core's bullets.ts): its text and what goes under it sit behind its mark.
  if (s.level >= DEEPEST_HEADING) {
    const tree = sectionsOf(main.state, fileName);
    if (how === "subsection") {
      const add = bulletInsertEdit(doc, tree, s.index, bulletBlock(option.title, text));
      if (add) main.dispatch({ changes: add, userEvent: "input.option" });
      return !!add;
    }
    if (how === "beside") {
      // The pick's text moves under its own name, the new one after it.
      const own = picked ? sectionBody(doc, s) : "";
      const add = bulletInsertEdit(
        doc,
        tree,
        s.index,
        own && picked
          ? `${bulletBlock(picked.title, own)}\n${bulletBlock(option.title, text)}`
          : bulletBlock(option.title, text),
      );
      if (!add) return false;
      const emptied = own
        ? (bulletBodyEdit(doc, s, "") ?? bodyEdit(main.state, fileName, s))
        : null;
      main.dispatch({ changes: emptied ? [emptied, add] : add, userEvent: "input.option" });
      return true;
    }
    const bullet = bulletBodyEdit(doc, s, text);
    if (bullet) {
      main.dispatch({ changes: bullet, userEvent: "input.option" });
      return true;
    }
  }
  const level = Math.min(DEEPEST_HEADING, Math.max(2, s.level + 1));
  const hashes = "#".repeat(level);
  // A second option beside the pick: each is its own subsection, the pick's
  // text moving under its name in place, the new one after everything else.
  if (how === "beside") {
    const r = bodyRange(main.state, fileName, section);
    if (!r) return false;
    const own = main.state.doc.sliceString(r.from, r.to).trim();
    const at = s.subtreeRange.to;
    const before = main.state.doc.sliceString(Math.max(0, at - 2), at);
    const lead =
      at === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const tail = at < main.state.doc.length ? "\n\n" : "\n";
    const changes = [
      ...(own && picked
        ? [{ from: r.from, to: r.to, insert: `${hashes} ${picked.title}\n\n${own}` }]
        : []),
      { from: at, insert: `${lead}${hashes} ${option.title}\n\n${text}${tail}` },
    ];
    main.dispatch({ changes, userEvent: "input.option" });
    return true;
  }
  if (how === "replace") {
    const r = bodyRange(main.state, fileName, section);
    if (!r) return false;
    const onHeading =
      r.from === r.to && r.from > 0 && main.state.doc.sliceString(r.from - 1, r.from) !== "\n";
    main.dispatch({
      changes: { from: r.from, to: r.to, insert: onHeading ? `\n\n${text}` : text },
      userEvent: "input.option",
    });
    return true;
  }
  const at = s.subtreeRange.to;
  const before = main.state.doc.sliceString(Math.max(0, at - 2), at);
  const lead = at === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = at < main.state.doc.length ? "\n\n" : "\n";
  main.dispatch({
    changes: { from: at, insert: `${lead}${hashes} ${option.title}\n\n${text}${tail}` },
    userEvent: "input.option",
  });
  return true;
}
