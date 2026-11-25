/**
 * The web map's recent warnings and errors, for a bug report: the last 400,
 * kept in memory from when the page loaded.
 */
const KEEP = 400;
const lines: string[] = [];

const keep = (level: string, parts: unknown[]) => {
  const text = parts
    .map((p) => (p instanceof Error ? (p.stack ?? p.message) : typeof p === "string" ? p : safe(p)))
    .join(" ");
  lines.push(`${new Date().toISOString()} ${level} ${text}`);
  if (lines.length > KEEP) lines.splice(0, lines.length - KEEP);
};
function safe(p: unknown): string {
  try {
    return JSON.stringify(p);
  } catch {
    return String(p);
  }
}

/** Starts keeping the console's warnings and errors, and errors nothing caught. */
export function keepRecentLog(): void {
  for (const level of ["warn", "error"] as const) {
    const was = console[level].bind(console);
    console[level] = (...parts: unknown[]) => {
      keep(level, parts);
      was(...parts);
    };
  }
  window.addEventListener("error", (e) => {
    keep("error", [e.error ?? e.message]);
  });
  window.addEventListener("unhandledrejection", (e) => {
    keep("error", [e.reason]);
  });
}

export const recentLog = () => lines.join("\n");
