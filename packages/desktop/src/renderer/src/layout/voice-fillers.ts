/**
 * What Anur says when an answer is taking a moment, so the wait isn't silence
 * (docs/patterns.md, Voice). Several, said in turn: one word after every
 * question wears. Each is neutral: it promises an answer and is not one, which
 * rules out "uh-huh" and "mm-hm", heard as yes (Harshit, 2026-12-10).
 */
export const FILLERS = ["Hmm.", "One sec.", "Let me look.", "Checking.", "Let me check."] as const;

/** A filler as the bar shows it: its words, without the full stop. */
export const fillerShown = (i: number): string => (FILLERS[i] ?? "Checking.").replace(/\.$/, "");

/**
 * Which to say next: any but the one said last, so the same words never come twice running.
 * `pick` is a number from 0 up to, not including, 1.
 */
export function nextFiller(
  last: number | null,
  count: number = FILLERS.length,
  pick = Math.random,
) {
  if (count <= 1) return 0;
  const others = Array.from({ length: count }, (_, i) => i).filter((i) => i !== last);
  return others[Math.min(others.length - 1, Math.floor(pick() * others.length))] ?? 0;
}
