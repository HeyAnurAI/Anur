import { gfm } from "@joplin/turndown-plugin-gfm";
import TurndownService from "turndown";

/**
 * What a doc editor or a web page puts on the clipboard, as Markdown: a paste
 * from Google Docs, Word, Notion, Slack or a browser keeps its headings, bold,
 * links, lists and tables, as it would in any doc editor. Turndown walks the
 * HTML; the rules here are for what those apps write that isn't plain HTML.
 */

const styleOf = (node: Node) => (node as HTMLElement).getAttribute("style") ?? "";
const BOLD = /font-weight:\s*(?:bold|[6-9]00)/i;
const PLAIN_WEIGHT = /font-weight:\s*(?:normal|[1-4]00)/i;
const ITALIC = /font-style:\s*italic/i;
const STRUCK = /text-decoration[^;]*line-through/i;
const HEADING = /^H[1-6]$/;

const inHeading = (node: Node) => {
  for (let n = node.parentNode; n; n = n.parentNode) if (HEADING.test(n.nodeName)) return true;
  return false;
};

const isList = (node: Node | null) => node?.nodeName === "UL" || node?.nodeName === "OL";

const indented = (text: string) => text.replace(/\n(?!\n)/g, "\n    ");

/** Word writes a list as paragraphs, each starting with its own bullet or number. */
const WORD_LIST = /mso-list:|^MsoListParagraph/i;
const isWordItem = (node: Node | null): node is HTMLElement =>
  node?.nodeName === "P" &&
  (WORD_LIST.test(styleOf(node)) ||
    WORD_LIST.test((node as HTMLElement).getAttribute("class") ?? ""));
const wordLevel = (node: Node) => Number(/level(\d+)/.exec(styleOf(node))?.[1] ?? 1);
// "o" is Word's second-level bullet, not a letter in a lettered list.
const WORD_MARK = /^\s*(?:([·•o§▪◦\-–*])|((?:\d+|[A-Za-z]{1,4})[.)]))\s+/;
const wordNumbered = (node: Node) => Boolean(WORD_MARK.exec(node.textContent ?? "")?.[2]);
/** Marks a line made from one of Word's list paragraphs, until the blank lines between them are closed up. */
const WORD_ITEM = "\uE000";

/**
 * Only what would change how the text reads: a backslash the page would show
 * is worse than a character left alone, so "snake_case" and "5 * 3" stay as
 * they are.
 */
function escapeText(text: string): string {
  return text
    .replace(/\\(?=[!-/:-@[-`{-~])/g, "\\\\")
    .replace(/\*(?=\S)|(?<=\S)\*/g, "\\*")
    .replace(/(?<![\p{L}\p{N}])_(?=\S)|(?<=\S)_(?![\p{L}\p{N}])/gu, "\\_")
    .replace(/`/g, "\\`")
    .replace(/~~/g, "\\~~")
    .replace(/\[(?=\[|[^\]\n]*\]\()/g, "\\[")
    .replace(/<(?=[A-Za-z/!])/g, "\\<")
    .replace(/^(#{1,6}) /, "\\$1 ")
    .replace(/^>/, "\\>")
    .replace(/^([-+]) /, "\\$1 ")
    .replace(/^(\d+)\. /, "$1\\. ");
}

let made: TurndownService | null = null;

function service(): TurndownService {
  if (made) return made;
  const s = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
    emDelimiter: "*",
    hr: "---",
    // A line break inside a paragraph is a new line of it, as the page shows one.
    br: "",
  });
  s.use(gfm);
  s.escape = escapeText;
  s.remove(["style", "script", "head", "title", "meta", "link", "noscript"]);

  // Google Docs wraps the whole copy in a <b> that says "not bold".
  s.addRule("notBold", {
    filter: (node) =>
      (node.nodeName === "B" || node.nodeName === "STRONG") && PLAIN_WEIGHT.test(styleOf(node)),
    replacement: (content) => content,
  });

  // Google Docs and Word say bold, italic and struck in a span's style.
  s.addRule("styledSpan", {
    filter: (node) => {
      if (node.nodeName !== "SPAN") return false;
      const style = styleOf(node);
      return BOLD.test(style) || ITALIC.test(style) || STRUCK.test(style);
    },
    replacement: (content, node) => {
      if (!content.trim()) return content;
      const style = styleOf(node);
      let out = content;
      if (STRUCK.test(style)) out = `~~${out}~~`;
      if (ITALIC.test(style)) out = `*${out}*`;
      // A heading is bold already.
      if (BOLD.test(style) && !inHeading(node)) out = `**${out}**`;
      return out;
    },
  });

  // A picture the page can't reach later (pasted bytes, a file on another computer) is left out.
  s.addRule("unreachableImage", {
    filter: (node) =>
      node.nodeName === "IMG" && !/^https?:\/\//i.test(node.getAttribute("src") ?? ""),
    replacement: () => "",
  });

  s.addRule("list", {
    filter: ["ul", "ol"],
    replacement: (content, node) => {
      const body = content.replace(/^\n+|\n+$/g, "");
      const parent = node.parentNode;
      // Google Docs puts a nested list beside the item it belongs under, not inside it.
      if (isList(parent)) return `    ${indented(body)}${node.nextSibling ? "\n" : ""}`;
      if (parent?.nodeName === "LI") return `\n${body}`;
      return `\n\n${body}\n\n`;
    },
  });

  s.addRule("listItem", {
    filter: "li",
    replacement: (content, node) => {
      const parent = node.parentNode as HTMLElement | null;
      let marker = "- ";
      if (parent?.nodeName === "OL") {
        let index = Number(parent.getAttribute("start") ?? 1);
        for (let n = node.previousSibling; n; n = n.previousSibling)
          if (n.nodeName === "LI") index++;
        marker = `${String(index)}. `;
      }
      const body = content
        .replace(/^\n+|\n+$/g, "")
        // A nested list sits right under its item, and a ticked box has one space after it.
        .replace(/\n{2,}(?=\s*(?:[-*+]|\d+\.) )/g, "\n")
        .replace(/^(\[[ xX]\]) +/, "$1 ");
      return `${marker}${indented(body)}${node.nextSibling ? "\n" : ""}`;
    },
  });

  s.addRule("wordListItem", {
    filter: (node) => isWordItem(node),
    replacement: (content, node) => {
      const text = content.replace(/\u00a0/g, " ").trim();
      const mark = WORD_MARK.exec(text);
      const level = wordLevel(node);
      let marker = "- ";
      if (mark?.[2]) {
        // Its number is its place among the numbered items before it at this level.
        let index = 1;
        for (let n = node.previousSibling; n; n = n.previousSibling) {
          if (n.nodeType !== 1) continue;
          if (!isWordItem(n) || wordLevel(n) < level) break;
          if (wordLevel(n) > level) continue;
          if (!wordNumbered(n)) break;
          index++;
        }
        marker = `${String(index)}. `;
      }
      const body = mark ? text.slice(mark[0].length) : text;
      return `\n\n${WORD_ITEM}${"    ".repeat(Math.max(0, level - 1))}${marker}${body}\n\n`;
    },
  });

  made = s;
  return s;
}

const NUMBERED = /^\s*\d+\. /;
const indentOf = (line: string) => /^\s*/.exec(line)?.[0].length ?? 0;

/** Markdown as the page keeps it: no stray blank lines, Word's lists closed up, a table's first row its header. */
function tidy(markdown: string): string {
  const lines = markdown.replace(/\u00a0/g, " ").split("\n");
  const out: string[] = [];
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) {
      out.push(line);
      continue;
    }
    let text = line.trim() === "" ? "" : line.replace(/\s+$/, "");
    if (text === "") {
      const before = out.at(-1) ?? "";
      const after = lines.slice(i + 1).find((l) => l.trim() !== "") ?? "";
      if (before === "") continue;
      // Word's items are one list, unless bullets turn to numbers at the same depth.
      if (before.startsWith(WORD_ITEM) && after.startsWith(WORD_ITEM)) {
        const [a, b] = [before.slice(1), after.slice(1)];
        if (indentOf(a) !== indentOf(b) || NUMBERED.test(a) === NUMBERED.test(b)) continue;
      }
    }
    // A table's cells without padding, and a heading without bold: it is bold already.
    if (/^\|.*\|$/.test(text)) text = text.replace(/ +\|/g, " |").replace(/\| +/g, "| ");
    out.push(text.replace(/^(#{1,6}) \*\*(.+)\*\*$/, "$1 $2"));
  }
  return (
    out
      .join("\n")
      .replaceAll(WORD_ITEM, "")
      // A table with no header row comes out with an empty one: its first row is the header.
      .replace(/^\|(?: *\|)+\n(\|(?: *:?-+:? *\|)+)\n(\|[^\n]*\|)$/gm, "$2\n$1")
      .trim()
  );
}

/** The copied HTML as Markdown. */
export function htmlToMarkdown(html: string): string {
  // Windows and Chromium mark the copied part inside a whole page.
  const fragment = /<!--StartFragment-->([\s\S]*?)<!--EndFragment-->/i.exec(html)?.[1] ?? html;
  return tidy(service().turndown(fragment));
}

/** Text that is Markdown already, as copied from Obsidian, GitHub or another Markdown editor. */
export function looksLikeMarkdown(plain: string): boolean {
  return (
    /^#{1,6} \S/m.test(plain) ||
    /\*\*[^*\n]+\*\*/.test(plain) ||
    /\[[^\]\n]+\]\([^)\n]+\)/.test(plain) ||
    /\[\[[^\]\n]+\]\]/.test(plain) ||
    /^\s*(```|~~~)/m.test(plain) ||
    /^\|?(?: *:?-{3,}:? *\|)+/m.test(plain) ||
    /^\s*[-*+] \[[ xX]\] /m.test(plain)
  );
}

/** A code editor's copy: coloured spans in a block that keeps its spaces. The plain text is the code. */
const FROM_CODE_EDITOR = /<(?:div|pre)\b[^>]*style=["'][^"']*white-space:\s*pre\s*[;"']/i;

const squeezed = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * What to paste for a clipboard holding both HTML and plain text: the HTML as
 * Markdown, or null when the plain text is the better paste (it is Markdown
 * already, it is code, or the HTML adds nothing to it).
 */
export function markdownFromClipboard(html: string, plain: string): string | null {
  if (html.trim() === "" || looksLikeMarkdown(plain) || FROM_CODE_EDITOR.test(html)) return null;
  const markdown = htmlToMarkdown(html);
  if (markdown === "" || squeezed(markdown) === squeezed(plain)) return null;
  // A few words copied with the space before or after them keep it.
  if (markdown.includes("\n")) return markdown;
  return `${/^[ \t]/.test(plain) ? " " : ""}${markdown}${/[ \t]$/.test(plain) ? " " : ""}`;
}
