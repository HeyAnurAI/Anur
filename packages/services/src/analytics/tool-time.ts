/** A turn's tool calls, timed: how many, how long in all (overlaps once), and when the first began. */
export function toolClock(since: number) {
  const open = new Map<string, number>();
  const spans: [number, number][] = [];
  let first: number | null = null;
  return {
    start(id: string, at: number) {
      if (open.has(id)) return;
      open.set(id, at);
      first ??= at;
    },
    end(id: string, at: number) {
      const began = open.get(id) ?? at;
      open.delete(id);
      first ??= began;
      spans.push([began, at]);
    },
    /** The numbers for the turn's event, as of `at`: calls still running count up to it. */
    read(at: number): { tools: number; tool_ms: number; first_tool_ms?: number } {
      const all = [...spans, ...[...open.values()].map((b): [number, number] => [b, at])].sort(
        (a, b) => a[0] - b[0],
      );
      let ms = 0;
      let end = -Infinity;
      for (const [a, b] of all) {
        if (b <= end) continue;
        ms += b - Math.max(a, end);
        end = b;
      }
      return {
        tools: all.length,
        tool_ms: Math.round(ms),
        ...(first !== null ? { first_tool_ms: Math.max(0, Math.round(first - since)) } : {}),
      };
    },
  };
}
