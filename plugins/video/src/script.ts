/**
 * The script the person's agent proposes for a video, and its checks. The
 * agent states what the doc means first (`understanding`), then what the
 * narrator says (`beats`) and what is shown with each beat (`scenes`). Which
 * scene kinds exist is left open: each is registered with its own check.
 */

/** Spoken words a second, for both the length check and narration left off. */
export const WORDS_PER_SECOND = 2.5;
/** A caption is one chunk, so a chunk stays short enough to read at a glance. */
export const MAX_CHUNK_WORDS = 16;
// Paraphrase rarely shares five words in a row with its source; past a third, it's read aloud.
export const MAX_REPEATED_SHARE = 0.3;

/** A part of what the doc is about. One with a `col` and a `row` is drawn in the picture, there. */
export type Part = { id: string; name: string; icon?: string; col?: number; row?: number };
/** The picture's grid: columns left to right, rows top to bottom. */
export const GRID = { cols: 5, rows: 3 };
/** Scene kinds that stay across beats and draw the subject itself; every other kind is a card. */
export const DRAWN = new Set(["picture", "screen"]);
export type Relation = { from: string; to: string; how: string };
export type Understanding = {
  /** The one idea the doc is about. */
  idea: string;
  parts: Part[];
  relations: Relation[];
  /** What people get wrong about it. */
  mistaken: string;
};
export type Beat = { id: string; say: string; chunks: string[] };
/** What is shown with a beat; the fields beyond `kind` belong to the kind. */
export type Scene = { kind: string } & Record<string, unknown>;
export type Script = {
  version: 1;
  title: string;
  understanding: Understanding;
  beats: Beat[];
  /** One scene per beat, by the beat's id. */
  scenes: Record<string, Scene>;
};

/** What a scene's check may lean on: the parts drawn in the picture, and its beat's chunks. */
export type About = {
  parts: Set<string>;
  chunks: number;
  /** Text too long for the screen is cut to fit rather than refused. */
  clip?: boolean;
};
export type SceneKind = { kind: string; check(scene: Scene, about: About): string | null };

const kinds = new Map<string, SceneKind>();

/** Adds a kind of scene a script may use; its check says what's wrong in plain words, or null. */
export function registerSceneKind(k: SceneKind): void {
  kinds.set(k.kind, k);
}

/** Forgets every registered kind; for tests. */
export function clearSceneKinds(): void {
  kinds.clear();
}

export type Checked = { ok: true; script: Script } | { ok: false; problems: string[] };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** Lowercase words, punctuation dropped. */
export function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** The share of the narration's runs of five words that also occur in the doc, 0 to 1. */
export function repeatedShare(narration: string, doc: string): number {
  const said = words(narration);
  if (said.length < 5) return 0;
  const grams = (w: string[]) => {
    const out: string[] = [];
    for (let i = 0; i + 5 <= w.length; i++) out.push(w.slice(i, i + 5).join(" "));
    return out;
  };
  const inDoc = new Set(grams(words(doc)));
  const mine = grams(said);
  return mine.filter((g) => inDoc.has(g)).length / mine.length;
}

/** The most words narration may have for a video of `seconds`. */
export const wordsFor = (seconds: number) => Math.ceil(seconds * WORDS_PER_SECOND);
/** The most it is refused at: a sixth over what it's asked for, so a word or two too many still makes a video. */
export const wordsAllowed = (seconds: number) => Math.ceil(wordsFor(seconds) * 1.15);

/**
 * Checks a proposed script against the doc it explains (its text, and the
 * video's length in seconds). Problems are sentences the agent can act on.
 * With `clip`, on-screen text that is too long is cut to fit in the script itself.
 */
export function checkScript(
  raw: unknown,
  doc: { text: string; seconds: number; clip?: boolean },
): Checked {
  const problems: string[] = [];
  if (!isObject(raw)) return { ok: false, problems: ["The script isn't a JSON object."] };
  if (raw.version !== 1) problems.push('"version" must be 1.');
  if (!text(raw.title)) problems.push('"title" must be a short line of words.');

  const u = raw.understanding;
  const partIds = new Set<string>();
  const placed = new Set<string>();
  const cells = new Set<string>();
  if (!isObject(u)) {
    problems.push('"understanding" is missing: say what the doc means before any scene.');
  } else {
    if (!text(u.idea)) problems.push('"understanding.idea" must say the doc\'s one idea.');
    if (!text(u.mistaken))
      problems.push('"understanding.mistaken" must say what people get wrong.');
    if (!Array.isArray(u.parts) || u.parts.length === 0)
      problems.push('"understanding.parts" must list the parts, each with an id and a name.');
    else
      for (const p of u.parts as unknown[]) {
        if (!isObject(p) || !text(p.id) || !text(p.name))
          problems.push("Each part needs an id and a name.");
        else if (partIds.has(p.id)) problems.push(`Part "${p.id}" is listed twice.`);
        else {
          partIds.add(p.id);
          if (p.col === undefined && p.row === undefined) continue;
          const on = (v: unknown, n: number) =>
            Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;
          const cell = `${String(p.col)},${String(p.row)}`;
          if (!on(p.col, GRID.cols) || !on(p.row, GRID.rows))
            problems.push(
              `Part "${p.id}" needs a col from 0 to ${String(GRID.cols - 1)} and a row from 0 to ${String(GRID.rows - 1)}.`,
            );
          else if (cells.has(cell))
            problems.push(`Part "${p.id}" sits where another part is: one part to a cell.`);
          else {
            cells.add(cell);
            placed.add(p.id);
          }
        }
      }
    if (!Array.isArray(u.relations))
      problems.push('"understanding.relations" must be a list, even an empty one.');
    else
      for (const r of u.relations as unknown[]) {
        if (!isObject(r) || !text(r.from) || !text(r.to) || !text(r.how)) {
          problems.push("Each relation needs from, to and how.");
          continue;
        }
        for (const end of [r.from, r.to])
          if (!partIds.has(end))
            problems.push(`A relation names part "${end}", which isn't in the parts.`);
      }
  }

  const beatIds = new Set<string>();
  const chunksOf = new Map<string, number>();
  const said: string[] = [];
  if (!Array.isArray(raw.beats) || raw.beats.length === 0) {
    problems.push('"beats" must list what the narrator says, at least one.');
  } else {
    for (const b of raw.beats as unknown[]) {
      if (!isObject(b) || !text(b.id) || typeof b.say !== "string" || !Array.isArray(b.chunks)) {
        problems.push("Each beat needs an id, what it says, and that cut into chunks.");
        continue;
      }
      if (beatIds.has(b.id)) problems.push(`Beat "${b.id}" is listed twice.`);
      beatIds.add(b.id);
      const chunks = b.chunks as unknown[];
      if (chunks.length === 0 || !chunks.every(text)) {
        problems.push(`Beat "${b.id}" needs its words cut into chunks of text.`);
        continue;
      }
      if (words(chunks.join(" ")).join(" ") !== words(b.say).join(" "))
        problems.push(`Beat "${b.id}": its chunks must be its words, in order, and nothing else.`);
      for (const c of chunks)
        if (words(c).length > MAX_CHUNK_WORDS)
          problems.push(
            `Beat "${b.id}" has a chunk over ${String(MAX_CHUNK_WORDS)} words: cut it shorter.`,
          );
      chunksOf.set(b.id, chunks.length);
      said.push(b.say);
    }
  }

  if (!isObject(raw.scenes)) {
    problems.push('"scenes" must give one scene per beat, by the beat\'s id.');
  } else {
    for (const id of beatIds) if (!(id in raw.scenes)) problems.push(`Beat "${id}" has no scene.`);
    for (const [id, s] of Object.entries(raw.scenes)) {
      if (!beatIds.has(id)) problems.push(`Scene "${id}" has no beat with that id.`);
      if (!isObject(s) || !text(s.kind)) {
        problems.push(`Scene "${id}" needs a kind.`);
        continue;
      }
      const kind = kinds.get(s.kind);
      if (!kind) {
        problems.push(`Scene "${id}" is of kind "${s.kind}", which Anur can't draw.`);
        continue;
      }
      const problem = kind.check(s as Scene, {
        parts: placed,
        chunks: chunksOf.get(id) ?? 3,
        ...(doc.clip ? { clip: true } : {}),
      });
      if (problem) problems.push(`Scene "${id}": ${problem}`);
    }
  }

  const narration = said.join(" ");
  const share = repeatedShare(narration, doc.text);
  if (share > MAX_REPEATED_SHARE)
    problems.push(
      `The narration repeats the doc's own sentences (${String(Math.round(share * 100))}% of it): explain what it means in new words.`,
    );
  const count = words(narration).length;
  if (count > wordsAllowed(doc.seconds))
    problems.push(
      `The narration has ${String(count)} words; a ${String(doc.seconds)} s video fits about ${String(wordsFor(doc.seconds))}.`,
    );

  return problems.length ? { ok: false, problems } : { ok: true, script: raw as Script };
}

/** Why a script is a deck of cards rather than a picture, as a sentence for the agent; null when it draws. */
export function mostlyCards(script: Script): string | null {
  const drawn = script.beats.filter((b) => DRAWN.has(script.scenes[b.id]?.kind ?? "")).length;
  return drawn * 2 >= script.beats.length
    ? null
    : `Only ${String(drawn)} of ${String(script.beats.length)} beats are picture or screen scenes: make it at least half, and draw what happens between the parts instead of labelling it.`;
}
