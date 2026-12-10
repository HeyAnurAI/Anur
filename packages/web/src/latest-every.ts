/**
 * Runs `run` at once, then at most every `ms`: calls in between become one later run, so the
 * last change always goes out.
 */
export function latestEvery(ms: number, run: () => void, now: () => number = Date.now) {
  let at = -Infinity;
  let later: ReturnType<typeof setTimeout> | null = null;
  const go = () => {
    at = now();
    run();
  };
  return () => {
    if (later) return;
    const wait = ms - (now() - at);
    if (wait <= 0) {
      go();
      return;
    }
    later = setTimeout(() => {
      later = null;
      go();
    }, wait);
  };
}
