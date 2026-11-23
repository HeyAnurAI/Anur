import type { Response } from "../../../shared/ipc-contract.ts";
import { layoutOf, stepsOf } from "./map-steps.ts";

/** One row in the report dialog: what it is, its size, and the files it puts in the bundle. */
export type ReportRow = {
  key: string;
  /** "shot" draws the screenshot's thumbnail; anything else is a one-character mark. */
  mark: string;
  label: string;
  detail: string;
  /** Shown on Look: the screenshot as an image, else the start of the text as sent. */
  look: { image: string } | { text: string };
  files: { name: string; text?: string; base64?: string }[];
};

const LOOK_LINES = 80;
const head = (text: string) => text.split("\n").slice(0, LOOK_LINES).join("\n");
const bytes = (f: { text?: string; base64?: string }) =>
  f.base64 !== undefined
    ? Math.floor((f.base64.length * 3) / 4)
    : new TextEncoder().encode(f.text ?? "").length;
export const rowBytes = (r: ReportRow) => r.files.reduce((n, f) => n + bytes(f), 0);
export const sizeLabel = (n: number) =>
  n >= 1024 * 1024
    ? `${(n / 1024 / 1024).toFixed(1)} MB`
    : `${String(Math.max(1, Math.round(n / 1024)))} KB`;

/**
 * Everything a bug report sends, as the dialog lists it (the mock): the
 * screenshot, the doc and its map, the map's last steps, the doc's threads,
 * the app and machine, and the recent log. Nothing outside these rows goes.
 */
export function reportRows(
  doc: { path: string | null; text: string },
  prepared: Response<"report:prepare">,
  extra: Record<string, string> = {},
): ReportRow[] {
  const rows: ReportRow[] = [];
  const shot = prepared.screenshot?.replace(/^data:image\/png;base64,/, "") ?? null;
  if (prepared.screenshot && shot)
    rows.push({
      key: "screenshot",
      mark: "shot",
      label: "A screenshot of the window",
      detail: "As it was when you asked to report",
      look: { image: prepared.screenshot },
      files: [{ name: "screenshot.png", base64: shot }],
    });
  const name = doc.path?.split("/").pop() ?? null;
  if (doc.path && name) {
    const map = JSON.stringify({ doc: doc.path, boxes: layoutOf(doc.path) }, null, 1);
    rows.push({
      key: "doc",
      mark: "📄",
      label: `${name} and its map`,
      detail: "The doc's text, and its boxes and lines as drawn",
      look: { text: head(doc.text) },
      files: [
        { name: "doc.md", text: doc.text },
        { name: "map.json", text: map },
      ],
    });
    const steps = stepsOf(doc.path);
    const stepsText = JSON.stringify(steps, null, 1);
    rows.push({
      key: "steps",
      mark: "↺",
      label: `The map's last ${String(steps.length)} step${steps.length === 1 ? "" : "s"}`,
      detail: "Each with the boxes and lines before and after",
      look: {
        text:
          steps
            .slice(-12)
            .map(
              (s) =>
                `${s.at.slice(11, 19)}  ${s.action}\n    before ${s.before.map((b) => `${b.name}@${String(b.x)},${String(b.y)}`).join(", ") || "—"}\n    after  ${s.after.map((b) => `${b.name}@${String(b.x)},${String(b.y)}`).join(", ") || "—"}`,
            )
            .join("\n") || "No steps yet.",
      },
      files: [{ name: "steps.json", text: stepsText }],
    });
  }
  if (prepared.threads) {
    const count = (JSON.parse(prepared.threads) as { threads?: unknown[] }).threads?.length ?? 0;
    rows.push({
      key: "threads",
      mark: "💬",
      label: `This doc's ${String(count)} thread${count === 1 ? "" : "s"}`,
      detail: "Their chats, options and proposals",
      look: { text: head(prepared.threads) },
      files: [{ name: "threads.json", text: prepared.threads }],
    });
  }
  const about = { ...prepared.about, ...extra };
  const aboutText = JSON.stringify(about, null, 1);
  rows.push({
    key: "about",
    mark: "⚙︎",
    label: "Anur and this machine",
    detail: [about.app, about.macOS ? `macOS ${about.macOS}` : about.browser, about.window]
      .filter(Boolean)
      .join(", "),
    look: { text: aboutText },
    files: [{ name: "about.json", text: aboutText }],
  });
  if (prepared.log)
    rows.push({
      key: "log",
      mark: "≡",
      label: "Anur's recent log",
      detail: `The last ${String(prepared.log.split("\n").length)} lines`,
      look: { text: prepared.log.split("\n").slice(-LOOK_LINES).join("\n") },
      files: [{ name: "log.txt", text: prepared.log }],
    });
  return rows;
}
