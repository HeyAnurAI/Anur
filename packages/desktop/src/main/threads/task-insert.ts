import {
  DEEPEST_HEADING,
  bulletBlock,
  bulletInsertEdit,
  type SectionNode,
  type SectionTree,
} from "@anur/core";

/**
 * A task written under `s` as the page's Keep writes it (`putOption`, subsection): a heading a
 * level deeper at the end of `s`, or a bullet past the sixth level. Null when it can't go there.
 */
export function taskInsert(
  text: string,
  tree: SectionTree,
  s: SectionNode,
  task: { title: string; text: string },
): string | null {
  const body = task.text.trim();
  if (s.level >= DEEPEST_HEADING) {
    const add = bulletInsertEdit(text, tree, s.index, bulletBlock(task.title, body));
    return add ? text.slice(0, add.from) + add.insert + text.slice(add.to) : null;
  }
  const hashes = "#".repeat(Math.min(DEEPEST_HEADING, Math.max(2, s.level + 1)));
  const at = s.subtreeRange.to;
  const before = text.slice(Math.max(0, at - 2), at);
  const lead = at === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = at < text.length ? "\n\n" : "\n";
  return `${text.slice(0, at)}${lead}${hashes} ${task.title}\n\n${body}${tail}${text.slice(at)}`;
}
