/**
 * Markdown as Think and the map show it: tables, lists, quotes and callouts, from an agent's reply or a section's text.
 */
import { sectionBody, type SectionNode } from "@anur/core";
import { useState } from "react";
import { anur } from "../bridge.ts";
import { inlineRuns, type Run } from "../layout/inline-markdown.ts";
import { openWebLink } from "./open-link.ts";
import { Icon } from "./think-parts.tsx";

/** A section's own text, without its heading line; a bullet's, flush left. */
export function bodyOf(text: string, s: SectionNode): string {
  return sectionBody(text, s);
}

/** A table row's cells; `\\|`, as in a wiki link's alias, stays in its cell. */
export function cellsOf(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"));
}

export const DELIMITER = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

/**
 * Splits a block around its first table: the lines before it, the table's
 * rows, and the lines after. A table is a row of cells, a `---` delimiter
 * row, then rows until a line that isn't one.
 */
export function splitTable(lines: string[]) {
  const at = lines.findIndex(
    (l, i) => l.includes("|") && DELIMITER.test(lines[i + 1] ?? "") && lines[i + 1]?.includes("-"),
  );
  if (at < 0) return null;
  let end = at + 2;
  while (end < lines.length && (lines[end] ?? "").includes("|")) end++;
  return { before: lines.slice(0, at), rows: lines.slice(at, end), after: lines.slice(end) };
}

/** Light Markdown for a reply: paragraphs, bullets, tables and inline styles. */
export const BULLET = /^\s*(?:[-*+]|\d+[.)])\s/;

/** A thematic break: three or more `-`, `*` or `_` alone on a line, spaces between allowed. */
export const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

/**
 * A block split where its kind changes, as Markdown reads it: a heading is
 * its own block, and a list right after a line of text starts a new one.
 */
export function byKind(block: string): string[] {
  const out: string[][] = [];
  type Kind = "heading" | "list" | "text" | "quote" | "rule";
  let kind: Kind | null = null;
  for (const line of block.split("\n")) {
    // A rule first: "* * *" would read as a bullet, "---" under text as more text.
    const next: Kind = RULE.test(line)
      ? "rule"
      : /^\s*>/.test(line)
        ? "quote"
        : /^#{1,6}\s/.test(line)
          ? "heading"
          : BULLET.test(line) || (kind === "list" && /^\s+\S/.test(line))
            ? "list"
            : "text";
    if (next !== kind || next === "heading" || next === "rule") out.push([]);
    out.at(-1)?.push(line);
    kind = next;
  }
  return out.map((l) => l.join("\n"));
}

/** A callout's colour, as Obsidian groups its types. */
export function calloutTone(type: string): string {
  const t = type.toLowerCase();
  if (["tip", "hint", "important", "success", "check", "done"].includes(t)) return "green";
  if (["warning", "caution", "attention", "question", "help", "faq"].includes(t)) return "amber";
  if (["failure", "fail", "missing", "danger", "error", "bug"].includes(t)) return "red";
  if (["quote", "cite", "example"].includes(t)) return "grey";
  return "blue";
}

/**
 * A quote block: Obsidian's callout when its first line is "[!type] Title",
 * drawn with its title as on the page; otherwise a plain quote.
 */
export function Quote({ block }: { block: string }) {
  const lines = block.split("\n").map((l) => l.replace(/^\s*>\s?/, ""));
  const head = /^\[!([\w-]+)\][+-]?\s*(.*)$/.exec(lines[0] ?? "");
  if (!head) {
    return (
      <blockquote className="md-quote">
        <Markdown text={lines.join("\n")} />
      </blockquote>
    );
  }
  const type = head[1] ?? "note";
  const label = type.charAt(0).toUpperCase() + type.slice(1);
  const title = head[2]?.trim() ?? "";
  const rest = lines.slice(1).join("\n").trim();
  // As the page draws it: the type, then the title, formatted.
  return (
    <div className={`md-callout ${calloutTone(type)}`}>
      <div className="md-callout-title">
        <span className="md-callout-type">{label}</span>
        {title
          ? inlineRuns(title).map((r, j) => (
              <span key={j} className={r.marks.map((m) => `md-${m}`).join(" ") || undefined}>
                {r.text}
              </span>
            ))
          : null}
      </div>
      {rest ? <Markdown text={rest} /> : null}
    </div>
  );
}

/** Text split at its fenced code blocks: prose, and code with its language. */
export function fenced(text: string): ({ code: string; lang: string } | { prose: string })[] {
  const out: ({ code: string; lang: string } | { prose: string })[] = [];
  const fence = /^([ \t]*)(`{3,}|~{3,})([^\n`]*)\n([\s\S]*?)(?:^[ \t]*\2[ \t]*$|(?![\s\S]))/gm;
  let at = 0;
  for (const m of text.matchAll(fence)) {
    const before = text.slice(at, m.index).trim();
    if (before) out.push({ prose: before });
    // A fence indented in a list: its lines lose that indent, as CommonMark reads them.
    const indent = (m[1] ?? "").length;
    const strip = new RegExp(`^[ \\t]{0,${String(indent)}}`, "gm");
    const body = (m[4] ?? "").replace(/\n$/, "");
    out.push({ code: indent ? body.replace(strip, "") : body, lang: (m[3] ?? "").trim() });
    at = m.index + m[0].length;
  }
  const after = text.slice(at).trim();
  if (after) out.push({ prose: after });
  return out;
}

/**
 * Markdown as Anur's panels show it. Code and drawings in a fenced block are
 * set as a code block, each line as written (feedback 2026-11-20 #3).
 */
export function Markdown({ text }: { text: string }) {
  if (!/^[ \t]*(`{3,}|~{3,})/m.test(text)) return <Prose text={text} />;
  return (
    <>
      {fenced(text).map((part, i) =>
        "code" in part ? (
          <CodeBlock key={i} code={part.code} lang={part.lang} />
        ) : (
          <Prose key={i} text={part.prose} />
        ),
      )}
    </>
  );
}

/** A fenced block, its language and a Copy button over it, as in Claude's apps. */
function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="md-codeblock-wrap">
      <div className="md-codeblock-head">
        <span className="md-codeblock-lang">{lang.split(/\s/)[0]}</span>
        <button
          type="button"
          className="md-codeblock-copy"
          aria-label={copied ? "Copied" : "Copy code"}
          title={copied ? "Copied" : "Copy code"}
          onClick={() => {
            void anur.call("clipboard:write", { text: code }).then(() => {
              setCopied(true);
              setTimeout(() => {
                setCopied(false);
              }, 1500);
            });
          }}
        >
          <Icon name={copied ? "copied" : "copy"} />
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="md-codeblock" data-lang={lang || undefined}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

export type ListItem = { text: string; task: boolean | null; lists: List[] };
export type List = { ordered: boolean; start: number; items: ListItem[] };

const ITEM = /^(\s*)(?:([-*+])|(\d{1,9})[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
const width = (indent: string) => indent.replace(/\t/g, "    ").length;

/**
 * A list block as nested lists: an item indented two or more past the one
 * above starts a list inside it; a numbered list keeps its first number; a
 * line under an item that isn't one continues it.
 */
export function listTree(lines: string[]): List[] {
  const roots: List[] = [];
  const stack: { indent: number; list: List; holder: List[] }[] = [];
  for (const line of lines) {
    const m = ITEM.exec(line);
    const top = stack.at(-1);
    if (!m) {
      const last = top?.list.items.at(-1);
      if (last && line.trim()) last.text = `${last.text} ${line.trim()}`;
      continue;
    }
    const indent = width(m[1] ?? "");
    const ordered = m[3] !== undefined;
    const item: ListItem = {
      text: m[5] ?? "",
      task: m[4] === undefined ? null : m[4] !== " ",
      lists: [],
    };
    while (stack.length > 1 && indent < (stack.at(-1)?.indent ?? 0)) stack.pop();
    const at = stack.at(-1);
    const parent = at?.list.items.at(-1);
    if (!at || (parent && indent >= at.indent + 2)) {
      const holder = at && parent ? parent.lists : roots;
      const list: List = { ordered, start: ordered ? Number(m[3]) : 1, items: [item] };
      holder.push(list);
      stack.push({ indent, list, holder });
    } else if (at.list.ordered !== ordered) {
      // A bullet after numbers, or numbers after bullets, at one level: a new list beside it.
      const list: List = { ordered, start: ordered ? Number(m[3]) : 1, items: [item] };
      at.holder.push(list);
      stack[stack.length - 1] = { indent, list, holder: at.holder };
    } else at.list.items.push(item);
  }
  return roots;
}

const SAFE_LINK = /^(?:https?:|mailto:)/i;
const BARE_URL = /\bhttps?:\/\/[^\s<>()[\]{}"']+[^\s<>()[\]{}"'.,;:!?*_~]/g;

/** One run's text with its bare web addresses as links, as chat apps show them. */
function withBareLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let at = 0;
  for (const m of text.matchAll(BARE_URL)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ text: m[0], href: m[0] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** A line's inline Markdown as spans; web and mail links open as Settings says. */
export function Inline({ text }: { text: string }) {
  const runs: Run[] = inlineRuns(text).flatMap((r) =>
    r.href || r.marks.includes("code")
      ? [r]
      : withBareLinks(r.text).map((p) =>
          p.href
            ? { ...r, text: p.text, marks: [...r.marks, "link" as const], href: p.href }
            : r.text === p.text
              ? r
              : { ...r, text: p.text },
        ),
  );
  return (
    <>
      {runs.map((r, j) => {
        const className = r.marks.map((m) => `md-${m}`).join(" ") || undefined;
        const href = r.href;
        return href && SAFE_LINK.test(href) ? (
          <a
            key={j}
            className={className}
            href={href}
            title={href}
            onClick={(e) => {
              e.preventDefault();
              void openWebLink(href);
            }}
          >
            {r.text}
          </a>
        ) : (
          <span key={j} className={className}>
            {r.text}
          </span>
        );
      })}
    </>
  );
}

function ListView({ list }: { list: List }) {
  const items = list.items.map((item, i) => (
    <li key={i} className={item.task === null ? undefined : "md-task"}>
      {item.task === null ? null : (
        <input
          type="checkbox"
          checked={item.task}
          disabled
          aria-label={item.task ? "Done" : "Not done"}
        />
      )}
      <Inline text={item.text} />
      {item.lists.map((l, j) => (
        <ListView key={j} list={l} />
      ))}
    </li>
  ));
  return list.ordered ? (
    <ol className="think-list" start={list.start === 1 ? undefined : list.start}>
      {items}
    </ol>
  ) : (
    <ul className="think-list">{items}</ul>
  );
}

function Prose({ text }: { text: string }) {
  // A table's blank-line-free rows stay one block; anything around it is its own block.
  const blocks = text.split(/\n{2,}/).flatMap((block) => {
    const out: string[] = [];
    let rest = block.split("\n");
    for (let t = splitTable(rest); t; t = splitTable(rest)) {
      if (t.before.length) out.push(t.before.join("\n"));
      out.push(t.rows.join("\n"));
      rest = t.after;
    }
    if (rest.length) out.push(rest.join("\n"));
    return out.flatMap((part) => (splitTable(part.split("\n")) ? [part] : byKind(part)));
  });
  return (
    <>
      {blocks.map((block, b) => {
        const lines = block.split("\n");
        if (/^\s*>/.test(lines[0] ?? "")) return <Quote key={b} block={block} />;
        const bullets = BULLET.test(lines[0] ?? "");
        if (RULE.test(block)) return <hr key={b} className="md-rule" />;
        const render = (line: string, i: number) => (
          <span key={i}>
            <Inline text={line} />
          </span>
        );
        const table = splitTable(lines);
        if (table && table.before.length === 0) {
          const [head = "", delimiter = "", ...rows] = table.rows;
          const align = cellsOf(delimiter).map((c) =>
            c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : undefined,
          );
          return (
            <div key={b} className="think-table-wrap">
              <table className="think-table">
                <thead>
                  <tr>
                    {cellsOf(head).map((c, i) => (
                      <th key={i} style={{ textAlign: align[i] }}>
                        {render(c, i)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, j) => (
                    <tr key={j}>
                      {cellsOf(r).map((c, i) => (
                        <td key={i} style={{ textAlign: align[i] }}>
                          {render(c, i)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (bullets)
          return (
            <div key={b} className="md-lists">
              {listTree(lines).map((l, i) => (
                <ListView key={i} list={l} />
              ))}
            </div>
          );
        if (/^#{1,6}\s/.test(block))
          return (
            <p key={b} className={`think-heading h${String(/^#+/.exec(block)?.[0].length ?? 1)}`}>
              {render(block, 0)}
            </p>
          );
        return (
          <p key={b}>
            {lines.map((l, i) => (
              <span key={i}>
                {i > 0 ? <br /> : null}
                {render(l, i)}
              </span>
            ))}
          </p>
        );
      })}
    </>
  );
}
