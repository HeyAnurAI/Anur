import type { Person } from "./marks.tsx";

const ME = new Set(["me", "myself", "mine", "my", "i"]);
const NOBODY = new Set(["nobody", "no one", "noone", "none", "no owner", "unassigned"]);

/**
 * The person a word names: "me" is the one using this computer, a name is the
 * one person on the map it fits (whole, or their first name), "nobody" is no
 * one. Null when it names no one, or more than one.
 */
export function personSaid(said: string, people: readonly Person[]): Person | "nobody" | null {
  const want = said
    .trim()
    .toLowerCase()
    .replace(/['’]s$/, "")
    .replace(/[.!?]+$/, "");
  if (!want) return null;
  if (NOBODY.has(want)) return "nobody";
  if (ME.has(want)) return people.find((p) => p.me) ?? null;
  const who = people.filter((p) =>
    [p.name, p.handle ?? ""]
      .map((n) => n.toLowerCase())
      .some((n) => n === want || n.split(/[\s_.-]+/)[0] === want),
  );
  return who.length === 1 ? (who[0] ?? null) : null;
}

/** What to say when no one fits. */
export const whoseSays = (people: readonly Person[]) =>
  people.length
    ? `Who? The people on this map are ${people.map((p) => p.name).join(", ")}.`
    : "There is no one on this map yet.";
