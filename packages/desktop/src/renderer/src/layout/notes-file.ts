/**
 * Notes dropped or pasted on the first question (35.2), read as text in the
 * page, so the Mac app and the web map read a file the same way: plain text,
 * Markdown and a board's CSV as they are, a Word file from its XML, a PDF
 * through pdf.js, loaded only when one is dropped.
 */
import { strFromU8, unzipSync } from "fflate";

/** What the box takes, by extension. */
export const NOTES_TYPES = [".txt", ".md", ".markdown", ".csv", ".docx", ".pdf"] as const;

/** The most of a file's text sent with the question: a long transcript, not a book. */
export const NOTES_MAX = 60_000;

export type Notes = { name: string; text: string; cut: boolean };

const extOf = (name: string) => /\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? "";

/** Whether the box takes this file. */
export function takesNotes(name: string): boolean {
  return (NOTES_TYPES as readonly string[]).includes(extOf(name));
}

/** A Word file's paragraphs, from `word/document.xml`: each `<w:p>` a line, its `<w:t>` runs joined. */
export function docxText(bytes: Uint8Array): string {
  const files = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" });
  const xml = files["word/document.xml"];
  if (!xml) return "";
  return strFromU8(xml)
    .split(/<\/w:p>/)
    .map((p) =>
      [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g)]
        .map((m) => (m[1] === undefined ? (m[0] === "<w:tab/>" ? "\t" : "\n") : m[1]))
        .join(""),
    )
    .map((line) => unescapeXml(line).trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function unescapeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** A PDF's text, page by page, through pdf.js in a worker. */
/** How far a file's reading is: pages done of pages, for a PDF; of is 0 until known. */
export type Progress = (done: number, of: number) => void;

async function pdfText(bytes: Uint8Array, progress?: Progress): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: bytes });
  const doc = await task.promise;
  progress?.(0, doc.numPages);
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(
      content.items
        .map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : ""))
        .join("")
        .trim(),
    );
    progress?.(i, doc.numPages);
    if (pages.join("\n\n").length > NOTES_MAX) break;
  }
  await task.destroy();
  return pages.join("\n\n").trim();
}

/** A file's text, cut to the most a question carries; null for a type the box doesn't take. */
export async function readNotes(file: File, progress?: Progress): Promise<Notes | null> {
  const ext = extOf(file.name);
  if (!takesNotes(file.name)) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text =
    ext === ".docx"
      ? docxText(bytes)
      : ext === ".pdf"
        ? await pdfText(bytes, progress)
        : new TextDecoder().decode(bytes).replace(/\r\n?/g, "\n").trim();
  return {
    name: file.name,
    text: text.slice(0, NOTES_MAX),
    cut: text.length > NOTES_MAX,
  };
}

/** Text long enough to be notes rather than a question: several lines, or a page of it. */
export function looksLikeNotes(text: string): boolean {
  const t = text.trim();
  return t.split("\n").filter((l) => l.trim()).length >= 5 || t.length >= 600;
}

/**
 * The question with the notes it brings: the file's text under its name, and
 * how to lay notes out, so action items become tasks with who and when.
 */
export function withNotes(
  question: string,
  notes: readonly Notes[],
  /** Files attached for the agent to read itself (Mac), which are notes too. */
  attached = 0,
): string {
  // Every file together within the most a question carries, the later ones cut first.
  let left = NOTES_MAX;
  const files = notes.map((n) => {
    const text = n.text.slice(0, Math.max(0, left));
    left -= text.length;
    const cut = n.cut || text.length < n.text.length;
    return `<file name="${n.name.replace(/"/g, "'")}">\n${text}${cut ? "\n[cut here: the rest of the file is longer than Anur sends]" : ""}\n</file>`;
  });
  const said = [question.trim(), ...files].filter(Boolean).join("\n\n");
  if (!notes.length && !attached && !looksLikeNotes(question)) return said;
  return `${said}\n\nThese are notes. Lay them out as a map: the topics as sections, what was decided under each, and open questions as questions. Each action item is a task under a "Next steps" section, with its owner when the notes name one, set as the task's mark where your tools can. A date the notes give goes in the task's text; never set due dates: the person sets those.`;
}

/** What a read file's chip says beside its name: how much was read. */
export function notesSize(n: Notes): string {
  const words = n.text.split(/\s+/).filter(Boolean).length;
  return `${words.toLocaleString("en-US")} ${words === 1 ? "word" : "words"}${n.cut ? ", the start" : ""}`;
}

/** A file for the agent to read itself, as the page sends it to Anur Connect (35.7). */
export type Upload = { name: string; data: string };

/** The most of a file the web map sends Anur Connect: 15 MB, as its protocol takes. */
export const UPLOAD_MAX = 15_000_000;

/** A file's bytes as base64, for Connect; null when it's too big to send. */
export async function uploadOf(file: File): Promise<Upload | null> {
  if (file.size > UPLOAD_MAX) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { name: file.name.replace(/[/\\:]/g, "-").slice(0, 200), data: btoa(bin) };
}
