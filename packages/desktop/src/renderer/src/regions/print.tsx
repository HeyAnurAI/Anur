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

/** The whole map, fitted to the sheet: a copy of its boxes and lines, without the parts for editing. */
function mapCopy(world: HTMLElement): HTMLElement | null {
  const boxes = [...world.querySelectorAll<HTMLElement>(".map-box")];
  if (boxes.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of boxes) {
    const x = b.offsetLeft;
    const y = b.offsetTop;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + b.offsetWidth);
    y1 = Math.max(y1, y + b.offsetHeight);
  }
  const pad = 16;
  const w = x1 - x0 + 2 * pad;
  const h = y1 - y0 + 2 * pad;
  // Fitted to the sheet; a small map grows a little, never past readable.
  const z = Math.min(1.5, SHEET.w / w, SHEET.h / h);
  const copy = world.cloneNode(true) as HTMLElement;
  for (const el of copy.querySelectorAll(
    ".map-peek, .map-acts, .map-handle, .map-box.ghost, .map-note",
  ))
    el.remove();
  for (const el of copy.querySelectorAll(".selected, .dragging, .faded, .drop-into, .cut"))
    el.classList.remove("selected", "dragging", "faded", "drop-into", "cut");
  copy.style.transform = `scale(${String(z)}) translate(${String(pad - x0)}px, ${String(pad - y0)}px)`;
  copy.style.transformOrigin = "0 0";
  copy.style.visibility = "visible";
  const frame = document.createElement("div");
  frame.className = "print-map";
  frame.style.width = `${String(Math.ceil(w * z))}px`;
  frame.style.height = `${String(Math.ceil(h * z))}px`;
  frame.append(copy);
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
    const world = document.querySelector<HTMLElement>(".map-world");
    const copy = world ? mapCopy(world) : null;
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
