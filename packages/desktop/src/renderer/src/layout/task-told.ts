import { boxSpan, boxesNamed, type Seen } from "./action-match.ts";
import type { IntentReader } from "./intent.ts";

/**
 * "Execute <a task>" always starts a run, decided here and not by an agent
 * (2026-12-09): asked the same thing twice, a chat's agent once started a run
 * and once did the work itself, and a run is what can be told to the person
 * when it ends. A task is a box with a status, or a box with tasks under it.
 * Anything else said with these words is left for the next reader.
 */
const ASKS =
  /^(?:(?:please|ok|okay|now|then|and|so|hey|can you|could you|would you|will you|let's|lets|let us|go ahead and|just)\s+)*(execute|run|carry out|kick off|start|do)\s+(.+?)[.!?]*$/i;
/** After the task's name, the start of what the person adds about how. */
const ADDS = /^(?:,|;|-)?\s*(?:but|and|only|just|with|without|as|in|keep|make|don't|do not|no)\b/i;

/** The only words that may come between the asking and the task's name. */
const LEAD = new Set(["the", "my", "our", "that", "this", "a", "task"]);

const isTask = (id: string, seen: Seen) => seen.boxes.some((b) => b.id === id && !!b.status);
const hasTasks = (id: string, seen: Seen) =>
  seen.boxes.some((b) => b.parent === id && !!b.status && !b.offered);

export const taskReader: IntentReader = {
  name: "task",
  read: (line, seen) => {
    const m = ASKS.exec(line.trim().replace(/[“”"]/g, ""));
    if (!m?.[2]) return "unsure";
    const verb = (m[1] ?? "").toLowerCase();
    // "All the tasks under risks", "every task in risks": as the matcher knows it, "tasks under risks".
    const rest = m[2]
      .trim()
      .replace(
        /^(?:all|each|every|every one)(?: of)?(?: the)? (?:tasks?|items?|steps?|ones?)\b/i,
        "tasks",
      );
    const tasks: Seen = { ...seen, boxes: seen.boxes.filter((b) => !b.offered) };
    const runs = (ids: readonly string[]) =>
      ids.length > 0 && ids.every((id) => isTask(id, tasks) || hasTasks(id, tasks));
    // All of it names boxes: "the run sheet", "all the tasks under risks", "it".
    const whole = boxesNamed(rest, tasks);
    // Only a whole name, or what is plainly several ("the tasks under risks"): a loose fit of
    // some words is how "run me through launch day" would become a run.
    if (whole && "ids" in whole && (whole.sure === 3 || whole.ids.length > 1) && runs(whole.ids))
      return { kind: "run", calls: [{ id: "box.execute", targets: whole.ids }] };
    // "Do" and "start" begin too many other sentences to be read any looser than that.
    if (verb === "do" || verb === "start") return "unsure";
    // A task named first, then how: "the launch email, but only as a draft".
    // A task itself before a box that only holds tasks: "the launch email" is the task, not "Launch" above it.
    const among = (fits: (id: string) => boolean) =>
      boxSpan(rest, { ...tasks, boxes: tasks.boxes.filter((b) => fits(b.id)) });
    const named = among((id) => isTask(id, tasks)) ?? among((id) => hasTasks(id, tasks));
    if (!named) return "unsure";
    const [before = "", after = ""] = named.masked.split("{box}");
    const count = (t: string) =>
      t
        .replace(/[^\p{L}\p{N}#/ -]+/gu, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;
    // Named at the start, after "the" at most: "run me through the launch email" is not this.
    // A word of the name misheard ("right the run sheet" for "Write the run sheet") stands
    // where the name's own word would be: one such word, and only when a word of the name wasn't heard.
    const extra = before.split(" ").filter((w) => w && !LEAD.has(w)).length;
    const heard = count(rest) - count(before) - count(after);
    const name = tasks.boxes.find((b) => b.id === named.id)?.name ?? "";
    if (extra > Math.min(1, Math.max(0, count(name) - heard))) return "unsure";
    const words = rest.split(/\s+/);
    const tail = words.slice(words.length - after.trim().split(" ").filter(Boolean).length);
    const adds = after.trim() ? tail.join(" ").trim() : "";
    if (adds && !ADDS.test(adds)) return "unsure";
    return {
      kind: "run",
      calls: [
        {
          id: "box.execute",
          targets: [named.id],
          ...(adds ? { text: adds.replace(/^[,;-]\s*/, "") } : {}),
        },
      ],
    };
  },
};

/** An Execute whose boxes are all tasks, or have tasks under them: the kind that is always a run. */
export const runsAsTask = (targets: readonly string[] | undefined, seen: Seen) =>
  !!targets?.length && targets.every((id) => isTask(id, seen) || hasTasks(id, seen));
