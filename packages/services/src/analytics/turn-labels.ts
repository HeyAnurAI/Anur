const field = (r: unknown, key: string): unknown =>
  typeof r === "object" && r !== null ? (r as Record<string, unknown>)[key] : undefined;

/** What a turn ran on, from its thread: the agent, and its model, mode and effort options. */
export function turnLabels(thread: unknown): {
  agent?: string;
  model?: string;
  mode?: string;
  effort?: string;
  purpose?: "ask" | "build" | "check";
} {
  const agent = field(thread, "agent");
  const options = field(thread, "options");
  const pick = (match: RegExp): string | undefined => {
    if (!Array.isArray(options)) return undefined;
    const o = (options as unknown[]).find((x) => {
      const id = field(x, "id");
      return typeof id === "string" && match.test(id);
    });
    const current = field(o, "current");
    return typeof current === "string" && current ? current.slice(0, 80) : undefined;
  };
  const purpose = field(thread, "purpose");
  const out = {
    agent: typeof agent === "string" ? agent : undefined,
    model: pick(/^model$/i),
    mode: pick(/^mode$/i),
    effort: pick(/effort|thought|reason/i),
    purpose: purpose === "build" || purpose === "check" ? purpose : ("ask" as const),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}
