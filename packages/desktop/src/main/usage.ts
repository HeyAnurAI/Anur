import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AWS_CONFIG,
  createAnalytics,
  createAwsService,
  createPostHogService,
  createReports,
  POSTHOG_CONFIG,
  type Reports,
  type Track,
} from "@anur/services";
import { errorEvent, errorLimit } from "@anur/services/usage-events";
import { eventUsage, ipcUsage } from "./usage-events.ts";

/** What this install keeps, in app support: its guest id (reports), usage id and last version. */
type Kept = {
  identityId?: string | null;
  installId?: string;
  /** installId was settled: the guest id an install already had, so its earlier events join up. */
  idSettled?: boolean;
  lastVersion?: string;
};

export type Usage = {
  track: Track;
  /** An IPC call finished: count it if it's one of the events. */
  fromIpc(channel: string, request: unknown, response: unknown): void;
  /** Main pushed an event to a window: count it if it's one of the events. */
  fromEvent(event: string, payload: unknown): void;
  /** Sends what's queued; called on quit. */
  flush(): Promise<void>;
  /** Bug reports, through the same guest identity. */
  reports: Reports;
  /** Signs a live-events request with the same guest identity (LiveEvents). */
  signEvents: (body: string) => Promise<Record<string, string>>;
};

// Usage events from the Mac app: Anur Dev sends them as `dev`, the released app as `release`.
export function startUsage(o: {
  appSupport: string;
  version: string;
  release: boolean;
  /** Settings → General → Share usage data; bug reports go regardless, as the person sends them. */
  enabled: () => boolean;
  /** The name the person goes by in Anur, sent with each batch. */
  personName: () => Promise<string>;
  log: (message: string) => void;
}): Usage {
  const file = path.join(o.appSupport, "usage.json");
  let kept: Kept = {};
  try {
    kept = JSON.parse(readFileSync(file, "utf8")) as Kept;
  } catch {
    // None yet: a first launch, or the file was removed.
  }
  const save = () => void writeFile(file, JSON.stringify(kept)).catch(() => undefined);
  const aws = createAwsService(AWS_CONFIG, {
    load: () => (typeof kept.identityId === "string" ? kept.identityId : null),
    save: (identityId) => {
      kept = { ...kept, identityId };
      save();
    },
  });
  const first = !kept.identityId && !kept.installId;
  if (!kept.idSettled) {
    kept = {
      ...kept,
      installId: kept.identityId ?? kept.installId ?? crypto.randomUUID(),
      idSettled: true,
    };
    save();
  }
  const installId = kept.installId;
  const analytics = createAnalytics({
    guest: createPostHogService({
      config: POSTHOG_CONFIG,
      distinctId: () => installId ?? "unknown",
    }),
    channel: o.release ? "release" : "dev",
    platform: "desktop",
    appVersion: o.version,
    enabled: o.enabled,
    personName: o.personName,
    log: o.log,
  });
  const fromEvents = eventUsage();
  // Errors nothing caught in main go to PostHog's error tracking too (log.ts still writes them).
  const allow = errorLimit();
  const reportError = (e: unknown) => {
    const event = errorEvent(e, "main");
    if (allow(event)) analytics.track("$exception", event);
  };
  process.on("uncaughtException", reportError);
  process.on("unhandledRejection", reportError);

  analytics.track("app.opened", { first });
  if (kept.lastVersion && kept.lastVersion !== o.version)
    analytics.track("app.updated", { from: kept.lastVersion });
  if (kept.lastVersion !== o.version) {
    kept = { ...kept, lastVersion: o.version };
    save();
  }

  return {
    track: (name, props) => {
      analytics.track(name, props);
    },
    fromIpc(channel, request, response) {
      if (channel === "thread:stop") {
        const thread = (request as { thread?: unknown } | null)?.thread;
        if (typeof thread === "string") fromEvents.stop(thread);
      }
      const t = ipcUsage(channel, request, response);
      if (t) analytics.track(t.name, t.props);
    },
    fromEvent(event, payload) {
      const t = fromEvents(event, payload);
      for (const e of Array.isArray(t) ? t : t ? [t] : []) analytics.track(e.name, e.props);
    },
    flush: () => analytics.flush(),
    signEvents: (body) => aws.signEvents(body),
    reports: createReports({
      aws,
      channel: o.release ? "release" : "dev",
      platform: "desktop",
      appVersion: o.version,
      // Kept on the report's row (AnurService #28), beside the system in its bundle.
      os:
        process.platform === "win32"
          ? "windows"
          : process.platform === "darwin"
            ? "mac"
            : undefined,
    }),
  };
}
