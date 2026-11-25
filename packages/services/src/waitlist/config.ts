/**
 * Where the waitlist lives: the public API of HeyAnurAI/AnurService (`lambda/waitlist`), which
 * also serves admin.heyanur.ai, where a founder approves or denies. No call here is signed.
 */
export type WaitlistConfig = {
  /** The public API's root. */
  readonly apiUrl: string;
};

// The web map's Content Security Policy (packages/web/index.html) names this host, and that API
// allows the map's origin: change them together.
export const WAITLIST_CONFIG: WaitlistConfig = {
  apiUrl: "https://api.heyanur.ai/unauthenticated",
};
