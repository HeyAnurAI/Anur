/**
 * The ten kinds of scene, one per kind of meaning a doc carries (Mock - Video
 * Scene Kinds). Each says what it is for, what it needs, and how long each
 * text may be so it fits on screen. A scene changes once on each spoken chunk,
 * in the order its fields are listed here.
 */
import { registerSceneKind, type Scene } from "./script.ts";

/** A field of a scene: text of at most `max` characters, a whole number, a yes/no, a list or a group. */
type Field =
  | { t: "text"; max: number; optional?: true }
  | { t: "index"; of: string }
  | { t: "flag"; optional: true }
  | { t: "list"; min: number; max: number; item: Field }
  | { t: "group"; fields: Record<string, Field> };

const text = (max: number): Field => ({ t: "text", max });
const maybe = (max: number): Field => ({ t: "text", max, optional: true });
const list = (min: number, max: number, item: Field): Field => ({ t: "list", min, max, item });
const group = (fields: Record<string, Field>): Field => ({ t: "group", fields });
const row = group({ label: text(18), value: maybe(10) });

export type Kind = { kind: string; use: string; fields: Record<string, Field> };

export const KINDS: Kind[] = [
  {
    kind: "define",
    use: "what a thing is: the term, then what it is, while what it isn't falls away",
    fields: { term: text(24), is: text(28), isnt: list(2, 2, text(24)) },
  },
  {
    kind: "parts",
    use: "a whole has parts: the whole, then its parts branching out",
    fields: { whole: text(24), parts: list(2, 4, text(22)) },
  },
  {
    kind: "flow",
    use: "things happen in order: the steps light in turn, then the one that matters holds",
    fields: { steps: list(3, 5, text(16)), key: { t: "index", of: "steps" }, note: maybe(24) },
  },
  {
    kind: "chain",
    use: "one thing causes another: each link pushes the next",
    fields: { links: list(2, 3, group({ name: text(18), change: text(16) })) },
  },
  {
    kind: "versus",
    use: "this instead of that: two cases side by side on the same two rows, then the difference",
    fields: {
      a: group({ name: text(20), rows: list(2, 2, group({ label: text(14), value: text(10) })) }),
      b: group({ name: text(20), rows: list(2, 2, group({ label: text(14), value: text(10) })) }),
      verdict: text(26),
    },
  },
  {
    kind: "change",
    use: "something changed: how it was, how it is now, and what that gives",
    fields: { thing: text(20), before: list(1, 2, row), after: list(2, 4, row), gain: row },
  },
  {
    kind: "number",
    use: "how much: one number, then something familiar it equals, then who it is for",
    fields: { value: text(8), unit: text(22), like: text(20), note: maybe(18) },
  },
  {
    kind: "analogy",
    use: "it works like something known: the known thing's three parts, then the new thing's, lined up",
    fields: {
      known: group({ name: text(18), parts: list(3, 3, text(16)) }),
      fresh: group({ name: text(18), parts: list(3, 3, text(16)) }),
      key: { t: "index", of: "fresh.parts" },
    },
  },
  {
    kind: "myth",
    use: "what people get wrong: the wrong belief, struck, then what is true",
    fields: { belief: text(32), truth: text(32) },
  },
  {
    kind: "case",
    use: "one real case: a named group, which of them count, and what that comes to",
    fields: {
      name: text(22),
      items: list(3, 6, group({ name: text(10), on: { t: "flag", optional: true } })),
      on: text(10),
      off: text(10),
      result: text(30),
      drawn: { t: "flag", optional: true },
    },
  },
];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** What's wrong with `v` as field `f`, named `at`; null when it fits. */
function wrong(f: Field, v: unknown, at: string, whole: Record<string, unknown>): string | null {
  if (f.t === "text") {
    if (v === undefined && f.optional) return null;
    if (typeof v !== "string" || !v.trim()) return `"${at}" must be text.`;
    return v.length > f.max
      ? `"${at}" is ${String(v.length)} characters; it fits ${String(f.max)}.`
      : null;
  }
  if (f.t === "flag")
    return v === undefined || typeof v === "boolean" ? null : `"${at}" must be true or false.`;
  if (f.t === "index") {
    const of = f.of.split(".").reduce<unknown>((o, k) => (isObject(o) ? o[k] : undefined), whole);
    const n = Array.isArray(of) ? of.length : 0;
    return Number.isInteger(v) && (v as number) >= 0 && (v as number) < n
      ? null
      : `"${at}" must be the position of one of "${f.of}", counting from 0.`;
  }
  if (f.t === "list") {
    if (!Array.isArray(v) || v.length < f.min || v.length > f.max)
      return f.min === f.max
        ? `"${at}" must list exactly ${String(f.min)}.`
        : `"${at}" must list ${String(f.min)} to ${String(f.max)}.`;
    for (const [i, x] of v.entries()) {
      const w = wrong(f.item, x, `${at}[${String(i)}]`, whole);
      if (w) return w;
    }
    return null;
  }
  if (!isObject(v)) return `"${at}" is missing.`;
  for (const [k, sub] of Object.entries(f.fields)) {
    const w = wrong(sub, v[k], `${at}.${k}`, whole);
    if (w) return w;
  }
  return null;
}

/** What's wrong with a scene of a kind, as one sentence; null when it can be drawn. */
export function checkScene(kind: Kind, scene: Scene): string | null {
  for (const [k, f] of Object.entries(kind.fields)) {
    const w = wrong(f, scene[k], k, scene);
    if (w) return w;
  }
  return null;
}

/** A field as the agent reads it: its limit in characters, or its shape. */
function shown(f: Field): unknown {
  if (f.t === "text") return `${f.optional ? "optional, " : ""}≤${String(f.max)}`;
  if (f.t === "flag") return "optional true";
  if (f.t === "index") return `position in ${f.of}, from 0`;
  if (f.t === "list") {
    const n = f.min === f.max ? String(f.min) : `${String(f.min)}-${String(f.max)}`;
    return [shown(f.item), `(${n} of these)`];
  }
  return Object.fromEntries(Object.entries(f.fields).map(([k, x]) => [k, shown(x)]));
}

/** Every kind as one line each, for the agent: its name, its use and its fields. */
export function catalogue(): string {
  return KINDS.map((k) => {
    const fields = Object.fromEntries(Object.entries(k.fields).map(([n, f]) => [n, shown(f)]));
    return `${k.kind}: ${k.use}. ${JSON.stringify({ kind: k.kind, ...fields })}`;
  }).join("\n");
}

/** Registers the ten kinds, so a script may use them. */
export function registerKinds(): void {
  for (const k of KINDS)
    registerSceneKind({ kind: k.kind, check: (scene) => checkScene(k, scene) });
}
