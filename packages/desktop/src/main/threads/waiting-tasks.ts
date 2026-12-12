import type { ThreadView } from "../../shared/ipc-contract.ts";

/**
 * The doc's tasks still waiting for the person (2026-12-11): proposed in any of its chats,
 * a /plan's or one the agent filed on another box, and neither kept nor dropped. The agent
 * is shown them so it doesn't mark a task that isn't on the map, or propose it again.
 */
export function waitingTasks(views: readonly ThreadView[]): { title: string; box: string }[] {
  const out: { title: string; box: string }[] = [];
  for (const v of views) {
    if (v.closed) continue;
    const box = v.path?.at(-1);
    if (!box) continue;
    for (const item of v.items) {
      if (item.kind !== "options" || item.drafting) continue;
      for (const o of item.options) {
        if (!(o.task || v.plans)) continue;
        const decided =
          item.used === o.id || item.added.includes(o.id) || item.skipped.includes(o.id);
        if (!decided) out.push({ title: o.title, box });
      }
    }
  }
  return out;
}
