import type { GuestService } from "../guest/guest-service.ts";
import type { Channel, Platform, UsageEvent } from "../guest/model.ts";
import { MAX_EVENTS_PER_REQUEST } from "../guest/request.ts";
import { isPerfEvent, type UsageEventName, type UsageEvents } from "./events.ts";

/** Events wait this long for more before they go, so a burst is one call. */
const BATCH_MS = 30_000;
/** Kept while offline; the oldest go first past this. */
const MAX_QUEUED = 500;

export type Analytics = {
  track<N extends UsageEventName>(name: N, props: UsageEvents[N]): void;
  /** Sends what's queued now; `keepalive` for the last batch as the app or page closes. */
  flush(options?: { keepalive?: boolean }): Promise<void>;
  /** Stops the timer; what's queued stays until the next flush. */
  stop(): void;
};

export type AnalyticsOptions = {
  guest: GuestService;
  channel: Channel;
  platform: Platform;
  appVersion: string;
  /** The person's "Share usage data", on unless they turn it off; read on every event. Perf events go regardless. */
  enabled?: () => boolean;
  /** The person's name, read for each send; the web leaves it out, as its sign-in names them. */
  personName?: () => Promise<string | null> | string | null;
  now?: () => number;
  sessionId?: string;
  /** Says why a batch was refused; the batch is dropped. */
  log?: (message: string) => void;
};

// Queues events and sends them in batches through the guest API.
export function createAnalytics(o: AnalyticsOptions): Analytics {
  const now = o.now ?? Date.now;
  const enabled = o.enabled ?? (() => true);
  const sessionId = o.sessionId ?? crypto.randomUUID();
  const queue: UsageEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let sending: Promise<void> | null = null;

  const schedule = () => {
    timer ??= setTimeout(() => {
      timer = null;
      void flush();
    }, BATCH_MS);
  };

  // The server takes 1 to 100 characters; past that the whole batch would be refused.
  async function nameNow(): Promise<string | undefined> {
    const name = await Promise.resolve(o.personName?.()).catch(() => null);
    return name?.trim().slice(0, 100) || undefined;
  }

  async function sendAll(keepalive: boolean) {
    while (queue.length > 0) {
      const sharing = enabled();
      // Turned off since these were queued: only perf events still go.
      if (!sharing) {
        const perf = queue.filter((e) => isPerfEvent(e.name));
        queue.length = 0;
        queue.push(...perf);
        if (queue.length === 0) return;
      }
      const name = sharing ? await nameNow() : undefined;
      const events = queue.splice(0, MAX_EVENTS_PER_REQUEST);
      const res = await o.guest.sendEvents(
        {
          channel: o.channel,
          platform: o.platform,
          appVersion: o.appVersion,
          ...(name && { personName: name }),
          events,
        },
        { keepalive },
      );
      if (res.kind === "failed") {
        queue.unshift(...events);
        schedule();
        return;
      }
      if (res.kind === "rejected") o.log?.(`usage events refused: ${res.error}`);
    }
  }

  function flush(options: { keepalive?: boolean } = {}): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    sending ??= sendAll(options.keepalive ?? false).finally(() => {
      sending = null;
    });
    return sending;
  }

  return {
    track(name, props) {
      if (!isPerfEvent(name) && !enabled()) return;
      const clean = Object.fromEntries(
        Object.entries(props as Record<string, unknown>).filter(([, v]) => v !== undefined),
      ) as UsageEvent["props"];
      queue.push({
        name,
        time: new Date(now()).toISOString(),
        sessionId,
        ...(clean && Object.keys(clean).length > 0 ? { props: clean } : {}),
      });
      if (queue.length > MAX_QUEUED) queue.splice(0, queue.length - MAX_QUEUED);
      if (queue.length >= MAX_EVENTS_PER_REQUEST) void flush();
      else schedule();
    },
    flush,
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
