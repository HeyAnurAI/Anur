import {
  sectionCount,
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
  return (event: string, payload: unknown, now = Date.now()): Tracked | Tracked[] | null => {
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
    if (event === "thread:event" && ok(payload, "kind", "thread")) {
      const thread = field(payload, "thread");
      const id = field(thread, "id");
      if (typeof id !== "string") return null;
      if (field(thread, "busy") === true) {
        const since = field(thread, "busySince");
        busySince.set(id, typeof since === "number" ? since : now);
        return null;
      }
      const since = busySince.get(id);
      if (since === undefined) return null;
      busySince.delete(id);
      const first = firstWords.get(id);
      firstWords.delete(id);
      const ms = Math.max(0, now - since);
      return [
        { name: "thread.replied", props: { ok: true, ms } },
        {
          name: "perf.turn",
          props: {
            ms,
            ...(first !== undefined ? { first_ms: Math.max(0, first - since) } : {}),
            ...turnLabels(thread),
          },
        },
      ];
    }
    if (event === "app:notice") return { name: "notice.shown", props: { where: "app" } };
    return null;
  };
}
