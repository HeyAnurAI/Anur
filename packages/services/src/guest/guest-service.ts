import type { SendEventsRequest } from "./request.ts";
import type { SendEventsResponse } from "./response.ts";

/** Where a batch of usage events goes: PostHog (`createPostHogService`). */
export type GuestService = {
  sendEvents(
    request: SendEventsRequest,
    options?: { keepalive?: boolean },
  ): Promise<SendEventsResponse>;
};
