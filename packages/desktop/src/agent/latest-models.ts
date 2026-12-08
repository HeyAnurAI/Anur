/**
 * The model menu keeps only the newest of each family (Opus, Fable, Sonnet,
 * Haiku): a name like "Opus 5.5" is a family and a version, and the highest
 * version of each stays. Names without a version, such as "Default
 * (recommended)", go too. The current pick always stays, so a thread on an
 * older model still shows what it runs on.
 */
type Choice = { value: string; name: string; description: string | null };

const VERSIONED = /^([A-Za-z][A-Za-z ]*?)\s+(\d+(?:\.\d+)*)\b/;

const newer = (a: string, b: string) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
};

export function latestModels(choices: readonly Choice[], current: string): Choice[] {
  const best = new Map<string, { version: string; value: string }>();
  for (const c of choices) {
    const m = VERSIONED.exec(c.name);
    if (!m?.[1] || !m[2]) continue;
    const family = m[1].toLowerCase();
    const now = best.get(family);
    if (!now || newer(m[2], now.version)) best.set(family, { version: m[2], value: c.value });
  }
  const keep = new Set([...best.values()].map((b) => b.value));
  // Nothing recognisable: leave the menu as the agent sent it.
  if (keep.size === 0) return [...choices];
  return choices.filter((c) => keep.has(c.value) || c.value === current);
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
