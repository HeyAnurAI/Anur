/** Runs at most `n` of the given jobs at once; the rest wait their turn, first come first served. */
export function atMost(n: number): <T>(job: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (job) => {
    if (running < n) running++;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      return await job();
    } finally {
      // A waiting job takes this one's place, so `running` never goes past `n`.
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
