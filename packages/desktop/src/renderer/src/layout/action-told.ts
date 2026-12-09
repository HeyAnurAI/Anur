/**
 * A line the person typed where a chat would start: when it is plainly an
 * action it runs here and now, and what it came to is said in the map's note.
 * True when the line was taken; false leaves it for the chat.
 */
import { boxSpan, seenNow, type Read } from "./action-match.ts";
import { readIntent } from "./intent.ts";
import { runActions } from "./actions.ts";

const say = (says: string, ask?: readonly string[]) => {
  window.dispatchEvent(
    new CustomEvent("anur:action-said", { detail: { says, ...(ask ? { ask: [...ask] } : {}) } }),
  );
};

const act = (read: NonNullable<Read>) => {
  if (read.kind === "ask") {
    say(
      `${String(read.candidates.length)} boxes fit “${read.phrase}”: pick one and say it again.`,
      read.candidates,
    );
    return;
  }
  const done = runActions(read.calls);
  say(done.ok ? done.says : done.why);
};

/**
 * True when the line was taken as an action. Nothing shows while it is worked out: to the
 * person it is the agent they are talking to, as ever, and only what was done is said.
 */
export async function told(line: string): Promise<boolean> {
  const { read } = await readIntent(line, seenNow());
  if (!read) return false;
  act(read);
  return true;
}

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
