/**
 * What a thread's agent used, as a short list for a session rebuilt from the
 * thread's lines (a teammate's Mac, or a transcript Claude Code removed):
 * what it read, searched, ran and fetched, never the results, which may be
 * stale and are the agent's to read again.
 */
type ToolLine = { kind: "tool"; name: string; input: unknown; status: string };

/** Plumbing the thread already shows in its own words: naming it, its options, findings and decisions. */
const SKIP = new Set([
  "ToolSearch",
  "TodoWrite",
  "mcp__anur__anur_name_thread",
  "mcp__anur__anur_offer_options",
  "mcp__anur__anur_propose_finding",
  "mcp__anur__anur_propose_action",
  "mcp__anur__anur_propose_preview",
  "mcp__anur__anur_note_decision",
  "mcp__anur__anur_list_inputs",
]);

export const USED_MAX = 30;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** An MCP tool's call as "Linear save_issue: Build pilot user list", from its first words of input. */
function mcpLabel(name: string, input: unknown): string {
  // "mcp__server__tool"
  const full = name.slice("mcp__".length);
  const cut = full.indexOf("__", 1);
  const named = cut > 0 && cut + 2 < full.length;
  const server = named ? full.slice(0, cut) : "";
  const tool = named ? full.slice(cut + 2) : "";
  const who = server.replace(/^claude_ai_/, "").replace(/^anur$/, "Anur");
  const first =
    input && typeof input === "object"
      ? Object.values(input as Record<string, unknown>).find(
          (v): v is string => typeof v === "string" && v.trim() !== "",
        )
      : undefined;
  return `${who} ${tool.replace(/^anur_/, "")}${first ? `: ${clip(first.replace(/\s+/g, " "), 70)}` : ""}`;
}

/** The list's lines, oldest first, each once; null when nothing worth naming was used. */
export function usedList(lines: readonly { kind: string }[]): string[] | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of lines) {
    if (l.kind !== "tool") continue;
    const t = l as ToolLine;
    if (SKIP.has(t.name)) continue;
    const label = clip(
      t.name.startsWith("mcp__") ? mcpLabel(t.name, t.input) : t.name.replace(/\s+/g, " ").trim(),
      140,
    );
    const line = t.status === "completed" ? label : `${label} (${t.status})`;
    if (!label || seen.has(line)) continue;
    seen.add(line);
    out.push(line);
  }
  if (!out.length) return null;
  const more = out.length - USED_MAX;
  // The latest matter most: the oldest give way.
  return more > 0 ? [`(${String(more)} earlier ones left out)`, ...out.slice(-USED_MAX)] : out;
}

/** The part of a rebuilt prompt that says what was used. */
export function usedText(lines: readonly { kind: string }[]): string | null {
  const used = usedList(lines);
  return used
    ? [
        "What you used in this thread then (results not kept; read again what you need, it may have changed):",
        used.map((u) => `- ${u}`).join("\n"),
      ].join("\n")
    : null;
}
