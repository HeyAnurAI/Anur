/**
 * Mem0's hosted memory (https://docs.mem0.ai/api-reference), as the memory
 * layer the benchmark compares against. Its v3 add is add-only: a correction
 * is stored beside what it corrects, never in place of it.
 */
const BASE = "https://api.mem0.ai";

export type Memory = { memory: string; score?: number };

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
     * Store one turn for `user`, and wait until Mem0 has extracted its
     * memories; a store Mem0 fails is tried twice more. Returns the tries it took.
     */
    async add(user: string, content: string): Promise<number> {
      for (let attempt = 1; attempt <= 3; attempt++) {
        const r = (await call("POST", "/v3/memories/add/", {
          messages: [{ role: "user", content }],
          user_id: user,
        })) as { event_id?: string; status?: string };
        if (!r.event_id) return attempt;
        for (let i = 0; i < 60; i++) {
          await new Promise((d) => setTimeout(d, 1000));
          const e = (await call("GET", `/v1/event/${r.event_id}/`)) as { status?: string };
          if (e.status === "SUCCEEDED") return attempt;
          if (e.status === "FAILED") break;
        }
      }
      throw new Error(`Mem0 couldn't store, three times: ${content.slice(0, 60)}`);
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
