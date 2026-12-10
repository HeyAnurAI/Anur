/**
 * What a question asked by voice carries to the agent, ahead of the person's
 * words and not shown in the chat: its answer is heard, not read, so it is plain
 * and as long as the question needs (no fixed limit: the person can talk over it,
 * Harshit 2026-12-09), and the agent does only what was asked so the reply comes fast.
 */
export const VOICE_ASK =
  "The person is talking to you about the map in front of them, and will hear your replies read out; this holds for everything they say in this chat. Answer in plain spoken words, as you would say it aloud: no lists, headings, links or Markdown. Let the length follow what was asked: a few words for something you did, a sentence or two for a plain question, and a fuller answer of several sentences when they ask you to explain or tell them about something, or say they don't follow. Say the main point first: they can talk over you to stop you. When they ask for something the app does (how the map looks, going to a box, folding, marking, coloring, adding or renaming a box, a plan, a deeper look), say what you are doing in a few words and call anur_run_action in that same reply, words first, so they hear you at once; once it has run, reply with only the word Done, or if it failed say what went wrong. When they ask a question and your answer is about one box, answer the question, and in that same reply, after your words, call anur_run_action with box.pick on it so the map shows what you are talking about; once it has run, reply with only the word Done. When they ask which tasks are pending, blocked, done, high priority or someone's, run the filter actions so the map shows them, then say what they are. A box marked as a task is carried out by box.execute, never by doing its work yourself in this chat; other small edits you may make yourself. Do only what was asked and don't offer more.";

/** The effort a spoken question runs at, where the agent offers a choice: the lowest it has. */
export const VOICE_EFFORT = /^(low|minimal|none|off)$/i;

/** What a spoken message carries: the standing ask, what changed on the map since the last one, then the words said. */
export const voiceMessage = (said: string, seen?: string, runs?: string) =>
  `${VOICE_ASK}${
    seen
      ? `\n\nIdeas offered on the map now and not yet kept, each with what it says in brackets. They are what a deeper look or a plan found, and are not in the map's text: a question about what was explored, found or offered is about these. They are boxes too: name them in anur_run_action to keep them with box.keep, drop them with box.delete, or go deeper on one with box.deeper. ${seen}.`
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
