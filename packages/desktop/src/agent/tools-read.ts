import type { ToolState } from "./protocol.ts";

/**
 * An agent's MCP servers' states for a plan's check before start (38.26), read for the Mac
 * app and for Anur Connect alike. The same in every session of a folder, so one read serves
 * five minutes and one under way serves every ask; `fresh` (after a sign-in) reads again once
 * it's over. A read that couldn't answer in time isn't kept: the next ask reads again.
 */
export function toolsReader<A extends string>(
  read: (agent: A, cwd: string) => Promise<ToolState[] | null>,
) {
  const kept = new Map<string, { at: number; done: boolean; tools: Promise<ToolState[] | null> }>();
  return async (agent: A, cwd: string, fresh: boolean): Promise<ToolState[]> => {
    const key = `${agent}\n${cwd}`;
    const was = kept.get(key);
    if (was && (!was.done || (!fresh && Date.now() - was.at < 5 * 60_000)))
      return (await was.tools) ?? [];
    const now = { at: Date.now(), done: false, tools: read(agent, cwd) };
    kept.set(key, now);
    const tools = await now.tools;
    now.done = true;
    if (tools === null && kept.get(key) === now) kept.delete(key);
    return tools ?? [];
  };
}
