/** What joining came back with; the waitlist service never throws. */
export type JoinWaitlistResponse =
  /** On the list. Joining twice reads the same, so nobody learns who is on it. */
  | { kind: "joined" }
  /** The server refused this email as it is. */
  | { kind: "rejected"; error: string }
  /** It didn't get through, or the server failed: worth trying again. */
  | { kind: "failed"; error: string };

/** What a link check came back with. */
export type CheckLinkResponse =
  | { kind: "allowed" }
  /** Not approved, taken back, or replaced by a newer link. */
  | { kind: "refused" }
  /** No answer: nothing is known about the link. */
  | { kind: "failed"; error: string };
