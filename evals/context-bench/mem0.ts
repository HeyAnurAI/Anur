/**
 * Mem0's hosted memory (https://docs.mem0.ai/api-reference), as the memory
 * layer the benchmark compares against. Its v3 add is add-only: a correction
 * is stored beside what it corrects, never in place of it.
 */
const BASE = "https://api.mem0.ai";

export type Memory = { memory: string; score?: number; created_at?: string };
export type Message = { role: "user" | "assistant"; content: string };

export function mem0(key: string) {
  const call = async (method: "GET" | "POST", route: string, body?: unknown) => {
    const res = await fetch(`${BASE}${route}`, {
      method,
      headers: {
        Authorization: `Token ${key}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!res.ok) throw new Error(`Mem0 ${route}: ${String(res.status)} ${await res.text()}`);
    return (await res.json()) as unknown;
  };
  return {
    /**
     * Store one turn for `user`, and wait up to five minutes until Mem0 has
     * extracted its memories: it slows down for minutes at a time (2026-12-04).
     * Only a store Mem0 reports as failed is sent again, twice at most, so a
     * slow one is never stored twice. Returns each try's event ID and status.
     */
    async add(user: string, content: string): Promise<{ event: string; status: string }[]> {
      return this.addMessages(user, [{ role: "user", content }]);
    },
    /** As `add`, for several turns at once, dated `timestamp` (Unix seconds) when given. */
    async addMessages(
      user: string,
      messages: readonly Message[],
      timestamp?: number,
    ): Promise<{ event: string; status: string }[]> {
      const tries: { event: string; status: string }[] = [];
      for (let attempt = 1; attempt <= 3; attempt++) {
        const r = (await call("POST", "/v3/memories/add/", {
          messages,
          user_id: user,
          ...(timestamp === undefined ? {} : { timestamp }),
        })) as { event_id?: string; status?: string };
        if (!r.event_id) return [...tries, { event: "", status: r.status ?? "none" }];
        // PENDING, then RUNNING while Mem0 works; only SUCCEEDED or FAILED ends it.
        let status = "PENDING";
        for (let i = 0; i < 150 && status !== "SUCCEEDED" && status !== "FAILED"; i++) {
          await new Promise((d) => setTimeout(d, 2000));
          const e = (await call("GET", `/v1/event/${r.event_id}/`)) as { status?: string };
          status = e.status ?? "PENDING";
        }
        tries.push({ event: r.event_id, status });
        if (status === "SUCCEEDED") return tries;
        if (status !== "FAILED") break;
      }
      throw Object.assign(
        new Error(`Mem0 couldn't store: ${(messages[0]?.content ?? "").slice(0, 60)}`),
        { tries },
      );
    },
    /** The memories Mem0 finds for `query`, best first. */
    async search(user: string, query: string, topK = 10): Promise<Memory[]> {
      const r = (await call("POST", "/v3/memories/search/", {
        query,
        filters: { user_id: user },
        top_k: topK,
      })) as { results?: Memory[] } | Memory[];
      return Array.isArray(r) ? r : (r.results ?? []);
    },
  };
}
