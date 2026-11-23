/** What a signed call came back with; never thrown. */
export type SignedResponse =
  | { kind: "answered"; status: number; body: string }
  /** No answer: offline, no credentials, or the network failed. */
  | { kind: "unreachable"; error: string };
