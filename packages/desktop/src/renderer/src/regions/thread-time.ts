/**
 * When something in a thread happened, in a few words.
 */

/**
 * How long ago a message was sent, in whole units, as Claude's apps say it on hover:
 * "Just now", "1 minute ago", "3 hours ago", "2 weeks ago". The exact time is its tooltip.
 */
export function sentWhen(at: string, now = Date.now()): string {
  const mins = Math.floor((now - new Date(at).getTime()) / 60_000);
  if (mins < 1) return "Just now";
  const ago = (n: number, unit: string) => `${String(n)} ${unit}${n === 1 ? "" : "s"} ago`;
  if (mins < 60) return ago(mins, "minute");
  const hours = Math.floor(mins / 60);
  if (hours < 24) return ago(hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 7) return ago(days, "day");
  if (days < 30) return ago(Math.floor(days / 7), "week");
  if (days < 365) return ago(Math.floor(days / 30), "month");
  return ago(Math.floor(days / 365), "year");
}

/** "4m", "2h", "Yesterday", "14 Nov": short, for a thread card. */
export function ago(at: string): string {
  const ms = Date.now() - new Date(at).getTime();
  if (ms < 60_000) return "now";
  if (ms < 3_600_000) return `${String(Math.round(ms / 60_000))}m`;
  if (ms < 86_400_000) return `${String(Math.round(ms / 3_600_000))}h`;
  if (ms < 2 * 86_400_000) return "Yesterday";
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** "3 min ago", "2 h ago", "14 Nov". */
export function when(at: string): string {
  const ms = Date.now() - new Date(at).getTime();
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${String(Math.round(ms / 60_000))} min ago`;
  if (ms < 86_400_000) return `${String(Math.round(ms / 3_600_000))} h ago`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
