/**
 * Which templates the row under the first question shows, and which All
 * templates finds (36.6): the team's own first, then the most picked on this
 * computer; a template picked from All templates joins the row.
 */
import type { MapTemplate } from "./first-question.ts";

/** How many chips the row shows before All templates. */
export const ROW_SIZE = 6;

/** Where the picks are counted, on this computer. */
const USES_KEY = "anur.templateUses";

export type Uses = Readonly<Record<string, number>>;

export function readUses(store: Pick<Storage, "getItem">): Uses {
  try {
    const raw: unknown = JSON.parse(store.getItem(USES_KEY) ?? "{}");
    if (!raw || typeof raw !== "object") return {};
    return Object.fromEntries(
      Object.entries(raw).filter((e): e is [string, number] => typeof e[1] === "number"),
    );
  } catch {
    return {};
  }
}

/** One more pick of a template, kept. */
export function countUse(store: Pick<Storage, "getItem" | "setItem">, id: string): Uses {
  const uses = { ...readUses(store), [id]: (readUses(store)[id] ?? 0) + 1 };
  try {
    store.setItem(USES_KEY, JSON.stringify(uses));
  } catch {
    // A count is a nicety.
  }
  return uses;
}

/**
 * The row: what's typed first (the templates it fits, best first), then the
 * team's own, then the built-ins most picked here (in their own order where
 * picked as often), six in all. A picked template not among them takes the
 * last place, so what's picked is always in sight.
 */
export function rowOf(
  builtIn: readonly MapTemplate[],
  team: readonly MapTemplate[],
  uses: Uses,
  picked: string | null,
  typed = "",
  size = ROW_SIZE,
): MapTemplate[] {
  const order = new Map(builtIn.map((t, i) => [t.id, i]));
  const ranked = [...builtIn].sort(
    (a, b) =>
      (uses[b.id] ?? 0) - (uses[a.id] ?? 0) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
  );
  const fits = fitting([...team, ...builtIn], typed);
  const seen = new Set<string>();
  const row = [...fits, ...team, ...ranked]
    .filter((t) => !seen.has(t.id) && Boolean(seen.add(t.id)))
    .slice(0, size);
  const chosen = picked ? [...team, ...builtIn].find((t) => t.id === picked) : undefined;
  if (chosen && !row.some((t) => t.id === chosen.id)) row[Math.min(row.length, size) - 1] = chosen;
  return row;
}

/** Words too common to say which template fits. */
const COMMON = new Set(
  "the and for our with from this that what how who why your their about into plan map make help write run need want new next page month year day time get use one all".split(
    " ",
  ),
);

/** A typed word and a template's word are the same word: one starts the other, four letters at least. */
const same = (a: string, b: string) =>
  a.length >= 4 && b.length >= 4 ? a.startsWith(b) || b.startsWith(a) : a === b;

const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !COMMON.has(w));

/**
 * The templates what's typed fits, best first: a word of it in a template's
 * name counts most, then in its other words for the job, what it's for, and
 * the boxes it starts with. None until a word fits.
 */
export function fitting(all: readonly MapTemplate[], typed: string): MapTemplate[] {
  const said = wordsOf(typed);
  if (said.length === 0) return [];
  const score = (t: MapTemplate) => {
    const weigh = (text: string, w: number) =>
      wordsOf(text).filter((x) => said.some((y) => same(x, y))).length * w;
    return (
      weigh(t.label, 4) +
      weigh((t.keys ?? []).join(" "), 3) +
      weigh(t.use ?? "", 2) +
      weigh(t.boxes.join(" "), 1)
    );
  };
  return all
    .map((t, i) => ({ t, i, n: score(t) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.t);
}

/** The templates a search finds: by name, what it's for, or a box it starts with. */
export function findTemplates(all: readonly MapTemplate[], query: string): MapTemplate[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...all];
  return all.filter((t) => {
    const text = [t.label, t.use ?? "", ...t.boxes].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
