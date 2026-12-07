import type { Channel, Platform, UsageEvent } from "./model.ts";

/** POST /events: 1 to 25 events from one app version, platform and channel. */
export type SendEventsRequest = {
  channel: Channel;
  platform: Platform;
  appVersion: string;
  /** The name the Mac app knows the person by, 1 to 100 characters; the web leaves it out. */
  personName?: string;
  events: UsageEvent[];
};

/** The most events one request may carry; the server writes them in one batch. */
export const MAX_EVENTS_PER_REQUEST = 25;
