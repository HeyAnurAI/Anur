/** What POST /events came back with; the guest service never throws. */
export type SendEventsResponse =
  | { kind: "accepted"; count: number }
  /** The server refused this batch as it is: sending it again won't help. */
  | { kind: "rejected"; status: number; error: string }
  /** It didn't get through, or the server failed: worth sending again later. */
  | { kind: "failed"; error: string };
