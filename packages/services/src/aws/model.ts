/** Short-lived AWS credentials for a Cognito guest identity. */
export type GuestCredentials = {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  /** When they stop working, in ms since the epoch. */
  expiresAt: number;
};

/**
 * Where an install keeps its Cognito identity id, so it stays one anonymous
 * person across launches: a file on the Mac, localStorage on the web.
 */
export type IdentityStore = {
  load(): string | null;
  save(identityId: string | null): void;
};
