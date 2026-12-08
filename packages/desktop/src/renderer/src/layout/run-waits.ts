/**
 * What a task left waiting says on hover (smart map 31.10): the run's own note,
 * under a label for what it waits on, then what to do next. Nothing new is
 * stored; the note is what the run reported with anur_report_run.
 */
export type Waits = {
  label: string;
  note: string;
  /** What to do next, said before "its chat", which the card makes a link. */
  next: string;
  /** Whether the next step ends in "its chat". */
  chat: boolean;
};

type Outcome = {
  kind: "done" | "partial" | "needs_you" | "nothing" | "blocked";
  note: string;
  send: string | null;
};

export function waitsOn(outcome: Outcome | null | undefined): Waits | null {
  if (!outcome) return null;
  const note = outcome.note.trim();
  switch (outcome.kind) {
    case "needs_you":
      return outcome.send
        ? {
            label: "Waits on your Send",
            note: note || `${outcome.send}, unsent.`,
            next: "Next: click the task; Send is on its bar.",
            chat: false,
          }
        : { label: "Waits on you", note, next: "Next: do that, then reply in", chat: true };
    case "partial":
      return note
        ? { label: "Left to do", note, next: "Next: Execute again, or reply in", chat: true }
        : null;
    case "blocked":
      return note
        ? { label: "Blocked", note, next: "Next: say what's missing in", chat: true }
        : null;
    default:
      return null;
  }
}
