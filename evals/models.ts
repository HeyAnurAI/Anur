/**
 * The models the benchmarks ask for, by full name.
 *
 * An alias such as `sonnet` names whichever model is newest on the day. Between
 * 2026-12-07 and 2026-12-31 it went from Sonnet 5.5 to Sonnet 5.6, so a rerun of a
 * saved benchmark would have changed its judge without saying so. A full name stays
 * the same model, or the run fails when Claude Code no longer offers it.
 */
export const SONNET = "claude-sonnet-5-5";
export const HAIKU = "claude-haiku-5-5";

/** The name Claude Code shows for a full model name: `claude-haiku-5-5` is "Haiku 5.5". */
export const shownAs = (model: string) => {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(model);
  return m?.[1]
    ? `${m[1].charAt(0).toUpperCase()}${m[1].slice(1)} ${m[2] ?? ""}.${m[3] ?? ""}`
    : null;
};

/**
 * Whether a chat asked for `asked` got it. Claude Code answers with the name asked
 * for, or, while that model is its family's newest, with the family's alias
 * (`claude-haiku-5-5` comes back as `haiku`); then the name it shows must spell the
 * same version, so a quiet change of model still fails the run.
 */
export const gotModel = (asked: string, picked: unknown, pickedName: string) => {
  const shown = shownAs(asked);
  return (
    picked === asked ||
    (shown !== null && (pickedName === shown || pickedName.startsWith(`${shown} `)))
  );
};

/**
 * What to ask Claude Code for to get `asked`, from the models it lists: that name, or the
 * alias it lists its family's newest under. Null when it doesn't offer that version.
 */
export const listedAs = (
  asked: string,
  values: readonly { value: string; name: string }[],
): string | null =>
  (values.find((v) => v.value === asked) ?? values.find((v) => gotModel(asked, v.value, v.name)))
    ?.value ?? null;

/** Whether `model` is an alias: a name with no version in it. */
export const isAlias = (model: string) => !/\d/.test(model);

/** What a run asked for an alias says once: the model it got, and that it won't compare. */
export const aliasNote = (model: string, got: string) =>
  isAlias(model)
    ? `"${model}" is an alias: today it is ${got}. A run to compare with another names its model in full, such as ${SONNET}.\n`
    : "";
