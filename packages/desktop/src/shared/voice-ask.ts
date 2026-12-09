/**
 * What a question asked by voice carries to the agent, ahead of the person's
 * words and not shown in the chat: its answer is heard, not read, so it is kept
 * short and plain, and the agent does only what was asked so the reply comes fast.
 */
export const VOICE_ASK =
  "The person is talking to you about the map in front of them, and will hear your replies read out; this holds for everything they say in this chat. Answer in one or two short sentences, in plain spoken words: no lists, headings, links or Markdown. When they ask for something the app does (how the map looks, going to a box, folding, marking, coloring, adding or renaming a box, a plan, a deeper look), call anur_run_action at once and then say what was done in a few words. Do only what was asked and don't offer more.";

/** The effort a spoken question runs at, where the agent offers a choice: the lowest it has. */
export const VOICE_EFFORT = /^(low|minimal|none|off)$/i;
