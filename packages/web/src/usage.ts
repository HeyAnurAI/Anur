import {
  AWS_CONFIG,
  createAnalytics,
  createAwsService,
  createGuestService,
  createReports,
  type Analytics,
  type Reports,
} from "@anur/services";
import { SIGN_IN_CONFIG, signedIn, storeIn } from "./sign-in.ts";

declare const __ANUR_WEB_VERSION__: string | undefined;

/** This browser's anonymous Cognito id. */
const ID_KEY = "anur.usageIdentity";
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

// Usage events from the web map: localhost sends them as `dev`, the hosted map as `release`.
export function startWebUsage(): Analytics & { first: boolean; reports: Reports } {
  const first = read(ID_KEY) === null;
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
    guest: createGuestService(aws),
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
