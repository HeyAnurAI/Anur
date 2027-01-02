/**
 * A command typed in a box's name on the map, `/execute`, `/check` (or `/fact-check`)
 * or `/deeper` (smart map 31.5): it
 * stays in the box's line as typed, tinted, and Enter names the box and runs it.
 * From the slash on, a list under the box offers what it could be. Words before
 * the command are the name; words after it are a note for the run.
 */
export type NameCommand = "build" | "check" | "deeper" | "plan";

const WORDS: readonly { word: string; run: NameCommand }[] = [
  { word: "/execute", run: "build" },
  // `/fact-check` first: it's what a picked Fact-check writes; `/check` still works.
  { word: "/fact-check", run: "check" },
  { word: "/check", run: "check" },
  { word: "/deeper", run: "deeper" },
  { word: "/plan", run: "plan" },
];

/** A command typed in full: the name without it, and what it runs. */
export function takeCommand(typed: string): { name: string; run: NameCommand | null } {
  for (const { word, run } of WORDS) {
    const at = new RegExp(`(^|\\s)${word}(\\s|$)`, "i");
    if (!at.test(typed)) continue;
    return {
      // Between two words it leaves one space; at either end, none.
      name: typed.replace(at, (_all, before: string, after: string) =>
        before && after ? " " : "",
      ),
      run,
    };
  }
  return { name: typed, run: null };
}

/**
 * A box's line with a command typed in full, cut at the command: the words before it
 * are the box's name, the words after it a note for the run (name, action, note). The
 * line stays as typed; `from` and `to` are where the command sits in it. A box with
 * no words before the command has no name yet: MapView gives it the words after.
 */
export function cutCommand(typed: string): {
  before: string;
  after: string;
  run: NameCommand | null;
  from: number;
  to: number;
} {
  for (const { word, run } of WORDS) {
    const at = new RegExp(`(^|\\s)${word}(\\s|$)`, "i").exec(typed);
    if (!at) continue;
    const from = at.index + (at[1]?.length ?? 0);
    const to = from + word.length;
    return { before: typed.slice(0, from).trim(), after: typed.slice(to).trim(), run, from, to };
  }
  return { before: typed.trim(), after: "", run: null, from: -1, to: -1 };
}

/**
 * A line kept with a slash word left unfinished at its end ("Pricing /", "Tiers /pl"):
 * that word was the start of a command, not part of the name, so it goes.
 */
export function dropUnfinished(typed: string): string {
  const at = typingCommand(typed, typed.length);
  return (at ? typed.slice(0, at.from) : typed).trim();
}

/**
 * The start of a command being typed where the caret is ("/", "/ex", "/fact"):
 * its place in the name and the commands it could become, for the list.
 */
export function typingCommand(
  typed: string,
  caret: number,
): { from: number; to: number; offers: NameCommand[] } | null {
  let from = caret;
  while (from > 0 && !/\s/.test(typed[from - 1] ?? "")) from--;
  let to = caret;
  while (to < typed.length && !/\s/.test(typed[to] ?? "")) to++;
  const word = typed.slice(from, to).toLowerCase();
  if (word === "") return null;
  // A command typed in full under either of its words offers nothing more.
  if (WORDS.some((w) => w.word === word)) return null;
  const offers = [...new Set(WORDS.filter((w) => w.word.startsWith(word)).map((w) => w.run))];
  return offers.length > 0 ? { from, to, offers } : null;
}

/**
 * Whether the pill stays after an edit to a name that holds no command now. Once a
 * command is a pill it has left the name, so typing on after `/execute ` keeps it
 * (Harshit, 2026-12-04: `/execute Email the pre-read` lost Execute at its second letter).
 * It goes only when the command was still written in the name before this edit, as on
 * a line just made, and the edit took it out; Backspace at the end or a click takes a pill off.
 */
export function pillStays(before: string): boolean {
  return takeCommand(before).run === null;
}

/** The name once a command is picked in the list: what was typed of it leaves the name. */
export function finishCommand(
  typed: string,
  at: { from: number; to: number },
  run: NameCommand,
): string {
  const word = WORDS.find((w) => w.run === run)?.word ?? "";
  return takeCommand(typed.slice(0, at.from) + word + typed.slice(at.to)).name;
}

/** The word a command is written as when picked: `/fact-check` for Fact-check (31.5). */
export function commandWord(run: NameCommand): string {
  return WORDS.find((w) => w.run === run)?.word ?? "";
}

/** A message sent in the chat that is only a command (`/execute`, `/check`, `/deeper`): what it runs. */
export function sentCommand(message: string): NameCommand | null {
  const word = message.trim().toLowerCase();
  return WORDS.find((w) => w.word === word)?.run ?? null;
}

/** A message that starts with one of Anur's actions, and what was typed after it: a note for the run. */
export function sentAction(message: string): { run: NameCommand; note: string } | null {
  const m = /^(\/[a-z-]+)(?:\s+([\s\S]*))?$/i.exec(message.trim());
  const run = m?.[1] ? sentCommand(m[1]) : null;
  return run ? { run, note: m?.[2]?.trim() ?? "" } : null;
}

/** The order the list on a box offers them: what reads first, what acts outside Anur last. */
export const MENU_ORDER: readonly NameCommand[] = ["deeper", "check", "plan", "build"];

/** What each action is called wherever it shows: its pill, the lists, its chat, the tour (docs/ux.md). */
export const ACTION_NAME: Record<NameCommand, string> = {
  deeper: "Go deeper",
  check: "Fact-check",
  plan: "Plan",
  build: "Execute",
};

/** `/` pressed on a picked box, then what's typed after it: the commands it could be. */
export function commandsFor(typed: string): NameCommand[] {
  const w = `/${typed}`.toLowerCase();
  return MENU_ORDER.filter((run) => WORDS.some((x) => x.run === run && x.word.startsWith(w)));
}
