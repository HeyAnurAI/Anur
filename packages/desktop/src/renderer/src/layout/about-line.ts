/**
 * The grey line under a box's name in the right panel: what the box has besides
 * its chats, each a word that opens its list in place. Only the parts the box
 * has are named, so a box with none shows no line.
 */
export type AboutKey = "decisions" | "sources" | "history" | "links";

export type AboutPart = { key: AboutKey; label: string };

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export function aboutParts(o: {
  /** What agents follow here: decisions and kept findings. */
  decisions: number;
  /** What chats here read. */
  sources: number;
  /** Its earlier versions, and the commits that changed it; 0 until they're read. */
  history: number;
  /** Sections that link here. */
  links: number;
}): AboutPart[] {
  const parts: AboutPart[] = [];
  if (o.decisions > 0)
    parts.push({ key: "decisions", label: count(o.decisions, "decision", "decisions") });
  if (o.sources > 0) parts.push({ key: "sources", label: count(o.sources, "source", "sources") });
  // One word, with no count: people call it history, and its list says how much there is.
  if (o.history > 0) parts.push({ key: "history", label: "History" });
  if (o.links > 0) parts.push({ key: "links", label: count(o.links, "link here", "links here") });
  return parts;
}

/** The part to show open: the one kept open, if this box has it. */
export function openPart(parts: readonly AboutPart[], kept: string): AboutKey | null {
  return parts.find((p) => p.key === kept)?.key ?? null;
}
