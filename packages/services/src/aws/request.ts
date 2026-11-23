/** A call to one of the backend's APIs, signed with the guest credentials. */
export type SignedRequest = {
  method: "GET" | "POST";
  /** From the API's root, such as `/events`. */
  path: string;
  /** JSON, for a POST. */
  body?: string;
  /** Lets the call finish after the page goes, for the last batch on close. */
  keepalive?: boolean;
};
