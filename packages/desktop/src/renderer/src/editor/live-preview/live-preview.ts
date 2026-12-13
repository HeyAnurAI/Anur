import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import {
  EditorState,
  Facet,
  RangeSet,
  StateEffect,
  StateField,
  Transaction,
  type Range,
  type SelectionRange,
} from "@codemirror/state";
import { resolveWiki, tableKey } from "@anur/core";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import {
  BulletWidget,
  CheckboxWidget,
  type ConflictMark,
  ConflictMarkWidget,
  RuleWidget,
  TextWidget,
} from "./widgets.ts";
import { BaseWidget } from "../bases/base-widget.ts";
import {
  ImageWidget,
  InlineImageWidget,
  isImagePath,
  isWebAddress,
  sizeOf,
} from "../images/image-widget.ts";
import {
  CalloutLabelWidget,
  CopyCodeWidget,
  EmbedWidget,
  LanguageChipWidget,
} from "../chips/chip-widgets.ts";
import { editGuard } from "../edit-guard.ts";
import { parseFields } from "../properties/properties-model.ts";
import { PropertiesWidget } from "../properties/properties-widget.ts";
import { parseTable } from "../table/table-model.ts";
import { TableWidget } from "../table/table-widget.ts";
import { sizesTables, tableWidths, widthsOf } from "../table/table-widths.ts";
import { DrawingWidget } from "../drawings/drawing-widget.ts";
import { MermaidWidget } from "../mermaid/mermaid-widget.ts";
import { NoteEmbedWidget } from "../embeds/note-embed-widget.ts";
import { MathWidget } from "../math/math-widget.ts";

/**
 * Live preview (task 2.6): the page renders Markdown in place, as a doc
 * editor shows a doc, while the document stays the file's exact text. Marks
 * never show. The few things only their source can edit (math, a hidden
 * comment, a diagram) show it while the cursor is in them, and nowhere else
 * on that line. Everything comes from the editor's own parse.
 */

const hide = Decoration.replace({});
const mark = (cls: string) => Decoration.mark({ class: cls });

/**
 * The folder's docs and this doc's path (8.5), so a wiki link to a doc that
 * isn't there shows faded, as Obsidian shows it. Unset, every link looks found.
 */
export const knownDocs = Facet.define<
  { docs: readonly string[]; path: string },
  { docs: readonly string[]; path: string } | null
>({ combine: (v) => v.at(-1) ?? null });
const line = (cls: string) => Decoration.line({ class: cls });
/** Blocks whose blank lines are part of their content, kept full height. */
const KEEPS_BLANKS = new Set([
  "FencedCode",
  "CodeBlock",
  "HTMLBlock",
  "Frontmatter",
  "Table",
  "CommentBlock",
  "MathBlock",
  "HiddenCommentBlock",
]);

/**
 * The line each cursor is on, or where each selection began. The other lines a
 * selection covers don't count: they would change height as it passes over them.
 */
function cursorLines(state: EditorState): Set<number> {
  return new Set(state.selection.ranges.map((r) => state.doc.lineAt(r.anchor).number));
}

/**
 * Whether a selection is working in the source `from..to`: wholly within it, or
 * dragged out of it. One only passing over it isn't, so what's drawn stays drawn.
 */
const selectsIn = (r: SelectionRange, from: number, to: number) =>
  (r.from >= from && r.to <= to) || (r.anchor > from && r.anchor < to);

/** Frontmatter as key and values; null when it isn't simple enough to show as properties. */
export function parseProperties(yaml: string): [string, string[]][] | null {
  return parseFields(yaml)?.fields.map((f) => [f.key, f.values]) ?? null;
}

export { splitRow } from "../table/table-model.ts";

/**
 * The decorations for a state. Unfocused, nothing counts as under the cursor,
 * so a doc just opened (cursor at the start) reads fully rendered.
 */
export function buildLivePreview(state: EditorState, focused = true): DecorationSet {
  const tree = ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state);
  const doc = state.doc;
  const active = focused ? cursorLines(state) : new Set<number>();
  /** Block elements still show source while a cursor is on their lines, or a selection is made in them. */
  const isActive = (from: number, to: number) => {
    const a = doc.lineAt(from).from;
    const b = doc.lineAt(to).to;
    return (
      focused &&
      state.selection.ranges.some((r) =>
        r.empty ? r.head >= a && r.head <= b : selectsIn(r, a, b),
      )
    );
  };
  /** Whether a cursor is in or right beside `from..to`, or a selection is made in it: math and a comment in a line show their source only then. */
  const touches = (from: number, to: number) =>
    focused &&
    state.selection.ranges.some((r) =>
      r.empty ? r.head >= from && r.head <= to : selectsIn(r, from, to),
    );
  const out: Range<Decoration>[] = [];
  const text = (from: number, to: number) => doc.sliceString(from, to);
  /** Hide a mark and the spaces after it on the same line. */
  const hideWithSpace = (from: number, to: number) => {
    let end = to;
    const lineEnd = doc.lineAt(from).to;
    while (end < lineEnd && text(end, end + 1) === " ") end++;
    if (end > from) out.push(hide.range(from, end));
  };
  /**
   * Every keystroke shows: a block mark ("#", ">", "-", "[ ]") takes effect
   * only once the space after it is typed. Until then it shows, faint, as typed.
   */
  const started = (to: number) => /[ \t]/.test(text(to, to + 1));
  const pending = (from: number, to: number) => {
    out.push(mark("cm-lp-pending").range(from, to));
  };
  const bareQuote = (line: string) => /^[\s>]*>$/.test(line);
  /** Whether a quote has any line with words, so its bare ">" lines are part of it. */
  const quoteSays = (from: number, to: number) => {
    for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
      if (!bareQuote(doc.line(n).text)) return true;
    }
    return false;
  };
  const children = (node: SyntaxNode, name: string) => {
    const found: SyntaxNode[] = [];
    for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === name) found.push(c);
    return found;
  };

  // Which side of a merge conflict the lines being passed are on, and where it began.
  let conflictSide: "ours" | "base" | "theirs" | null = null;
  let conflictFrom = 0;
  tree.iterate({
    enter(ref) {
      const node = ref.node;
      const { from, to, name } = node;
      if (to <= from) return;

      switch (name) {
        case "Frontmatter": {
          // Never YAML on the page: its fields are typed into in place (2.13).
          // YAML too intricate to show as fields stays as written.
          const body = text(from, to).split("\n").slice(1, -1).join("\n");
          const props = parseFields(body);
          if (props)
            out.push(
              Decoration.replace({ widget: new PropertiesWidget(props), block: true }).range(
                from,
                to,
              ),
            );
          return false;
        }
        case "Table": {
          // Never Markdown: its cells are typed into in place (2.9).
          const table = parseTable(text(from, to));
          if (table) {
            // Columns someone dragged keep their widths, kept beside the doc (table-widths.ts).
            const kept = widthsOf(state, tableKey(table.rows[0]?.cells ?? []));
            const widths = kept?.length === table.align.length ? kept : null;
            out.push(
              Decoration.replace({
                widget: new TableWidget(table, widths, sizesTables(state)),
                block: true,
              }).range(from, to),
            );
          }
          return false;
        }
        case "ConflictMarker": {
          // Git's conflict markers as labels, each side tinted (2.19).
          const marker = text(from, to);
          const kind: ConflictMark = marker.startsWith("<")
            ? "open"
            : marker.startsWith("|")
              ? "base"
              : marker.startsWith("=")
                ? "middle"
                : "close";
          if (conflictSide && conflictFrom < from) {
            for (let n = doc.lineAt(conflictFrom).number; n < doc.lineAt(from).number; n++) {
              out.push(line(`cm-lp-conflict-${conflictSide}`).range(doc.line(n).from));
            }
          }
          out.push(
            line("cm-lp-conflict-marker").range(from),
            Decoration.replace({
              widget: new ConflictMarkWidget(kind, marker.slice(7).trim()),
            }).range(from, to),
          );
          conflictSide =
            kind === "open"
              ? "ours"
              : kind === "base"
                ? "base"
                : kind === "middle"
                  ? "theirs"
                  : null;
          conflictFrom = Math.min(doc.length, to + 1);
          return false;
        }
        case "HorizontalRule":
          // Always the line it draws, never "---": the cursor rests after it,
          // and what is typed there goes on the next line (typeAfterRule).
          out.push(Decoration.replace({ widget: new RuleWidget() }).range(from, to));
          return false;
        case "FencedCode":
        case "CodeBlock":
          // A Mermaid diagram draws as its picture; with the cursor in its source, the
          // source shows with the diagram still drawn under it, following the typing.
          if (name === "FencedCode") {
            const info = children(node, "CodeInfo")[0];
            const marks = children(node, "CodeMark");
            const close = marks.length > 1 ? marks.at(-1) : undefined;
            if (
              info &&
              /^mermaid$/i.test(text(info.from, info.to).trim()) &&
              close &&
              isActive(from, to)
            ) {
              const body = text(
                doc.lineAt(from).to + 1,
                Math.max(doc.lineAt(from).to + 1, close.from),
              );
              out.push(
                Decoration.widget({
                  widget: new MermaidWidget(body.replace(/\n$/, ""), doc.lineAt(from).to + 1, true),
                  block: true,
                  side: 1,
                }).range(to),
              );
            } else if (info && /^mermaid$/i.test(text(info.from, info.to).trim()) && close) {
              const body = text(
                doc.lineAt(from).to + 1,
                Math.max(doc.lineAt(from).to + 1, close.from),
              );
              out.push(
                Decoration.replace({
                  widget: new MermaidWidget(body.replace(/\n$/, ""), doc.lineAt(from).to + 1),
                  block: true,
                }).range(from, to),
              );
              return false;
            }
          }
          for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
            out.push(line("cm-lp-codeblock").range(doc.line(n).from));
          }
          // Fences never show (2.14): the opening one is a chip naming the
          // language, the closing one is hidden.
          if (name === "FencedCode") {
            const marks = children(node, "CodeMark");
            const open = marks[0];
            const close = marks.length > 1 ? marks.at(-1) : undefined;
            const info = children(node, "CodeInfo")[0];
            if (open) {
              out.push(
                Decoration.replace({
                  widget: new LanguageChipWidget(info ? text(info.from, info.to) : ""),
                }).range(open.from, info ? info.to : open.to),
              );
            }
            if (close) out.push(hide.range(close.from, close.to));
            out.push(
              Decoration.widget({ widget: new CopyCodeWidget(), side: 1 }).range(
                doc.lineAt(from).to,
              ),
            );
          }
          return false;
        case "Blockquote": {
          const firstLine = doc.lineAt(from);
          const callout = /^\s*>\s?\[!([A-Za-z]+)\][+-]?/.exec(firstLine.text);
          const kind = callout?.[1]?.toLowerCase();
          const said = quoteSays(from, to);
          for (let n = firstLine.number; n <= doc.lineAt(to).number; n++) {
            // A lone ">" is still being typed, unless the quote says something:
            // then it's an empty line of that quote, as in CommonMark.
            if (!said && bareQuote(doc.line(n).text)) continue;
            const cls = kind
              ? `cm-lp-callout cm-lp-callout-${kind}${n === firstLine.number ? " cm-lp-callout-first" : ""}`
              : "cm-lp-quote";
            out.push(line(cls).range(doc.line(n).from));
          }
          const start = firstLine.from + firstLine.text.indexOf("[!");
          const end = firstLine.from + (callout?.[0].length ?? 0);
          // The type never shows as "[!note]" (2.14): it's a chip that changes it.
          if (kind && callout) {
            out.push(
              Decoration.replace({ widget: new CalloutLabelWidget(kind) }).range(start, end),
            );
          }
          return;
        }
        // A heading's "#"s, a quote's ">" and a list's marker never show
        // (2.8): the cursor steps over them, and Backspace removes them whole.
        case "QuoteMark":
          if (to === doc.lineAt(from).to) {
            const quote = node.parent;
            if (quote && quoteSays(quote.from, quote.to)) out.push(hide.range(from, to));
            else pending(from, to);
          } else hideWithSpace(from, to);
          return;
        case "HeaderMark": {
          const parent = node.parent?.name ?? "";
          if (parent.startsWith("SetextHeading")) {
            out.push(hide.range(from, to));
            return;
          }
          const ln = doc.lineAt(from);
          // Only the opening marks: a closing "##" is part of the heading's text here.
          if (from !== ln.from + (/^\s*/.exec(ln.text)?.[0].length ?? 0)) {
            hideWithSpace(from, to);
            return;
          }
          const empty = text(to, ln.to).trim() === "";
          if (!started(to)) pending(from, to);
          else if (!empty) hideWithSpace(from, to);
          else if (isActive(from, to)) {
            // "## " and nothing yet: the heading it will be, as a faint placeholder.
            hideWithSpace(from, to);
            out.push(
              Decoration.widget({
                widget: new TextWidget(`Heading ${String(to - from)}`, "cm-lp-placeholder"),
                side: 1,
              }).range(ln.to),
            );
          } else pending(from, to);
          return;
        }
        // Inline marks never show either (2.11): the cursor steps over them,
        // and typing at a mark's edge continues that formatting.
        case "EmphasisMark":
        case "StrikethroughMark":
          out.push(hide.range(from, to));
          return;
        case "InlineCode": {
          const marks = children(node, "CodeMark");
          const [open, close] = [marks[0], marks.at(-1)];
          if (open && close && open !== close) {
            out.push(hide.range(open.from, open.to), hide.range(close.from, close.to));
            if (open.to < close.from) out.push(mark("cm-lp-code").range(open.to, close.from));
          }
          return false;
        }
        case "Link": {
          // Descends, so bold or code inside the link text renders too. The
          // address is edited in the link's pop-up (link-editor.ts).
          const marks = children(node, "LinkMark");
          const open = marks[0];
          const close = marks[1];
          // Only an inline link, "[text](address)"; "[text]" alone, as in a
          // callout's "[!note]", is shown as written.
          if (!open || !close || marks.length < 3) return;
          out.push(hide.range(open.from, open.to));
          if (open.to < close.from) out.push(mark("cm-lp-link").range(open.to, close.from));
          out.push(hide.range(close.from, to));
          return;
        }
        // A bare web address, or one in <angle brackets>: shown as a link, which a click follows.
        case "Autolink": {
          const url = children(node, "URL")[0];
          for (const m of children(node, "LinkMark")) out.push(hide.range(m.from, m.to));
          if (url) out.push(mark("cm-lp-link").range(url.from, url.to));
          return false;
        }
        case "URL":
          if (!/^(Link|Image|Autolink)$/.test(node.parent?.name ?? "")) {
            out.push(mark("cm-lp-link").range(from, to));
          }
          return;
        case "Image":
          {
            const url = children(node, "URL")[0];
            const label = url ? text(url.from, url.to) : text(from, to);
            const line = doc.lineAt(from);
            // An image alone on its line is drawn as the image (2.27); its path stays on a chip.
            const drawable = url && (isImagePath(label) || isWebAddress(label));
            const alt = /^!\[([^\]]*)\]/.exec(text(from, to))?.[1] ?? "";
            const [altText, sized] = alt.split("|");
            if (drawable && line.from === from && line.text.trimEnd() === text(from, to)) {
              out.push(
                Decoration.replace({
                  widget: new ImageWidget(label, altText ?? "", sizeOf(sized ?? null)),
                  block: true,
                }).range(line.from, line.to),
              );
              return false;
            }
            // Inside a line of text it's drawn in the line (2.29).
            out.push(
              Decoration.replace({
                widget: drawable
                  ? new InlineImageWidget(label, altText ?? "", sizeOf(sized ?? null))
                  : new EmbedWidget(label),
              }).range(from, to),
            );
          }
          return false;
        case "WikiEmbed":
          {
            const target = children(node, "WikiLinkTarget")[0];
            const name = target ? text(target.from, target.to) : "";
            const line = doc.lineAt(from);
            // An Excalidraw drawing alone on its line is drawn as the picture.
            if (/\.excalidraw(\.md)?$/i.test(name) && line.text.trim() === text(from, to)) {
              out.push(
                Decoration.replace({ widget: new DrawingWidget(name), block: true }).range(
                  line.from,
                  line.to,
                ),
              );
              return false;
            }
            // A base alone on its line is drawn as its table.
            if (/\.base$/i.test(name) && line.text.trim() === text(from, to)) {
              const heading = children(node, "WikiLinkHeading")[0];
              const at = heading ? `${name}#${text(heading.from, heading.to)}` : name;
              out.push(
                Decoration.replace({ widget: new BaseWidget(at), block: true }).range(
                  line.from,
                  line.to,
                ),
              );
              return false;
            }
            // An image alone on its line is drawn as the image (2.27); its path stays on a chip.
            if (isImagePath(name) && line.from === from && line.text.trimEnd() === text(from, to)) {
              const alias = children(node, "WikiLinkAlias")[0];
              out.push(
                Decoration.replace({
                  widget: new ImageWidget(
                    name,
                    "",
                    sizeOf(alias ? text(alias.from, alias.to) : null),
                  ),
                  block: true,
                }).range(line.from, line.to),
              );
              return false;
            }
            // A note, or one of its sections, alone on its line: its text, as Obsidian shows it.
            if (
              !isImagePath(name) &&
              !/\.[a-z0-9]+$/i.test(name.replace(/\.md$/i, "")) &&
              line.text.trim() === text(from, to) &&
              !isActive(from, to)
            ) {
              const heading = children(node, "WikiLinkHeading")[0];
              out.push(
                Decoration.replace({
                  widget: new NoteEmbedWidget(
                    name,
                    heading ? text(heading.from, heading.to) : null,
                  ),
                  block: true,
                }).range(line.from, line.to),
              );
              return false;
            }
            const alias = children(node, "WikiLinkAlias")[0];
            out.push(
              Decoration.replace({
                widget: isImagePath(name)
                  ? new InlineImageWidget(
                      name,
                      "",
                      sizeOf(alias ? text(alias.from, alias.to) : null),
                    )
                  : new EmbedWidget(target ? text(target.from, target.to) : ""),
              }).range(from, to),
            );
          }
          return false;
        case "WikiLink": {
          const target = children(node, "WikiLinkTarget")[0];
          const heading = children(node, "WikiLinkHeading")[0];
          const alias = children(node, "WikiLinkAlias")[0];
          if (alias) {
            const known = state.facet(knownDocs);
            const gone =
              known !== null &&
              target !== undefined &&
              resolveWiki(known.docs, known.path, text(target.from, target.to), null).kind ===
                "missing";
            out.push(
              hide.range(from, alias.from),
              mark(gone ? "cm-lp-link cm-lp-missing" : "cm-lp-link").range(alias.from, alias.to),
              hide.range(alias.to, to),
            );
            return false;
          }
          const shown = [target, heading].filter((n): n is SyntaxNode => Boolean(n));
          const [first, second] = shown;
          if (!first) return false;
          const known = state.facet(knownDocs);
          const missing =
            known !== null &&
            target !== undefined &&
            resolveWiki(known.docs, known.path, text(target.from, target.to), null).kind ===
              "missing";
          const cls = missing ? "cm-lp-link cm-lp-missing" : "cm-lp-link";
          out.push(hide.range(from, first.from), mark(cls).range(first.from, first.to));
          if (second) {
            out.push(
              Decoration.replace({ widget: new TextWidget(" › ", "cm-lp-link") }).range(
                first.to,
                second.from,
              ),
              mark("cm-lp-link").range(second.from, second.to),
            );
          }
          out.push(hide.range((second ?? first).to, to));
          return false;
        }
        // Obsidian's own syntax (core markdown/obsidian-*.ts): drawn as Obsidian
        // draws it. Math and a comment show their source to a cursor in them.
        case "Highlight": {
          const marks = children(node, "HighlightMark");
          const [open, close] = [marks[0], marks.at(-1)];
          if (open && close && open !== close) {
            out.push(hide.range(open.from, open.to), hide.range(close.from, close.to));
            if (open.to < close.from) out.push(mark("cm-lp-highlight").range(open.to, close.from));
          }
          return;
        }
        case "Hashtag":
          out.push(mark("cm-lp-tag").range(from, to));
          return false;
        case "HiddenComment":
          out.push(
            touches(from, to) ? mark("cm-lp-comment").range(from, to) : hide.range(from, to),
          );
          return false;
        case "HiddenCommentBlock":
          if (!isActive(from, to)) out.push(Decoration.replace({ block: true }).range(from, to));
          else
            for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++)
              out.push(line("cm-lp-comment").range(doc.line(n).from));
          return false;
        case "InlineMath":
        case "MathBlock": {
          const display = name === "MathBlock";
          if (display ? isActive(from, to) : touches(from, to)) {
            if (display)
              for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++)
                out.push(line("cm-lp-math-source").range(doc.line(n).from));
            return false;
          }
          const marks = children(node, "MathMark");
          const tex = text(marks[0]?.to ?? from, marks.at(-1)?.from ?? to).trim();
          out.push(
            Decoration.replace({ widget: new MathWidget(tex, display), block: display }).range(
              from,
              to,
            ),
          );
          return false;
        }
        case "FootnoteRef": {
          const label = children(node, "FootnoteLabel")[0];
          // Its number, never "[^1]": a note's mark is like a link's, which never shows.
          if (label)
            out.push(
              Decoration.replace({
                widget: new TextWidget(text(label.from, label.to), "cm-lp-footnote-ref"),
              }).range(from, to),
            );
          return false;
        }
        case "FootnoteDefinition": {
          out.push(line("cm-lp-footnote-def").range(doc.lineAt(from).from));
          const m = children(node, "FootnoteDefinitionMark")[0];
          const label = m ? /\[\^([^\]]+)\]/.exec(text(m.from, m.to))?.[1] : undefined;
          if (m && label)
            out.push(
              Decoration.replace({
                widget: new TextWidget(`${label}.`, "cm-lp-footnote-label"),
              }).range(m.from, m.to),
            );
          return;
        }
        case "ListMark": {
          const listName = node.parent?.parent?.name;
          const taskNode = node.parent ? children(node.parent, "Task")[0] : undefined;
          const box = taskNode ? children(taskNode, "TaskMarker")[0] : undefined;
          // "- [ ]" becomes a checkbox once its space is typed; until then it's a bullet.
          const task = box && started(box.to) ? taskNode : undefined;
          if (!started(to) && !task) {
            if (listName === "BulletList") pending(from, to);
            return;
          }
          if (listName === "BulletList" && !task) {
            const space = text(to, to + 1) === " " ? 1 : 0;
            // Lists of either kind it sits in, so a bullet under a numbered item is a level down.
            let depth = 0;
            for (let n = node.parent; n; n = n.parent)
              if (n.name === "BulletList" || n.name === "OrderedList") depth++;
            out.push(
              Decoration.replace({ widget: new BulletWidget(depth) }).range(from, to + space),
            );
          } else if (task) out.push(hide.range(from, to + (text(to, to + 1) === " " ? 1 : 0)));
          return;
        }
        case "TaskMarker": {
          if (!started(to)) return;
          const checked = /x/i.test(text(from, to));
          const space = text(to, to + 1) === " " ? 1 : 0;
          out.push(
            Decoration.replace({ widget: new CheckboxWidget(checked) }).range(from, to + space),
          );
          return;
        }
        default:
          return;
      }
    },
  });

  // The blank line between paragraphs is half a line, as gaps are in a doc,
  // except the one being typed on, one before a heading, and those inside code.
  // An empty text's one line is no gap: its placeholder ("Add notes") sits on a full line.
  for (let n = 1; n <= doc.lines && doc.length > 0; n++) {
    const ln = doc.line(n);
    if (ln.length > 0 || active.has(n)) continue;
    // A heading keeps its full line above: more room before a section than within it.
    if (n < doc.lines && /^#{1,6}[ \t]/.test(doc.line(n + 1).text)) continue;
    let inside = false;
    for (let node: SyntaxNode | null = tree.resolveInner(ln.from, 1); node; node = node.parent)
      if (KEEPS_BLANKS.has(node.name)) inside = true;
    if (!inside) out.push(line("cm-lp-gap").range(ln.from));
  }

  // An empty pair such as "****", left by ⌘B with nothing selected, hides
  // while the cursor waits between its marks for the text to make bold.
  if (focused) {
    const pos = state.selection.main.head;
    const m = emptyPairAt(state.doc, pos);
    if (m) out.push(hide.range(pos - m.length, pos), hide.range(pos, pos + m.length));
  }

  return Decoration.set(out, true);
}

/** Marks ⌘B, ⌘I, ⌘⇧X and code can leave empty around the cursor, longest first. */
export const EMPTY_PAIRS = ["**", "~~", "*", "`"];

/**
 * The mark of an empty pair around `pos`, such as "****", or null. The pair
 * must stand alone: "```" or "*****" around the cursor is something else,
 * such as a code fence, and is never hidden or removed.
 */
export function emptyPairAt(doc: EditorState["doc"], pos: number): string | null {
  for (const m of EMPTY_PAIRS) {
    const n = m.length;
    const c = m.charAt(0);
    if (
      doc.sliceString(pos - n, pos) === m &&
      doc.sliceString(pos, pos + n) === m &&
      doc.sliceString(pos - n - 1, pos - n) !== c &&
      doc.sliceString(pos + n, pos + n + 1) !== c
    ) {
      return m;
    }
  }
  return null;
}

const setFocused = StateEffect.define<boolean>();

type Preview = { focused: boolean; decorations: DecorationSet; atomic: RangeSet<Decoration> };

/** What live preview hides or replaces: the cursor treats each as one unit. */
function atomicOf(decorations: DecorationSet): RangeSet<Decoration> {
  const ranges: Range<Decoration>[] = [];
  decorations.between(0, Number.MAX_SAFE_INTEGER, (from, to, deco) => {
    if (to > from && (deco.spec as { class?: string }).class === undefined) {
      ranges.push(deco.range(from, to));
    }
  });
  return RangeSet.of(ranges, true);
}

function preview(state: EditorState, focused: boolean): Preview {
  const decorations = buildLivePreview(state, focused);
  return { focused, decorations, atomic: atomicOf(decorations) };
}

const previewField = StateField.define<Preview>({
  create: (state) => preview(state, false),
  update(value, tr) {
    let focused = value.focused;
    for (const e of tr.effects) if (e.is(setFocused)) focused = e.value;
    const stale =
      focused !== value.focused ||
      tr.docChanged ||
      tr.selection ||
      tr.startState.facet(knownDocs) !== tr.state.facet(knownDocs) ||
      tr.startState.field(tableWidths, false) !== tr.state.field(tableWidths, false) ||
      syntaxTree(tr.startState) !== syntaxTree(tr.state);
    return stale ? preview(tr.state, focused) : value;
  },
  provide: (field) => [
    EditorView.decorations.from(field, (v) => v.decorations),
    EditorView.atomicRanges.of((view) => view.state.field(field).atomic),
  ],
});

/**
 * Where a line's text starts once its hidden prefix ("## ", "> ", "- [ ] ")
 * is skipped, or null when it has none. A cursor never rests before such a
 * prefix, so typing at the start of a heading types into the heading.
 */
export function textStart(state: EditorState, lineFrom: number): number | null {
  const { atomic } = state.field(previewField);
  const line = state.doc.lineAt(lineFrom);
  let pos = line.from;
  while (pos < line.to && /[ \t]/.test(state.sliceDoc(pos, pos + 1))) pos++;
  let moved = false;
  for (;;) {
    let next = -1;
    atomic.between(pos, pos, (from, to) => {
      if (from === pos && to > next) next = to;
    });
    if (next <= pos) break;
    pos = next;
    moved = true;
  }
  return moved ? pos : null;
}

const skipPrefix = EditorState.transactionFilter.of((tr) => {
  if (tr.docChanged || !tr.selection) return tr;
  const sel = tr.selection;
  if (sel.ranges.length !== 1 || !sel.main.empty) return tr;
  const head = sel.main.head;
  const line = tr.state.doc.lineAt(head);
  if (head !== line.from) return tr;
  const start = textStart(tr.state, line.from);
  if (start === null) return tr;
  // Moving left from the text's start goes on to the line before, as in a doc.
  const before = tr.startState.selection.main.head;
  const target = before === start && line.from > 0 ? line.from - 1 : start;
  return [tr, { selection: { anchor: target }, sequential: true }];
});

/**
 * A rule is drawn, never shown as "---", and the cursor on its line rests
 * after it. Text typed or pasted there goes on a line of its own under the
 * rule, where it would otherwise be joined to the dashes and the rule lost.
 * More of the rule's own characters, or spaces, are still the rule.
 */
const typeAfterRule = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || !tr.isUserEvent("input")) return tr;
  let at = -1;
  let typed = "";
  let edits = 0;
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    edits++;
    if (fromA === toA) {
      at = fromA;
      typed = inserted.toString();
    }
  });
  if (edits !== 1 || at < 0 || typed === "" || /^[\s\-*_]*$/.test(typed)) return tr;
  const rule = syntaxTree(tr.startState).resolveInner(at, -1);
  if (rule.name !== "HorizontalRule" || rule.to !== at) return tr;
  const userEvent = tr.annotation(Transaction.userEvent);
  return {
    changes: { from: at, insert: `\n${typed}` },
    selection: { anchor: at + 1 + typed.length },
    scrollIntoView: true,
    ...(userEvent === undefined ? {} : { userEvent }),
  };
});

/** An empty pair the cursor leaves without typing into it is removed. */
const dropEmptyPair = EditorState.transactionFilter.of((tr) => {
  if (tr.docChanged || !tr.selection) return tr;
  const before = tr.startState.selection.main;
  if (!before.empty || tr.selection.main.head === before.head) return tr;
  const pos = before.head;
  const m = emptyPairAt(tr.startState.doc, pos);
  if (!m) return tr;
  return [tr, { changes: { from: pos - m.length, to: pos + m.length }, sequential: true }];
});

/** Live preview for a page: the decorations, kept in step with focus. */
export const livePreview = [
  previewField,
  // With marks hidden, edits must keep them valid (edit-guard.ts).
  editGuard,
  skipPrefix,
  typeAfterRule,
  dropEmptyPair,
  EditorView.focusChangeEffect.of((_, focusing) => setFocused.of(focusing)),
];
