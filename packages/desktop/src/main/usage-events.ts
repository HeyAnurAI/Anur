import {
  sectionCount,
  toolClock,
  turnLabels,
  type UsageEventName,
  type UsageEvents,
} from "@anur/services/usage-events";

export { turnLabels };

export type Tracked = { [N in UsageEventName]: { name: N; props: UsageEvents[N] } }[UsageEventName];

const ok = (r: unknown, key: string, ...values: unknown[]) =>
  typeof r === "object" && r !== null && values.includes((r as Record<string, unknown>)[key]);
const field = (r: unknown, key: string): unknown =>
  typeof r === "object" && r !== null ? (r as Record<string, unknown>)[key] : undefined;

/** The usage event an IPC call makes, read from its request and response: labels only. */
export function ipcUsage(channel: string, request: unknown, response: unknown): Tracked | null {
  switch (channel) {
    case "doc:open":
      return ok(response, "kind", "doc")
        ? {
            name: "doc.opened",
            props: { source: "file", sections: sectionCount(String(field(response, "text"))) },
          }
        : null;
    case "doc:create":
      return ok(response, "kind", "created")
        ? { name: "doc.opened", props: { source: "new", sections: "1-5" } }
        : null;
    case "thread:start": {
      if (!ok(response, "kind", "started")) return null;
      const purpose = field(request, "purpose");
      return {
        name: "thread.started",
        props: { purpose: purpose === "build" || purpose === "check" ? purpose : "ask" },
      };
    }
    case "thread:use-option":
      return ok(response, "ok", true) ? { name: "choice.acted", props: { act: "use" } } : null;
    case "thread:use-all":
      return { name: "choice.acted", props: { act: "use_all" } };
    case "thread:explore-option":
      return ok(response, "kind", "started")
        ? { name: "choice.acted", props: { act: "explore" } }
        : null;
    case "thread:skip-option":
      return ok(response, "ok", true)
        ? { name: "choice.acted", props: { act: field(request, "skip") ? "skip" : "unskip" } }
        : null;
    case "preview:apply":
      return ok(response, "kind", "ok") ? { name: "choice.acted", props: { act: "apply" } } : null;
    case "thread:stop":
      return { name: "work.acted", props: { act: "stop" } };
    case "link:open":
      return ok(response, "tab", true) ? { name: "web_tab.opened", props: { from: "link" } } : null;
    case "web:bring-in": {
      const sites = field(response, "sites");
      return ok(response, "kind", "done") && typeof sites === "number"
        ? { name: "web_tab.signins_brought", props: { sites } }
        : null;
    }
    case "web:sign-out":
      return { name: "web_tab.signed_out", props: { all: field(request, "site") === undefined } };
    case "thread:permission":
      return {
        name: "work.acted",
        props: { act: field(request, "option") === null ? "decline" : "approve" },
      };
    default:
      return null;
  }
}

/**
 * Events main pushes to windows, read for usage: an agent's sign-in, a thread's
 * turn ending, a notice. Main sends each to every window, so this keeps what it
 * has seen and counts each change once.
 */
export function eventUsage() {
  const signedIn = new Map<string, boolean>();
  const busySince = new Map<string, number>();
  const firstWords = new Map<string, number>();
  /** The thread's tokens when its turn began: the turn's own are what it adds. */
  const tokensAt = new Map<string, { used: number; cached: number; context?: number }>();
  const clocks = new Map<string, ReturnType<typeof toolClock>>();
  const stopped = new Set<string>();
  const read = (event: string, payload: unknown, now = Date.now()): Tracked | Tracked[] | null => {
    if (event === "agent:auth") {
      const agent = field(payload, "agent");
      const state = field(field(payload, "auth"), "state");
      if (typeof agent !== "string" || state === "unknown") return null;
      const on = state === "authenticated";
      if (signedIn.get(agent) === on) return null;
      signedIn.set(agent, on);
      return { name: "agent.connected", props: { agent, ok: on } };
    }
    if (event === "thread:event" && ok(payload, "kind", "text")) {
      const id = field(payload, "thread");
      if (typeof id === "string" && busySince.has(id) && !firstWords.has(id))
        firstWords.set(id, now);
      return null;
    }
    if (event === "thread:event" && ok(payload, "kind", "tool")) {
      const clock = clocks.get(String(field(payload, "thread")));
      const use = String(field(payload, "toolUse"));
      const status = field(payload, "status");
      if (clock && (status === "completed" || status === "failed")) clock.end(use, now);
      else clock?.start(use, now);
      return null;
    }
    if (event === "thread:event" && ok(payload, "kind", "thread")) {
      const thread = field(payload, "thread");
      const id = field(thread, "id");
      if (typeof id !== "string") return null;
      if (field(thread, "busy") === true) {
        // A running thread is sent again with every change: only its first view starts the turn.
        if (busySince.has(id)) return null;
        const since = field(thread, "busySince");
        const at = typeof since === "number" ? since : now;
        busySince.set(id, at);
        tokensAt.set(id, tokensIn(thread));
        clocks.set(id, toolClock(at));
        stopped.delete(id);
        return null;
      }
      const since = busySince.get(id);
      if (since === undefined) return null;
      busySince.delete(id);
      const first = firstWords.get(id);
      firstWords.delete(id);
      const ms = Math.max(0, now - since);
      const items = field(thread, "items");
      const last: unknown = Array.isArray(items) ? items.at(-1) : undefined;
      const outcome = stopped.delete(id) ? "stopped" : ok(last, "kind", "error") ? "error" : "done";
      const before = tokensAt.get(id) ?? { used: 0, cached: 0 };
      tokensAt.delete(id);
      const after = tokensIn(thread);
      const context = field(field(thread, "tokens"), "context");
      const clock = clocks.get(id);
      clocks.delete(id);
      const tools = clock?.read(now);
      const tokens =
        after.used > before.used
          ? {
              tokens: after.used - before.used,
              cached_tokens: Math.max(0, after.cached - before.cached),
              ...(typeof context === "number" ? { context_tokens: context } : {}),
            }
          : {};
      return [
        { name: "thread.replied", props: { ok: outcome === "done", ms } },
        {
          name: "perf.turn",
          props: {
            ms,
            outcome,
            ...(tools ? { ...tools, think_ms: Math.max(0, ms - tools.tool_ms) } : {}),
            ...(before.context !== undefined ? { context_start_tokens: before.context } : {}),
            ...(first !== undefined ? { first_ms: Math.max(0, first - since) } : {}),
            ...tokens,
            ...turnLabels(thread),
          },
        },
      ];
    }
    if (event === "web:open") return { name: "web_tab.opened", props: { from: "site" } };
    if (event === "app:notice") return { name: "notice.shown", props: { where: "app" } };
    return null;
  };
  /** The person stopped a thread's turn: it ends as stopped, not done. */
  const stop = (thread: string) => {
    if (busySince.has(thread)) stopped.add(thread);
  };
  return Object.assign(read, { stop });
}

/** A thread view's tokens so far: all it has used, and of those, read from the cache. */
function tokensIn(thread: unknown): { used: number; cached: number; context?: number } {
  const t = field(thread, "tokens");
  const used = field(t, "used");
  const cached = field(t, "cached");
  const context = field(t, "context");
  return {
    used: typeof used === "number" ? used : 0,
    cached: typeof cached === "number" ? cached : 0,
    ...(typeof context === "number" ? { context } : {}),
  };
}
