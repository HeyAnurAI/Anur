import type { AwsService } from "../aws/aws-service.ts";
import { MAX_EVENTS_PER_REQUEST, type SendEventsRequest } from "./request.ts";
import type { SendEventsResponse } from "./response.ts";

export type GuestService = {
  sendEvents(
    request: SendEventsRequest,
    options?: { keepalive?: boolean },
  ): Promise<SendEventsResponse>;
};

// The guest API: routes a signed-out install may call, signed with its guest credentials.
export function createGuestService(aws: AwsService): GuestService {
  return {
    async sendEvents(request, options = {}) {
      if (request.events.length === 0 || request.events.length > MAX_EVENTS_PER_REQUEST)
        return { kind: "rejected", status: 0, error: "A batch holds 1 to 25 events." };
      const res = await aws.send({
        method: "POST",
        path: "/events",
        body: JSON.stringify(request),
        ...(options.keepalive ? { keepalive: true } : {}),
      });
      if (res.kind === "unreachable") return { kind: "failed", error: res.error };
      if (res.status === 202) {
        const count = (JSON.parse(res.body) as { accepted?: unknown }).accepted;
        return { kind: "accepted", count: typeof count === "number" ? count : 0 };
      }
      const error = errorOf(res.body) ?? `HTTP ${String(res.status)}`;
      // Throttled, expired or a server fault: try again later. Anything else: this batch is wrong.
      return res.status === 429 || res.status === 403 || res.status >= 500
        ? { kind: "failed", error }
        : { kind: "rejected", status: res.status, error };
    },
  };
}

function errorOf(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { error?: unknown; message?: unknown; issues?: unknown };
    const head = parsed.error ?? parsed.message;
    if (typeof head !== "string") return null;
    return Array.isArray(parsed.issues) ? `${head} ${parsed.issues.join("; ")}` : head;
  } catch {
    return null;
  }
}
