import { resolveWiki } from "@anur/core";
import { type EditorView, WidgetType } from "@codemirror/view";
import { anur } from "../../bridge.ts";
import { linkOpener } from "../link-click.ts";
import { knownDocs } from "../live-preview/live-preview.ts";

/** How many lines of the embedded note show before "…"; the rest is a click away. */
const EMBED_LINES = 24;

/**
 * `![[Note]]` or `![[Note#Heading]]` alone on its line, as Obsidian draws it:
 * the note's text (or that section's) in a box under its name, read-only.
 * A click on the name opens the note; with the cursor on the line the
 * source shows instead, to change what it embeds.
 */
export class NoteEmbedWidget extends WidgetType {
  constructor(
    readonly target: string,
    readonly heading: string | null,
  ) {
    super();
  }
  override eq(other: NoteEmbedWidget) {
    return other.target === this.target && other.heading === this.heading;
  }
  toDOM(view: EditorView) {
    const box = document.createElement("div");
    box.className = "cm-lp-note-embed";
    const title = document.createElement("div");
    title.className = "cm-lp-note-embed-title";
    title.textContent = this.heading ? `${this.target} › ${this.heading}` : this.target;
    title.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.state.facet(linkOpener)?.(
        { kind: "wiki", target: this.target, heading: this.heading },
        e.metaKey || e.ctrlKey,
      );
    });
    const body = document.createElement("div");
    body.className = "cm-lp-note-embed-body";
    box.append(title, body);
    const known = view.state.facet(knownDocs);
    const found = known ? resolveWiki(known.docs, known.path, this.target, null) : null;
    if (!found || found.kind !== "doc") {
      body.textContent = `${this.target} isn't in this folder.`;
      body.classList.add("cm-lp-note-embed-missing");
      return box;
    }
    void anur.call("doc:open", { path: found.path }).then((r) => {
      if (r.kind !== "doc") {
        body.textContent = r.reason;
        return;
      }
      const lines = embeddedLines(r.text, this.heading);
      if (lines === null) {
        body.textContent = `There's no heading "${this.heading ?? ""}" in ${this.target}.`;
        body.classList.add("cm-lp-note-embed-missing");
        return;
      }
      for (const line of lines.slice(0, EMBED_LINES)) {
        const row = document.createElement("div");
        const h = /^(#{1,6})\s+(.*)$/.exec(line);
        if (h) {
          row.className = "cm-lp-note-embed-heading";
          row.textContent = h[2] ?? "";
        } else {
          row.textContent = line.replace(/^(\s*)[-*+]\s+/, "$1• ").replace(/\s\^[\w-]+$/, "");
        }
        body.append(row);
      }
      if (lines.length > EMBED_LINES) {
        const more = document.createElement("div");
        more.className = "cm-lp-note-embed-more";
        more.textContent = "…";
        body.append(more);
      }
    });
    return box;
  }
  override ignoreEvent() {
    return true;
  }
}

/**
 * The lines an embed shows: the whole note past its properties and title, or
 * one section with its subsections; null when the heading isn't there.
 */
export function embeddedLines(text: string, heading: string | null): string[] | null {
  let lines = text.replace(/^---\n[\s\S]*?\n---\n/, "").split("\n");
  // A block, "#^id": the paragraph or list item it marks.
  if (heading?.startsWith("^")) {
    const id = heading.slice(1);
    const line = lines.find((l) => l.trimEnd().endsWith(` ^${id}`));
    return line === undefined ? null : [line];
  }
  if (heading === null) {
    if (/^#\s/.test(lines.find((l) => l.trim() !== "") ?? ""))
      lines = lines.slice(lines.findIndex((l) => l.trim() !== "") + 1);
  } else {
    const at = lines.findIndex(
      (l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s+/, "").trim() === heading.trim(),
    );
    if (at < 0) return null;
    const level = /^#+/.exec(lines[at] ?? "")?.[0].length ?? 1;
    const end = lines.findIndex(
      (l, i) => i > at && (/^#+/.exec(l)?.[0].length ?? 99) <= level && /^#{1,6}\s/.test(l),
    );
    lines = lines.slice(at + 1, end < 0 ? undefined : end);
  }
  const trimmed = lines.filter((l, i, all) => l.trim() !== "" || (i > 0 && all[i - 1]?.trim()));
  while (trimmed.length && trimmed.at(-1)?.trim() === "") trimmed.pop();
  return trimmed;
}
