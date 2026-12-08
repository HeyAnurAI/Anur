/**
 * ⌘P (File › Print…): the page prints the whole doc, set as a document, and
 * the map prints the whole map, fitted to a landscape sheet, each shown in a
 * preview window first. What prints is built
 * apart from the app: the page's editor holds only the lines in view, and
 * the map only the part on screen.
 */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { anur } from "../bridge.ts";
import { mapDrawn, NOT_THE_MAP } from "./map-share.ts";
import { Markdown } from "./Markdown.tsx";

/** The doc without its properties block, as Markdown blocks split at each heading. */
export function printBlocks(text: string): { level: number; text: string }[] {
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const out: { level: number; text: string }[] = [];
  let chunk: string[] = [];
  let fence = false;
  const flush = () => {
    const t = chunk.join("\n").trim();
    if (t) out.push({ level: 0, text: t });
    chunk = [];
  };
  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h = fence ? null : /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      out.push({ level: (h[1] ?? "#").length, text: (h[2] ?? "").trim() });
    } else chunk.push(line);
  }
  flush();
  return out;
}

function PrintedPage({ text }: { text: string }) {
  return (
    <article className="print-page">
      {printBlocks(text).map((b, i) => {
        if (b.level === 0) return <Markdown key={i} text={b.text} />;
        const H = `h${String(Math.min(6, b.level))}` as "h1";
        return <H key={i}>{b.text}</H>;
      })}
    </article>
  );
}

/** A sheet's printable width and height, in CSS pixels: A4 landscape, less margins. */
const SHEET = { w: 1030, h: 700 };

/**
 * The whole map, fitted to the sheet: a copy of all that's drawn, without the parts for
 * editing. The copy sits in a copy of the map's own element, so every look that hangs off
 * it (pills or lines, hand-drawn, whatever comes next) prints as it shows.
 */
export function mapCopy(host: HTMLElement): HTMLElement | null {
  const drawn = mapDrawn(host);
  if (!drawn) return null;
  const { world, at } = drawn;
  // Fitted to the sheet; a small map grows a little, never past readable.
  const z = Math.min(1.5, SHEET.w / at.width, SHEET.h / at.height);
  const copy = world.cloneNode(true) as HTMLElement;
  for (const el of copy.querySelectorAll(NOT_THE_MAP.map((c) => `.${c}`).join(", "))) el.remove();
  for (const el of copy.querySelectorAll(".selected, .dragging, .faded, .drop-into, .cut"))
    el.classList.remove("selected", "dragging", "faded", "drop-into", "cut");
  copy.style.transform = `scale(${String(z)}) translate(${String(-at.x)}px, ${String(-at.y)}px)`;
  copy.style.transformOrigin = "0 0";
  copy.style.transition = "none";
  copy.style.visibility = "visible";
  // The map's element without its children: its classes and data-* are what the looks key on.
  const shell = host.cloneNode(false) as HTMLElement;
  shell.removeAttribute("style");
  shell.removeAttribute("tabindex");
  shell.classList.remove("presenting", "space-pan");
  shell.append(copy);
  const frame = document.createElement("div");
  frame.className = "print-map";
  frame.style.width = `${String(Math.ceil(at.width * z))}px`;
  frame.style.height = `${String(Math.ceil(at.height * z))}px`;
  frame.append(shell);
  return frame;
}

/**
 * Print what's in view, the map when the map is shown, else the doc: laid
 * out for print, made a PDF by main and shown in a preview window, whose
 * Print and Save act on exactly what's shown.
 */
export async function printNow(
  what: { kind: "page"; text: string } | { kind: "map" },
  title: string,
): Promise<string | null> {
  const root = document.createElement("div");
  root.className = "print-root";
  const sheet = document.createElement("style");
  sheet.textContent =
    what.kind === "map"
      ? "@page { size: A4 landscape; margin: 12mm; }"
      : "@page { size: A4; margin: 18mm; }";
  let react: ReturnType<typeof createRoot> | null = null;
  if (what.kind === "map") {
    const host = document.querySelector<HTMLElement>(".map-world")?.parentElement ?? null;
    const copy = host ? mapCopy(host) : null;
    if (!copy) return "There's no map to print.";
    root.append(copy);
  } else {
    react = createRoot(root);
    const r = react;
    flushSync(() => {
      r.render(<PrintedPage text={what.text} />);
    });
  }
  document.head.append(sheet);
  document.body.append(root);
  try {
    const r = await anur.call("app:print-preview", { title });
    return r.kind === "failed" ? r.reason : null;
  } finally {
    react?.unmount();
    root.remove();
    sheet.remove();
  }
}
