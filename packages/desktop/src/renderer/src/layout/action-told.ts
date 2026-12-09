/**
 * A line the person typed where a chat would start: when it is plainly an
 * action it runs here and now; if it couldn't, the map's note says why.
 * True when the line was taken; false leaves it for the chat.
 */
import { boxSpan, seenNow, type Read } from "./action-match.ts";
import { readIntent, type IntentReader } from "./intent.ts";
import { runActions, type ActionCall } from "./actions.ts";

/** `ok` false is something that didn't happen: only that is put in the map's note. */
const say = (says: string, ok: boolean, ask?: readonly string[]) => {
  window.dispatchEvent(
    new CustomEvent("anur:action-said", {
      detail: { says, ok, ...(ask ? { ask: [...ask] } : {}) },
    }),
  );
};

/** What a told line came to: taken as an action or not, what to say of it, and the boxes it acted on. */
export type Told = { taken: boolean; says: string; boxes: readonly string[] };

const act = (read: NonNullable<Read>): Told => {
  if (read.kind === "ask") {
    const says = `${String(read.candidates.length)} boxes fit “${read.phrase}”: pick one and say it again.`;
    say(says, false, read.candidates);
    return { taken: true, says, boxes: read.candidates };
  }
  const done = runActions(read.calls);
  const says = done.ok ? done.says : done.why;
  say(says, done.ok);
  return { taken: true, says, boxes: read.calls.flatMap((c) => c.targets ?? []) };
};

/**
 * A line told to the map, and what it came to. Nothing shows while it is worked out: to
 * the person it is the agent they are talking to, as ever, and only what was done is said.
 */
export async function toldWhat(
  line: string,
  readers?: readonly IntentReader[],
  /** Which actions may run here; a line with any other is left untaken, for whoever is next. */
  allowed?: (call: ActionCall) => boolean,
): Promise<Told> {
  const { read } = await readIntent(line, seenNow(), readers);
  const no: Told = { taken: false, says: "", boxes: [] };
  if (!read) return no;
  if (allowed && (read.kind !== "run" || !read.calls.every(allowed))) return no;
  return act(read);
}

/** True when the line was taken as an action. */
export const told = async (line: string): Promise<boolean> => (await toldWhat(line)).taken;

/**
 * A reply in a chat that names a box other than the chat's own: told as a line of
 * its own, so "plan the waitlist email" said in a chat on the title plans that box.
 * A reply that names no other box is the chat's, and isn't read here.
 */
export async function toldElsewhere(line: string, ownBox: string): Promise<boolean> {
  const seen = seenNow();
  const named = boxSpan(line, seen);
  if (!named) return false;
  const name = seen.boxes.find((b) => b.id === named.id)?.name ?? "";
  if (name.trim().toLowerCase() === ownBox.trim().toLowerCase()) return false;
  return told(line);
}

/**
 * The same door for a line that doesn't come from the chat's box: a voice
 * transcript later, a check now. `anur:tell` with the line; `anur:told` answers with `taken` set.
 */
export function hearTold(): () => void {
  const heard = (e: Event) => {
    const d = (e as CustomEvent<{ line: string; taken?: boolean }>).detail;
    void told(d.line).then((taken) => {
      d.taken = taken;
      window.dispatchEvent(new CustomEvent("anur:told", { detail: d }));
    });
  };
  window.addEventListener("anur:tell", heard);
  return () => {
    window.removeEventListener("anur:tell", heard);
  };
}
