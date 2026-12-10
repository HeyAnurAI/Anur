import type { GuestService } from "../guest/guest-service.ts";
import type { PostHogConfig } from "./config.ts";

export type PostHogOptions = {
  config: PostHogConfig;
  /** Who the events are about: the signed-in person, else this install or browser. */
  distinctId: () => Promise<string> | string;
  fetch?: typeof fetch;
};

// Sends usage batches straight to PostHog's batch endpoint, in the guest service's shape.
export function createPostHogService(o: PostHogOptions): GuestService {
  const send = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  return {
    async sendEvents(request, options = {}) {
      if (request.events.length === 0)
        return { kind: "rejected", status: 0, error: "A batch holds at least one event." };
      let distinctId: string;
      try {
        distinctId = await o.distinctId();
      } catch (e) {
        return { kind: "failed", error: String(e) };
      }
      const batch = request.events.map((e) => ({
        event: e.name,
        timestamp: e.time,
        properties: {
          distinct_id: distinctId,
          ...e.props,
          session: e.sessionId,
          channel: request.channel,
          platform: request.platform,
          app_version: request.appVersion,
          $lib: "anur",
          ...(request.personName ? { $set: { name: request.personName } } : {}),
        },
      }));
      try {
        const res = await send(`${o.config.host}/batch/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ api_key: o.config.key, batch }),
          ...(options.keepalive ? { keepalive: true } : {}),
        });
        if (res.ok) return { kind: "accepted", count: batch.length };
        const error = `HTTP ${String(res.status)}`;
        return res.status === 429 || res.status >= 500
          ? { kind: "failed", error }
          : { kind: "rejected", status: res.status, error };
      } catch (e) {
        return { kind: "failed", error: String(e) };
      }
    },
  };
}
