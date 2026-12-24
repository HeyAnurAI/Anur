/**
 * The page's own saves of a doc's previews, kept so a list read around one is never set.
 * The page changes its previews itself as it lands or drops an edit, then saves that; a
 * list asked for meanwhile still holds the edit, and setting it brought a landed edit
 * back as a proposal, with Use this over text already in the doc (2026-12-24).
 */
export function ownSaves() {
  let begun = 0;
  let running = 0;
  let all: Promise<unknown> = Promise.resolve();
  return {
    /** The page saves a change it has already made to its previews. */
    save<T>(run: () => Promise<T>): Promise<T> {
      begun++;
      running++;
      const saved = run().finally(() => {
        running--;
      });
      all = Promise.allSettled([all, saved]);
      return saved;
    },
    /** A list is asked for now; when it is back, `fresh` says whether it's as new as the page. */
    asked(): { fresh: () => boolean } {
      const at = begun;
      const busy = running > 0;
      return { fresh: () => !busy && begun === at };
    },
    /** Every save begun so far is in: a list asked for after this has them. */
    settled: (): Promise<unknown> => all,
  };
}
