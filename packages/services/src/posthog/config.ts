/** Anur's PostHog project (US). The key only sends events, so it ships in the apps. */
export const POSTHOG_CONFIG = {
  host: "https://us.i.posthog.com",
  key: "phc_AkyN9vYJCgn5sRozpYbCyk9nNMus3vCpjwEouL34MHTz",
} as const;

export type PostHogConfig = { host: string; key: string };
