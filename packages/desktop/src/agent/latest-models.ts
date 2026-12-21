/**
 * The model menu shows every model the agent lists, and hides only what is known
 * to be clutter: a model with a newer version in its own family ("Opus 5.5" once
 * there is "Opus 5.6"), and the bare "Default" beside named models. A model Anur has
 * never heard of shows the day the agent lists it. The current pick always stays,
 * so a thread on an older model still shows what it runs on.
 */
type Choice = { value: string; name: string; description: string | null };

/** "Opus 5.5", or "GPT 5.6 Terra": a family's words around a version. */
const VERSIONED = /^([A-Za-z][A-Za-z ]*?)\s+(\d+(?:\.\d+)*)(?![\w.])(.*)$/;

/** A name's family and version; what's in brackets, as "(1M context)", is neither. */
function versioned(name: string) {
  const m = VERSIONED.exec(name.replace(/\([^)]*\)/g, " ").trim());
  if (!m?.[1] || !m[2]) return null;
  const family = `${m[1]} ${m[3] ?? ""}`.toLowerCase().replace(/\s+/g, " ").trim();
  return { family, version: m[2] };
}

const newer = (a: string, b: string) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
};

export function hideOlder(choices: readonly Choice[], current: string): Choice[] {
  const best = new Map<string, string>();
  for (const c of choices) {
    const v = versioned(c.name);
    if (v && newer(v.version, best.get(v.family) ?? "0")) best.set(v.family, v.version);
  }
  // Nothing named with a version: "Default" may be all there is to pick.
  if (best.size === 0) return [...choices];
  return choices.filter((c) => {
    if (c.value === current) return true;
    const v = versioned(c.name);
    return v ? !newer(best.get(v.family) ?? "0", v.version) : !/^default\b/i.test(c.name);
  });
}

/** "5.5", "5", or one letter and a version, as MiniMax's "m2.5". */
const ID_VERSION = /^([a-z]?)(\d+(?:\.\d+)*)$/;

/**
 * For a menu of bare ids, as Kiro's ("claude-opus-5.5", "minimax-m2.1"): a model
 * with a newer version of the very same family goes, and everything else stays,
 * since a menu of several makers has no "Default" to drop and no family to guess.
 * "gpt-5.6-terra" and "gpt-5.6-luna" are two families. The current pick always stays.
 */
export function newestOfIds(choices: readonly Choice[], current: string): Choice[] {
  const parts = (value: string) => {
    const words = value.toLowerCase().split("-");
    const at = words.findIndex((w) => ID_VERSION.test(w));
    const m = at < 0 ? null : ID_VERSION.exec(words[at] ?? "");
    if (!m?.[2]) return null;
    // The family is every other word, with the version's own letter.
    return {
      family: [...words.slice(0, at), m[1], ...words.slice(at + 1)].join("-"),
      version: m[2],
    };
  };
  const best = new Map<string, string>();
  for (const c of choices) {
    const p = parts(c.value);
    if (p && (!best.has(p.family) || newer(p.version, best.get(p.family) ?? "")))
      best.set(p.family, p.version);
  }
  return choices.filter((c) => {
    const p = parts(c.value);
    return !p || c.value === current || best.get(p.family) === p.version;
  });
}

/** How a maker writes its own name, where a capital letter alone would get it wrong. */
const WRITTEN: Record<string, string> = {
  gpt: "GPT",
  glm: "GLM",
  minimax: "MiniMax",
  deepseek: "DeepSeek",
};

/**
 * A model named only by its id reads as a name: "claude-opus-5.5" as "Claude Opus 5.5",
 * "gpt-5.6-terra" as "GPT 5.6 Terra". A name the agent gave itself is left as it is.
 */
export function modelName(value: string, name: string): string {
  if (name !== value) return name;
  return value
    .split("-")
    .map((w) => WRITTEN[w.toLowerCase()] ?? `${w.charAt(0).toUpperCase()}${w.slice(1)}`)
    .join(" ");
}
