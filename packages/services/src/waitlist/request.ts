/** Asking for a spot on the map. */
export type JoinWaitlistRequest = {
  email: string;
};

/** Asking whether a person's link still lets them in. */
export type CheckLinkRequest = {
  /** The link's token, as the approval email carried it. */
  token: string;
};
