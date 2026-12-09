/**
 * A typed (or spoken) line read as actions, on this computer, with no model:
 * "dark mode", "mark pricing done", "go deeper on this". A line that isn't
 * plainly an action is none, and goes to a chat as it always did. Which box is
 * meant is worked out here too: the picked ones, a name on the open map, the
 * boxes under one, or the tasks with a mark; two that fit as well are asked
 * about, never guessed (docs/patterns.md, Actions).
 */
import { ACTIONS, type ActionCall, type ActionSpec } from "./actions.ts";

/** A box as the matcher sees it. */
export type SeenBox = {
  id: string;
  name: string;
  parent: string | null;
  status?: string | undefined;
  priority?: string | undefined;
  /** An idea the agent offered, not kept yet: it can be picked, kept, dropped or gone deeper on. */
  offered?: true;
};

export type Seen = { boxes: readonly SeenBox[]; picked: readonly string[] };

export type Read =
  /** Plainly these actions, in the order said. */
  | { kind: "run"; calls: ActionCall[] }
  /** An action, but more than one box fits as well: which is asked. */
  | { kind: "ask"; action: ActionSpec; phrase: string; candidates: string[] }
  | null;

/** Words only, as typed: the case is kept for a name the person gives. */
const words = (s: string) =>
  s
    .replace(/[“”"‘’'`]/g, "")
    .replace(/[^\p{L}\p{N}#/-]+/gu, " ")
    .trim();
const norm = (s: string) => words(s).toLowerCase();

/** A line as it is matched: its words, no asking words around it. */
function plain(line: string): string {
  let s = words(line);
  for (;;) {
    const cut = s
      .replace(/^(?:please|can you|could you|would you|hey anur|anur|ok|okay|now|just)\s+/i, "")
      .replace(/\s+(?:please|now|for me|thanks|thank you)$/i, "");
    if (cut === s) return s;
    s = cut;
  }
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Shape = { spec: ActionSpec; re: RegExp; weight: number; box: boolean };

/** Each way of asking, as a pattern: built once. */
const SHAPES: readonly Shape[] = ACTIONS.flatMap((spec) =>
  spec.says.map((say) => {
    const values = (spec.values ?? [])
      .flatMap((x) => x.says)
      .map(norm)
      .sort((a, b) => b.length - a.length)
      .map(esc)
      .join("|");
    const body = norm(say.replace(/\{(\w+)\}/g, " SLOT$1 "))
      .split(" ")
      .map((w) =>
        w === "slotbox"
          ? "(?<box>.+?)"
          : w === "slotvalue"
            ? `(?<value>${values})`
            : w === "slottext"
              ? "(?<text>.+?)"
              : esc(w),
      )
      .join(" ");
    return {
      spec,
      re: new RegExp(`^${body}$`, "iu"),
      // The more of the line a way of asking spells out, the surer it is.
      weight: norm(say.replace(/\{\w+\}/g, "")).length,
      box: say.includes("{box}"),
    };
  }),
);

const valueOf = (spec: ActionSpec, said: string): string | undefined =>
  spec.values?.find((x) => x.says.some((w) => norm(w) === said))?.value;

type Found = { ids: string[]; sure: number } | { many: string[] } | null;

const PICKED = new Set([
  "this",
  "it",
  "that",
  "these",
  "those",
  "them",
  "this one",
  "that one",
  "selected",
  "selection",
  "the selection",
  "here",
]);

/** The boxes a phrase names: how sure (3 a whole name, 2 its start, 1 its words), or several that fit as well. */
export function boxesNamed(phrase: string, seen: Seen): Found {
  const said = norm(phrase)
    .replace(/^(?:the|my|our)\s+/, "")
    .replace(/\s+(?:box|boxes|section|sections|node|nodes|branch|task)$/, "");
  if (!said) return null;
  if (PICKED.has(said)) return seen.picked.length ? { ids: [...seen.picked], sure: 3 } : null;
  // What sits under a box: "everything under pricing", "pricing's children".
  const under =
    /^(?:everything|all|all boxes|the boxes|children|the children|tasks|the tasks) (?:under|of|in|inside) (.+)$/.exec(
      said,
    ) ?? /^(.+?)s? children$/.exec(said);
  if (under?.[1]) {
    const top = boxesNamed(under[1], seen);
    if (!top || "many" in top) return top;
    const kids = seen.boxes.filter((b) => b.parent !== null && top.ids.includes(b.parent));
    return kids.length ? { ids: kids.map((b) => b.id), sure: top.sure } : null;
  }
  // Tasks by their mark: "the blocked ones", "all tasks", "high priority tasks".
  const marked = /^(?:all )?(?:the )?(.*?)\s*(?:tasks|ones)$/.exec(said);
  if (marked) {
    const what = marked[1] ?? "";
    const status = valueOf(STATUS, what);
    const priority = valueOf(PRIORITY, what);
    const tasks = seen.boxes.filter(
      (b) =>
        b.status &&
        (what === "" ||
          (status ? b.status === status : priority ? b.priority === priority : false)),
    );
    if (what === "" || status || priority)
      return tasks.length ? { ids: tasks.map((b) => b.id), sure: 3 } : null;
  }
  const names = seen.boxes.map((b) => ({ id: b.id, name: norm(b.name) })).filter((b) => b.name);
  const tries: [number, (n: string) => boolean][] = [
    [3, (n) => n === said],
    [2, (n) => n.startsWith(`${said} `) || n.startsWith(said)],
    [1, (n) => said.split(" ").every((w) => n.split(" ").includes(w))],
  ];
  for (const [sure, fits] of tries) {
    const hit = names.filter((b) => fits(b.name));
    if (hit.length === 1 && hit[0]) return { ids: [hit[0].id], sure };
    if (hit.length > 1) return { many: hit.map((b) => b.id) };
  }
  return null;
}

const specOf = (id: string): ActionSpec => {
  const s = ACTIONS.find((a) => a.id === id);
  if (!s) throw new Error(`no action ${id}`);
  return s;
};
const STATUS = specOf("box.status");
const PRIORITY = specOf("box.priority");

type Candidate =
  | { score: number; call: ActionCall }
  | { score: number; ask: { action: ActionSpec; phrase: string; candidates: string[] } };

/** One clause read as one action. */
function one(text: string, seen: Seen): Candidate | "tie" | null {
  const found: Candidate[] = [];
  for (const shape of SHAPES) {
    const m = shape.re.exec(text);
    if (!m) continue;
    const g = m.groups ?? {};
    const value = g.value === undefined ? undefined : valueOf(shape.spec, norm(g.value));
    if (shape.spec.values && value === undefined) continue;
    const rest = {
      id: shape.spec.id,
      ...(value === undefined ? {} : { value }),
      ...(g.text === undefined ? {} : { text: g.text }),
    };
    if (shape.spec.target === "app") {
      found.push({ score: 3000 + shape.weight, call: rest });
      continue;
    }
    if (!shape.box) {
      // No box named: the picked ones, or it isn't this action.
      if (seen.picked.length)
        found.push({
          score: 3000 + shape.weight,
          call: { ...rest, targets: [...seen.picked] },
        });
      continue;
    }
    const boxes = boxesNamed(g.box ?? "", seen);
    if (!boxes) continue;
    if ("many" in boxes)
      found.push({
        score: 500 + shape.weight,
        ask: { action: shape.spec, phrase: g.box ?? "", candidates: boxes.many },
      });
    else
      found.push({
        score: boxes.sure * 1000 + shape.weight,
        call: { ...rest, targets: boxes.ids },
      });
  }
  if (!found.length) return null;
  found.sort((a, b) => b.score - a.score);
  const [best, next] = found;
  if (!best) return null;
  // Two readings as sure as each other that would do different things: not plainly either.
  if (next && next.score === best.score && JSON.stringify(next) !== JSON.stringify(best))
    return "tie";
  return best;
}

/** A line read as actions: all of it, or none of it. */
export function readLine(line: string, seen: Seen): Read {
  const text = plain(line);
  if (!text || text.length > 160) return null;
  const whole = one(text, seen);
  if (whole && whole !== "tie")
    return "call" in whole ? { kind: "run", calls: [whole.call] } : { kind: "ask", ...whole.ask };
  // Several, joined: each must read, and "it" in a later one is what the one before acted on.
  const parts = text.split(/\s+(?:and then|then|and also|and)\s+/i);
  if (parts.length < 2) return null;
  const calls: ActionCall[] = [];
  let now = seen;
  for (const part of parts) {
    const got = one(part, now);
    if (!got || got === "tie") return null;
    if ("ask" in got) return { kind: "ask", ...got.ask };
    calls.push(got.call);
    if (got.call.targets?.length) now = { ...seen, picked: got.call.targets };
  }
  return { kind: "run", calls };
}

const SMALL = new Set(["the", "a", "an", "of", "in", "and", "to", "for", "on", "is"]);

/**
 * The box a line names somewhere in it, loosely: the run of its words that best
 * covers one box's name (all of a short name, most of a long one). With the
 * line as it reads once that run is taken out, so two lines that differ only
 * in the box they name are the same wording.
 */
export function boxSpan(line: string, seen: Seen): { id: string; masked: string } | null {
  const said = norm(line).split(" ").filter(Boolean);
  let best: { id: string; from: number; to: number; cover: number } | null = null;
  let tie = false;
  for (const b of seen.boxes) {
    const name = norm(b.name).split(" ").filter(Boolean);
    const key = name.filter((w) => !SMALL.has(w));
    if (!key.length) continue;
    for (let from = 0; from < said.length; from++)
      for (let to = from + 1; to <= Math.min(said.length, from + name.length); to++) {
        const span = said.slice(from, to);
        if (!span.every((w) => name.includes(w))) break;
        const hit = key.filter((w) => span.includes(w)).length;
        if (hit < Math.min(key.length, Math.max(1, Math.ceil(key.length * 0.6)))) continue;
        const cover = hit / key.length + hit * 0.01 + (span.length === name.length ? 0.5 : 0);
        if (!best || cover > best.cover) {
          best = { id: b.id, from, to, cover };
          tie = false;
        } else if (cover === best.cover && b.id !== best.id) tie = true;
      }
  }
  if (!best || tie) return null;
  return {
    id: best.id,
    masked: [...said.slice(0, best.from), "{box}", ...said.slice(best.to)].join(" "),
  };
}

let seeing: (() => Seen) | null = null;

/** The open map says what is on it and what is picked; null when it goes. */
export function provideSeen(see: (() => Seen) | null) {
  seeing = see;
}

/** What a line can be read against now: the open map's boxes, or none. */
export const seenNow = (): Seen => seeing?.() ?? { boxes: [], picked: [] };
