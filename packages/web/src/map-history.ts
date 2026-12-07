/**
 * Earlier maps on the web map (decided 2026-12-06): New map keeps the map it
 * replaces, and ⋯ → Map history opens one again or deletes one. Kept in this
 * browser beside the one map (saved.ts), newest first, at most HISTORY_MAX.
 */
import type { Saved } from "./saved.ts";

/** A map kept in this browser: its title and when it was last changed, as the list shows them. */
export type MapEntry = { id: string; title: string; at: string; map: Saved };

/** How many earlier maps a browser keeps: past that the oldest go, so pictures don't fill it. */
export const HISTORY_MAX = 20;

/** A map's title: its first top heading, else "Untitled map". */
export function titleOf(text: string): string {
  return /^#\s+(.+?)\s*#*\s*$/m.exec(text)?.[1]?.trim() || "Untitled map";
}

/** A map as the list keeps it. */
export function entryOf(map: Saved, at: string, id: string = crypto.randomUUID()): MapEntry {
  return { id, title: titleOf(map.text), at, map };
}

/** The list with `add` first, newest first, at most HISTORY_MAX; a map with no text isn't kept. */
export function keep(list: readonly MapEntry[], add: MapEntry | null): MapEntry[] {
  const all =
    add && add.map.text.trim() ? [add, ...list.filter((e) => e.id !== add.id)] : [...list];
  return all.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, HISTORY_MAX);
}

/** The list as a browser kept it, any entry it can't read left out. */
export function readHistory(raw: unknown): MapEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is MapEntry =>
      !!e &&
      typeof e === "object" &&
      typeof (e as MapEntry).id === "string" &&
      typeof (e as MapEntry).at === "string" &&
      typeof (e as { map?: { text?: unknown } }).map?.text === "string",
  );
}

/** "2 min ago", "Yesterday, 4:12 pm", "Dec 3": when a map was last changed, as the list says it. */
export function whenLabel(at: string, now: Date = new Date()): string {
  const d = new Date(at);
  const mins = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${String(mins)} min ago`;
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
