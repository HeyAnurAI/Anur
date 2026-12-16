import type { Channel, Platform, UsageEvent } from "./model.ts";

/** A batch of 1 to 25 events from one app version, platform and channel. */
export type SendEventsRequest = {
  channel: Channel;
  platform: Platform;
  appVersion: string;
  events: UsageEvent[];
};

/** The most events one request may carry. */
export const MAX_EVENTS_PER_REQUEST = 25;
