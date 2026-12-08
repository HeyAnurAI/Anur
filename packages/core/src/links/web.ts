/**
 * Links to outside addresses written in a section's text, as Markdown
 * `[label](url)`: a box on the map shows them, and ⌘K writes one.
 */

/** A link to an outside address, with where it is in the text it was read from. */
export type WebLink = { label: string; url: string; from: number; to: number };

/**
 * Addresses the Mac is asked to open: the web, mail, and the Claude and
 * Obsidian apps. Never a file or anything else that could run on the Mac.
 */
export const opensOutside = (url: string): boolean =>
  /^(https?:|mailto:|claude:|obsidian:)/i.test(url.trim());

const LINK =
  /(!?)\[((?:\\.|[^\]\\\n])*)\]\([ \t]*(<[^>\n]*>|[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)(?:[ \t]+"[^"\n]*")?[ \t]*\)/g;

/** Code keeps its text, so a link shown in code is never read as one. */
const maskCode = (text: string) =>
  text
    .replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1\2[ \t]*$|(?![\s\S]))/gm, (m) =>
      m.replace(/[^\n]/g, " "),
    )
    .replace(/(`+)[^`\n][\s\S]*?\1/g, (m) => m.replace(/[^\n]/g, " "));

/**
 * An address as pasted, made one address: quotes and the `< >` chat apps wrap
 * links in come off, and of several in brackets the first is kept, so
 * `<claude://a><claude://a>` is `claude://a`.
 */
export function cleanAddress(typed: string): string {
  const t = typed.trim().replace(/^["'“‘]+|["'”’]+$/g, "");
  const wrapped = /<([a-z][a-z0-9+.-]*:[^<>\s]*)>/i.exec(t);
  if (wrapped?.[1]) return wrapped[1];
  return t.replace(/^<+|>+$/g, "").trim();
}

/** The links in `text` that point outside, in order; never an image, nor one in code. */
export function webLinks(text: string): WebLink[] {
  const out: WebLink[] = [];
  for (const m of maskCode(text).matchAll(LINK)) {
    if (m[1]) continue;
    const at = m.index;
    const raw = text.slice(at, at + m[0].length);
    const inner = new RegExp(LINK.source).exec(raw);
    if (!inner) continue;
    const written = inner[3] ?? "";
    const plain = written.startsWith("<") ? written.slice(1, -1).trim() : written;
    // An address written with brackets inside, as `https://<claude://a>`, is read as the one in them.
    const url = plain.includes("<") ? cleanAddress(plain.replace(/^https?:\/\/(?=<)/i, "")) : plain;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) continue;
    out.push({
      label: (inner[2] ?? "").replace(/\\(.)/g, "$1").trim(),
      url,
      from: at,
      to: at + m[0].length,
    });
  }
  return out;
}

/** A link as Markdown: the label is the address when none is given. */
export function linkMarkdown(label: string, url: string): string {
  const address = url.trim();
  const words = (label.trim() || address).replace(/\s*\n\s*/g, " ");
  return `[${words.replace(/[\\[\]]/g, "\\$&")}](${/[\s()<>]/.test(address) ? `<${address}>` : address})`;
}

/**
 * What to delete to take the link at `from`–`to` out of `doc`: a link alone
 * on its line goes with the line and one blank line beside it, so no gap is
 * left; a link among words goes with the space before it.
 */
export function linkRemoval(doc: string, from: number, to: number): { from: number; to: number } {
  const start = doc.lastIndexOf("\n", from - 1) + 1;
  const nl = doc.indexOf("\n", to);
  const end = nl === -1 ? doc.length : nl;
  if (doc.slice(start, from).trim() || doc.slice(to, end).trim())
    return { from: doc[from - 1] === " " ? from - 1 : from, to };
  // The line with its newline, then the blank line after it, else the one before it.
  const after = nl === -1 ? end : nl + 1;
  if (doc.startsWith("\n", after)) return { from: start, to: after + 1 };
  if (start >= 2 && doc.slice(start - 2, start) === "\n\n") return { from: start - 1, to: after };
  return { from: start, to: after };
}
