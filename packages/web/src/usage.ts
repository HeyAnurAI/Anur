import {
  AWS_CONFIG,
  createAnalytics,
  createAwsService,
  createPostHogService,
  createReports,
  POSTHOG_CONFIG,
  type Analytics,
  type Reports,
} from "@anur/services";

declare const __ANUR_WEB_VERSION__: string | undefined;

/** This browser's anonymous Cognito id, for bug reports. */
const ID_KEY = "anur.usageIdentity";
/** This browser's usage id, when no one is signed in. */
const USAGE_KEY = "anur.usageId";
/**
 * Share Usage Data in the ⋯ menu: the hosted map shares unless this is "off";
 * a map on localhost (`dev`) shares only once this is "on", so dev runs send few events.
 */
const OFF_KEY = "anur.shareUsage";

const isLocal = () => ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private windows may refuse storage: events still go, under a new id each load.
  }
}

export const shareUsage = () => (isLocal() ? read(OFF_KEY) === "on" : read(OFF_KEY) !== "off");
export const setShareUsage = (on: boolean) => {
  write(OFF_KEY, isLocal() ? (on ? "on" : null) : on ? null : "off");
};

/** This browser's own id for usage events: the web map has no sign-in. */
async function usageId(): Promise<string> {
  // A browser that had a guest id keeps it, so its earlier events join up.
  let id = read(USAGE_KEY);
  if (!id) {
    id = read(ID_KEY) ?? crypto.randomUUID();
    write(USAGE_KEY, id);
  }
  return Promise.resolve(id);
}

// Usage events from the web map: localhost sends them as `dev`, the hosted map as `release`.
export function startWebUsage(): Analytics & { first: boolean; reports: Reports } {
  const first = read(ID_KEY) === null && read(USAGE_KEY) === null;
  const local = isLocal();
  const aws = createAwsService(AWS_CONFIG, {
    load: () => read(ID_KEY),
    save: (id) => {
      write(ID_KEY, id);
    },
  });
  const appVersion = typeof __ANUR_WEB_VERSION__ === "string" ? __ANUR_WEB_VERSION__ : "local";
  const analytics = createAnalytics({
    guest: createPostHogService({ config: POSTHOG_CONFIG, distinctId: usageId }),
    channel: local ? "dev" : "release",
    platform: "web",
    appVersion,
    enabled: shareUsage,
    log: (message) => {
      console.warn(message);
    },
  });
  const reports = createReports({
    aws,
    channel: local ? "dev" : "release",
    platform: "web",
    appVersion,
  });
  return { ...analytics, first, reports };
}
