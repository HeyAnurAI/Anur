/** Anur Dev and localhost send `dev`; the released app and the hosted map send `release`. */
export type Channel = "dev" | "release";

export type Platform = "web" | "desktop";

/** A prop is a short label, a count or a yes/no: never text a person wrote, a name or a path. */
export type PropValue = string | number | boolean;

/** One thing a person did, as the guest API stores it. */
export type UsageEvent = {
  /** Lowercase, dotted: `map.edited`. */
  name: string;
  /** When it happened, ISO 8601. */
  time: string;
  /** One run of the app or one page load. */
  sessionId: string;
  props?: Record<string, PropValue>;
};
