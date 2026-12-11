/**
 * What a question asked by voice carries to the agent, ahead of the person's
 * words and not shown in the chat: its answer is heard, not read, so it is plain
 * and as long as the question needs (no fixed limit: the person can talk over it,
 * Harshit 2026-12-09), and the agent does only what was asked so the reply comes fast.
 * This part is the default of Settings → Voice → How it answers, which a person may rewrite.
 */
export const VOICE_STYLE =
  "Answer in plain spoken words: no lists, headings, links or Markdown. A few words for something you did, a sentence or two for a plain question, more when asked to explain. Do only what was asked and don't offer more.";

/** What voice mode relies on (words before the action, the closing Done): never the person's to edit. */
const VOICE_RULES =
  "When they ask for something the app does (how the map looks, going to a box, folding, marking, coloring, adding or renaming a box, a plan, a deeper look), say what you are doing in a few words and call anur_run_action in that same reply, words first, so they hear you at once; once it has run, reply with only the word Done, or if it failed say what went wrong. When they ask a question and your answer is about one box, answer the question, and in that same reply, after your words, call anur_run_action with box.pick on it so the map shows what you are talking about; once it has run, reply with only the word Done. When they ask which tasks are pending, blocked, done, high priority or someone's, run the filter actions so the map shows them, then say what they are. A box marked as a task is carried out by box.execute, never by doing its work yourself in this chat; other small edits you may make yourself.";

/**
 * The same on the page, where no map is in view: said in place of the map's rules, so the
 * agent isn't told to show boxes nobody can see. Only what is about the whole app runs there.
 */
const PAGE_RULES =
  "They are on the doc's page with this chat beside it, not on its map, so nothing here goes to, folds, marks or filters a box: answer in words, and change the doc as you would in any chat. When they ask for something about the whole app (light or dark mode, showing the map), say what you are doing in a few words and call anur_run_action in that same reply, words first, so they hear you at once; once it has run, reply with only the word Done, or if it failed say what went wrong.";

/** The most a person's own How it answers may hold. */
export const VOICE_STYLE_MAX = 2000;

/** The standing ask, with the person's own style in place of the default when they wrote one. */
export const voiceAsk = (style?: string, onPage = false) =>
  `Your replies are read out to the person. ${style?.trim().slice(0, VOICE_STYLE_MAX) || VOICE_STYLE} ${onPage ? PAGE_RULES : VOICE_RULES}`;

/** The effort a spoken question runs at, where the agent offers a choice: the lowest it has. */
export const VOICE_EFFORT = /^(low|minimal|none|off)$/i;

/** What a spoken message carries: the standing ask, what changed on the map since the last one, then the words said. */
export const voiceMessage = (
  said: string,
  seen?: string,
  runs?: string,
  style?: string,
  /** Said on the page, with no map in view. */
  onPage = false,
) =>
  `${voiceAsk(style, onPage)}${
    seen
      ? `\n\nIdeas offered on the map and not yet kept, each with what it says: what a deeper look or plan found. They are boxes too: name them in anur_run_action to keep them with box.keep, drop them with box.delete, or go deeper on one with box.deeper. ${seen}.`
      : ""
  }${
    runs
      ? `\n\nThe runs you started for them, each in a chat of its own, as they stand now: ${runs}. Say how one is going only when asked.`
      : ""
  }\n\n${said}`;

/**
 * What each voice chat was last told of the map (offered ideas, runs), so it is told again
 * only when that changes and its chat isn't filled with it. One per app: the Mac's main
 * process and the web map each keep theirs.
 */
export function voiceTold() {
  const told = new Map<string, string>();
  return {
    /** The thread's first turn told it this much: the next says only what changed. */
    started: (thread: string, seen = "") => {
      told.set(thread, seen);
    },
    /** `now`, if it differs from what was told last; "none now" for ideas that all went. */
    newly: (thread: string, what: "seen" | "runs", now = ""): string | undefined => {
      const key = what === "seen" ? thread : `${thread}:runs`;
      if ((told.get(key) ?? "") === now) return undefined;
      told.set(key, now);
      return now || (what === "seen" ? "none now" : undefined);
    },
  };
}
