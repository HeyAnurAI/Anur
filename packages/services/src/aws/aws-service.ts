import { Sha256 } from "@aws-crypto/sha256-js";
import {
  CognitoIdentityClient,
  GetCredentialsForIdentityCommand,
  GetIdCommand,
} from "@aws-sdk/client-cognito-identity";
import { SignatureV4 } from "@smithy/signature-v4";
import type { AwsConfig } from "./config.ts";
import type { GuestCredentials, IdentityStore } from "./model.ts";
import type { SignedRequest } from "./request.ts";
import type { SignedResponse } from "./response.ts";

/** Credentials are fetched again this long before they expire. */
const REFRESH_MS = 5 * 60_000;

export type AwsService = {
  /** This install's Cognito identity id, made on first use. */
  identityId(): Promise<string>;
  /** Signs the request with guest credentials and sends it to the guest API. */
  send(request: SignedRequest): Promise<SignedResponse>;
};

export type AwsDeps = {
  cognito?: Pick<CognitoIdentityClient, "send">;
  fetch?: typeof fetch;
  now?: () => number;
};

// The AWS layer: Cognito guest credentials, kept and refreshed, and SigV4 signing.
export function createAwsService(
  config: AwsConfig,
  store: IdentityStore,
  deps: AwsDeps = {},
): AwsService {
  const cognito = deps.cognito ?? new CognitoIdentityClient({ region: config.region });
  const fetchFn = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = deps.now ?? Date.now;
  let id: string | null = null;
  let creds: GuestCredentials | null = null;
  let pending: Promise<GuestCredentials> | null = null;

  async function identityId(): Promise<string> {
    id ??= store.load();
    if (id) return id;
    const made = await cognito.send(new GetIdCommand({ IdentityPoolId: config.identityPoolId }));
    if (!made.IdentityId) throw new Error("Cognito gave no identity id");
    id = made.IdentityId;
    store.save(id);
    return id;
  }

  async function fetchCredentials(retried = false): Promise<GuestCredentials> {
    try {
      const got = await cognito.send(
        new GetCredentialsForIdentityCommand({ IdentityId: await identityId() }),
      );
      const c = got.Credentials;
      if (!c?.AccessKeyId || !c.SecretKey || !c.SessionToken || !c.Expiration)
        throw new Error("Cognito gave incomplete credentials");
      return {
        accessKeyId: c.AccessKeyId,
        secretAccessKey: c.SecretKey,
        sessionToken: c.SessionToken,
        expiresAt: c.Expiration.getTime(),
      };
    } catch (e) {
      // A kept id the pool no longer knows: start again with a new one, once.
      const name = (e as { name?: string }).name;
      if (!retried && (name === "ResourceNotFoundException" || name === "NotAuthorizedException")) {
        id = null;
        store.save(null);
        return fetchCredentials(true);
      }
      throw e;
    }
  }

  async function credentials(): Promise<GuestCredentials> {
    if (creds && creds.expiresAt - now() > REFRESH_MS) return creds;
    pending ??= fetchCredentials()
      .then((c) => (creds = c))
      .finally(() => {
        pending = null;
      });
    return pending;
  }

  async function send(request: SignedRequest): Promise<SignedResponse> {
    try {
      const c = await credentials();
      const url = new URL(config.guestApiUrl.replace(/\/$/, "") + request.path);
      const signer = new SignatureV4({
        service: "execute-api",
        region: config.region,
        credentials: {
          accessKeyId: c.accessKeyId,
          secretAccessKey: c.secretAccessKey,
          sessionToken: c.sessionToken,
        },
        sha256: Sha256,
      });
      const signed = await signer.sign({
        method: request.method,
        protocol: url.protocol,
        hostname: url.hostname,
        path: url.pathname,
        headers: { host: url.hostname, "content-type": "application/json" },
        ...(request.body === undefined ? {} : { body: request.body }),
      });
      // fetch sets Host itself, and browsers refuse it.
      const { host: _host, ...headers } = signed.headers;
      const res = await fetchFn(url, {
        method: request.method,
        headers,
        ...(request.body === undefined ? {} : { body: request.body }),
        ...(request.keepalive ? { keepalive: true } : {}),
      });
      return { kind: "answered", status: res.status, body: await res.text() };
    } catch (e) {
      return { kind: "unreachable", error: e instanceof Error ? e.message : String(e) };
    }
  }

  return { identityId, send };
}
