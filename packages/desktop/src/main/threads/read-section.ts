import path from "node:path";
import { buildSectionTree, bulletBlock, isBullet, sectionBody } from "@anur/core";
import type { ToolAnswer } from "./anur-socket.ts";

/**
 * One section's own text by its heading, or its path from the title
 * ("Notifications > Retry timing"), with its subsections' headings listed.
 */
export function readSection(
  text: string,
  rel: string,
  wanted: string,
  fromCopy: boolean,
): ToolAnswer {
  const tree = buildSectionTree(text, { fileName: path.basename(rel) });
  const want = wanted
    .split(">")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const matches = tree.sections.filter((s) => {
    const p = s.path.map((x) => x.toLowerCase());
    return want.length <= p.length && want.every((w, i) => p[p.length - want.length + i] === w);
  });
  if (matches.length === 0) {
    const headings = tree.sections.slice(1).map((s) => s.path.slice(1).join(" > "));
    return {
      error: `There's no section "${wanted}" in ${rel}. Its sections: ${headings.join("; ") || "none"}.`,
    };
  }
  if (matches.length > 1)
    return {
      error: `"${wanted}" names more than one section in ${rel}: ${matches.map((s) => s.path.join(" > ")).join("; ")}. Give its path.`,
    };
  const s = matches[0];
  if (!s) return { error: "No section." };
  // A bullet goes flush left, by its own lines: the last one's range runs on past the list.
  const own = isBullet(s)
    ? bulletBlock(s.path.at(-1) ?? "", sectionBody(text, s))
    : text.slice(s.ownRange.from, s.ownRange.to).trimEnd();
  const subs = s.children.map((c) => tree.sections[c]?.path.at(-1) ?? "").filter(Boolean);
  return {
    text: [
      `${s.path.join(" > ")} (in ${rel}${fromCopy ? ", your working copy" : ""})`,
      "",
      own,
      ...(subs.length > 0 ? ["", `Its subsections, not included: ${subs.join("; ")}.`] : []),
    ].join("\n"),
  };
}

/** Claude Code cuts a tool answer past ~50 KB to a 2 KB preview, so one answer stays under this. */
export const MAX_ANSWER_BYTES = 40_000;

/**
 * Several sections in one answer, each as readSection gives it; one that can't be read says why in its place.
 * Sections past MAX_ANSWER_BYTES are named, to read in another call.
 */
export function readSections(
  text: string,
  rel: string,
  wanted: readonly string[],
  fromCopy: boolean,
): ToolAnswer {
  const names = [...new Set(wanted)];
  const answers = names.map((w) => readSection(text, rel, w, fromCopy));
  const [only] = answers;
  if (answers.length === 1 && only) return only;
  if (answers.every((a) => "error" in a))
    return { error: answers.map((a) => ("error" in a ? a.error : "")).join("\n") };
  const parts: string[] = [];
  const left: string[] = [];
  let bytes = 0;
  answers.forEach((a, i) => {
    const part = "text" in a ? a.text : `Not read: ${a.error}`;
    const size = Buffer.byteLength(part) + 7;
    if (parts.length > 0 && (left.length > 0 || bytes + size > MAX_ANSWER_BYTES)) {
      left.push(names[i] ?? "");
      return;
    }
    parts.push(part);
    bytes += size;
  });
  if (left.length > 0)
    parts.push(
      `Not included, to keep this answer under the size limit (${String(left.length)} of ${String(names.length)}): ${left.join("; ")}. Read them in another call.`,
    );
  return { text: parts.join("\n\n---\n\n") };
}
