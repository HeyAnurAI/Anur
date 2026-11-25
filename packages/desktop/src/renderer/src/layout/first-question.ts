/**
 * The welcome's question (30.51): what's typed becomes a map, named by the
 * agent, as a prompt can be a whole brief and so is no name itself.
 */

/** Any exercise: a click begins the sentence, and the person ends it. */
export const STARTERS = [
  { label: "Brainstorm ideas", begins: "Help me brainstorm ideas for " },
  { label: "Plan something", begins: "Help me plan " },
  { label: "Make a decision", begins: "Help me decide " },
  { label: "Break down a problem", begins: "Help me break down " },
] as const;

/** Something to send: not nothing, and not a starter with nothing after it. */
export function sendable(text: string): boolean {
  const said = text.trim();
  return said !== "" && STARTERS.every((s) => s.begins.trim() !== said);
}

/** The map's name until the agent has named it. */
export const UNNAMED = "New map";

const NAME_MAX = 60;

/** A map's name from a line of text, as a file can hold it, cut at a word. */
export function questionName(question: string): string {
  const line = (question.trim().split("\n")[0] ?? "")
    // What a file's name can't hold, or a link reads as its own.
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const short = line.length > NAME_MAX ? line.slice(0, NAME_MAX + 1).replace(/\s+\S*$/, "") : line;
  return short.slice(0, NAME_MAX).replace(/[\s.,;!]+$/, "") || UNNAMED;
}

/**
 * What the new map is called once its answer is in: the agent's name for the
 * thread, or the prompt's first line when it gave none.
 */
export function mapName(
  prompt: string,
  thread: { title: string },
  /** The thread's title as it started, which is only the prompt again. */
  startedAs: string,
): string {
  const named = thread.title.trim();
  return questionName(named && named !== startedAs.trim() ? named : prompt);
}
