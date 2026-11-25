import type { WaitlistConfig } from "./config.ts";
import type { CheckLinkRequest, JoinWaitlistRequest } from "./request.ts";
import type { CheckLinkResponse, JoinWaitlistResponse } from "./response.ts";

/** What marks a signup as made on the map page; the backend sends the map's own emails for it. */
const SOURCE = "web-map";

export type WaitlistService = {
  join(request: JoinWaitlistRequest): Promise<JoinWaitlistResponse>;
  checkLink(request: CheckLinkRequest): Promise<CheckLinkResponse>;
};

// The waitlist for the map on the web: join it, and ask whether a person's link still stands.
export function createWaitlistService(
  config: WaitlistConfig,
  deps: { fetch?: typeof fetch } = {},
): WaitlistService {
  const fetchFn = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  async function post(path: string, body: unknown) {
    try {
      const res = await fetchFn(config.apiUrl.replace(/\/$/, "") + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      return { status: res.status, body: parse(await res.text()) };
    } catch (e) {
      return { status: 0, body: { error: e instanceof Error ? e.message : String(e) } };
    }
  }

  return {
    async join(request) {
      const res = await post("/waitlist", { email: request.email.trim(), source: SOURCE });
      if (res.status === 200 && res.body.joined === true) return { kind: "joined" };
      const error =
        typeof res.body.error === "string" ? res.body.error : `HTTP ${String(res.status)}`;
      return res.status === 400 ? { kind: "rejected", error } : { kind: "failed", error };
    },
    async checkLink(request) {
      const res = await post("/waitlist/access", { token: request.token });
      if (res.status === 200 && typeof res.body.allowed === "boolean")
        return res.body.allowed ? { kind: "allowed" } : { kind: "refused" };
      const error =
        typeof res.body.error === "string" ? res.body.error : `HTTP ${String(res.status)}`;
      return { kind: "failed", error };
    },
  };
}

function parse(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
