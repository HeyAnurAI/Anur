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
import { SIGN_IN_CONFIG, signedIn, storeIn } from "./sign-in.ts";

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

/** Whoever is signed in to the map, their token renewed if close to expiring: events name them. */
async function signedInLogin() {
  const now = await signedIn({
    config: SIGN_IN_CONFIG,
    url: new URL(location.origin),
    store: storeIn(() => localStorage),
    pending: storeIn(() => sessionStorage),
    now: Date.now(),
    fetch: (...a) => fetch(...a),
    clearAddress: () => undefined,
  });
  return now.kind === "in"
    ? { provider: SIGN_IN_CONFIG.provider, idToken: now.tokens.idToken }
    : null;
}

/** The signed-in person's id from their sign-in token, else this browser's own. */
async function usageId(): Promise<string> {
  const login = await signedInLogin().catch(() => null);
  const sub = login ? claimOf(login.idToken, "sub") : null;
  if (sub) return sub;
  // A browser that had a guest id keeps it, so its earlier events join up.
  let id = read(USAGE_KEY);
  if (!id) {
    id = read(ID_KEY) ?? crypto.randomUUID();
    write(USAGE_KEY, id);
  }
  return id;
}

/** A claim from a sign-in token, such as `sub` or `name`; null when it has none. */
export function claimOf(idToken: string, claim: "sub" | "name"): string | null {
  try {
    const part = idToken.split(".")[1] ?? "";
    const bytes = Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0),
    );
    const value = (JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>)[claim];
    return typeof value === "string" && value ? value : null;
  } catch {
    return null;
  }
}

/** The signed-in person's name, for usage events as the Mac app sends it. */
async function personName(): Promise<string | null> {
  const login = await signedInLogin().catch(() => null);
  return login ? claimOf(login.idToken, "name") : null;
}

// Usage events from the web map: localhost sends them as `dev`, the hosted map as `release`.
export function startWebUsage(): Analytics & { first: boolean; reports: Reports } {
  const first = read(ID_KEY) === null && read(USAGE_KEY) === null;
  const local = isLocal();
  const aws = createAwsService(
    AWS_CONFIG,
    {
      load: () => read(ID_KEY),
      save: (id) => {
        write(ID_KEY, id);
      },
    },
    { signedIn: signedInLogin },
  );
  const appVersion = typeof __ANUR_WEB_VERSION__ === "string" ? __ANUR_WEB_VERSION__ : "local";
  const analytics = createAnalytics({
    guest: createPostHogService({ config: POSTHOG_CONFIG, distinctId: usageId }),
    channel: local ? "dev" : "release",
    platform: "web",
    appVersion,
    enabled: shareUsage,
    personName,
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
