/**
 * What a told line means, worked out by readers tried in turn: the first that
 * can tell, tells. Each reader is one way of knowing (the exact ways of asking,
 * what was learned before, the person's agent), behind one shape, so a reader
 * can be changed, added or taken out without the rest knowing (Harshit,
 * 2026-12-08). Which readers, and in what order, is `READERS`, here only.
 */
import { taskReader } from "./task-told.ts";
import { boxSpan, readLine, type Read, type Seen } from "./action-match.ts";
import { ACTIONS, actionById, type ActionCall } from "./actions.ts";
import { anur } from "../bridge.ts";

/** A line read: actions to run, a question about which box, a chat (null); or "unsure", for the next reader. */
export type Reading = Read | "unsure";

export type IntentReader = {
  name: string;
  read: (line: string, seen: Seen) => Reading | Promise<Reading>;
  /** Told what a later reader made of a line this one couldn't read. */
  learn?: (line: string, seen: Seen, read: Read) => void;
};

/** The exact ways of asking: on this computer, at once, never a guess. */
export const exactReader: IntentReader = {
  name: "exact",
  read: (line, seen) => readLine(line, seen) ?? "unsure",
};

const KEY = "anur.intent.learned";
const MOST = 400;
type Learned = { action: string | null; value?: string; box: "named" | "picked" | "none" };

/** A line as it is remembered: its words with the box it names taken out, and whether a box was picked. */
const remembered = (line: string, seen: Seen) => {
  const span = boxSpan(line, seen);
  return {
    key: `${
      span?.masked ??
      line
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
    }|${seen.picked.length ? "picked" : "-"}`,
    named: span?.id ?? null,
  };
};
const book = (): Record<string, Learned> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Learned>;
  } catch {
    return {};
  }
};

/**
 * What the agent made of a wording before, kept on this computer: the second
 * time the same words are said, of any box, they are read at once.
 */
export const learnedReader: IntentReader = {
  name: "learned",
  read: (line, seen) => {
    const { key, named } = remembered(line, seen);
    const was = book()[key];
    if (!was) return "unsure";
    if (was.action === null) return null;
    const spec = actionById(was.action);
    if (!spec) return "unsure";
    const targets =
      was.box === "named" ? (named ? [named] : null) : was.box === "picked" ? [...seen.picked] : [];
    if (!targets || (was.box !== "none" && !targets.length)) return "unsure";
    return {
      kind: "run",
      calls: [
        {
          id: was.action,
          ...(was.value === undefined ? {} : { value: was.value }),
          ...(was.box === "none" ? {} : { targets }),
        },
      ],
    };
  },
  learn: (line, seen, read) => {
    const { key, named } = remembered(line, seen);
    let keep: Learned | null = null;
    if (read === null) keep = { action: null, box: "none" };
    else if (read.kind === "run" && read.calls.length === 1) {
      const c = read.calls[0];
      const t = c?.targets ?? [];
      // A name the person gave isn't a wording: said again, it would be another name.
      if (!c || c.text !== undefined) return;
      const box =
        t.length === 0
          ? "none"
          : named && t.length === 1 && t[0] === named
            ? "named"
            : t.length === seen.picked.length && t.every((id) => seen.picked.includes(id))
              ? "picked"
              : null;
      if (!box) return;
      keep = { action: c.id, ...(c.value === undefined ? {} : { value: c.value }), box };
    }
    if (!keep) return;
    try {
      const all = Object.entries({ ...book(), [key]: keep }).slice(-MOST);
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(all)));
    } catch {
      // A full or closed store: it is asked again next time.
    }
  },
};

/** What the agent is told: the actions, and how to answer. The same for every line, so it is read once. */
export const AGENT_SYSTEM = `You turn one line a person said to a mind-map app into the app action it asks for.
Answer with one JSON object and nothing else: {"action": id or null, "value": string or null, "boxes": [box ids], "text": string or null}.
- Pick the action the line asks for, however it is worded. A statement about a task ("the run sheet is stuck") sets what it states. A question that an action answers by showing something ("what's blocked?", "where is pricing?") is that action.
- action is null when the line asks to write, rewrite, explain, compare, research, advise or think, asks how the app works, asks about a thing rather than for it, or is a bare word with nothing picked. When unsure, null.
- value is one of the action's listed values, exactly.
- boxes are ids from the map. "this", "it", "here" mean the picked boxes. An action on boxes with no box named uses the picked boxes; if none are picked, action is null.
- text is the name the person gives, for an action that takes one.
Actions:
${ACTIONS.map(
  (a) =>
    `${a.id}${a.target === "boxes" ? " (on boxes)" : ""}${a.values ? ` [${a.values.map((v) => v.value).join(", ")}]` : ""}${a.text ? " (takes text)" : a.adds ? " (text: what the person adds about how, if anything)" : ""}: ${a.does}`,
).join("\n")}`;

/** A line worth asking the agent about: short. A long one is a chat, and starts at once. */
const SHORT = (line: string) => line.length <= 140 && line.trim().split(/\s+/).length <= 16;

type Answer = { action?: unknown; value?: unknown; boxes?: unknown; text?: unknown };

/** The agent's answer as a reading: only an action that exists, with a value it takes, on boxes on the map. */
export function readAnswer(answer: string, seen: Seen): Reading {
  let a: Answer;
  try {
    a = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)) as Answer;
  } catch {
    return "unsure";
  }
  if (a.action === null) return null;
  const spec = typeof a.action === "string" ? actionById(a.action) : undefined;
  if (!spec) return "unsure";
  const value = typeof a.value === "string" ? a.value : undefined;
  if (spec.values && !spec.values.some((v) => v.value === value)) return "unsure";
  const text = typeof a.text === "string" && a.text.trim() ? a.text.trim() : undefined;
  if (spec.text && !text) return "unsure";
  const call: ActionCall = {
    id: spec.id,
    ...(spec.values && value !== undefined ? { value } : {}),
    ...((spec.text || spec.adds) && text ? { text } : {}),
  };
  if (spec.target === "app") return { kind: "run", calls: [call] };
  const ids = Array.isArray(a.boxes)
    ? a.boxes.filter((x): x is string => typeof x === "string")
    : [];
  const known = ids.filter((id) => seen.boxes.some((b) => b.id === id));
  if (!known.length || known.length !== ids.length) return "unsure";
  return { kind: "run", calls: [{ ...call, targets: known }] };
}

/** The person's own agent, on the model picked for it (shared/intent-models.ts), with no tools. */
export const agentReader: IntentReader = {
  name: "agent",
  read: async (line, seen) => {
    if (!SHORT(line)) return "unsure";
    const map = seen.boxes
      .map(
        (b) =>
          `${b.id}: ${b.name}${b.parent ? ` (under ${b.parent})` : " (the title)"}${b.status ? ` [task, ${b.status}]` : ""}`,
      )
      .join("\n");
    const text = `Map:\n${map || "(no map is open)"}\nPicked: ${seen.picked.join(", ") || "none"}\nLine: ${line}`;
    try {
      const { answer } = await anur.call("intent:ask", { system: AGENT_SYSTEM, text });
      return answer === null ? "unsure" : readAnswer(answer, seen);
    } catch {
      // No agent to ask (the web map, or none on): not known.
      return "unsure";
    }
  },
};

/** The readers, in the order they are tried. */
export const READERS: readonly IntentReader[] = [
  exactReader,
  taskReader,
  learnedReader,
  agentReader,
];

/** A line read by the first reader that can tell; a line none can read is a chat. Earlier readers learn from a later one. */
export async function readIntent(
  line: string,
  seen: Seen,
  readers: readonly IntentReader[] = READERS,
): Promise<{ read: Read; by: string }> {
  for (const [i, reader] of readers.entries()) {
    const got = await reader.read(line, seen);
    if (got === "unsure") continue;
    for (const before of readers.slice(0, i)) before.learn?.(line, seen, got);
    return { read: got, by: reader.name };
  }
  return { read: null, by: "none" };
}

/** Open the agent's session ahead, so the first line doesn't wait for it. */
export function warmIntent(): void {
  try {
    void anur
      .call("intent:ask", { system: AGENT_SYSTEM, text: "", warm: true })
      .catch(() => undefined);
  } catch {
    // No agent to warm, as on the web map.
  }
}
