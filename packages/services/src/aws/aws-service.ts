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
  /**
   * The headers that sign one AppSync Events request (POST /event on its HTTP host, with
   * this body), as its realtime socket takes them to connect and subscribe.
   */
  signEvents(body: string): Promise<Record<string, string>>;
};

/** Someone signed in to Anur's user pool: its provider name and their current ID token. */
export type SignedInLogin = { provider: string; idToken: string };

export type AwsDeps = {
  cognito?: Pick<CognitoIdentityClient, "send">;
  /** Who is signed in now, if anyone: their calls are signed as them, so AWS names them. */
  signedIn?: () => Promise<SignedInLogin | null>;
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
  let mine: (GuestCredentials & { provider: string }) | null = null;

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

  /** A signed-in person's own identity and credentials, from their ID token. */
  async function signedInCredentials(login: SignedInLogin): Promise<GuestCredentials> {
    if (mine?.provider === login.provider && mine.expiresAt - now() > REFRESH_MS) return mine;
    const logins = { [login.provider]: login.idToken };
    const made = await cognito.send(
      new GetIdCommand({ IdentityPoolId: config.identityPoolId, Logins: logins }),
    );
    if (!made.IdentityId) throw new Error("Cognito gave no identity id");
    const got = await cognito.send(
      new GetCredentialsForIdentityCommand({ IdentityId: made.IdentityId, Logins: logins }),
    );
    const c = got.Credentials;
    if (!c?.AccessKeyId || !c.SecretKey || !c.SessionToken || !c.Expiration)
      throw new Error("Cognito gave incomplete credentials");
    mine = {
      provider: login.provider,
      accessKeyId: c.AccessKeyId,
      secretAccessKey: c.SecretKey,
      sessionToken: c.SessionToken,
      expiresAt: c.Expiration.getTime(),
    };
    return mine;
  }

  async function credentials(): Promise<GuestCredentials> {
    const login = await deps.signedIn?.().catch(() => null);
    if (login) {
      try {
        return await signedInCredentials(login);
      } catch {
        // A token Cognito refuses: send as a guest rather than not at all.
        mine = null;
      }
    } else mine = null;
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

  async function signEvents(body: string): Promise<Record<string, string>> {
    const host = config.eventsHttpHost;
    if (!host) throw new Error("No events API is set");
    const c = await credentials();
    const signer = new SignatureV4({
      service: "appsync",
      region: config.region,
      credentials: {
        accessKeyId: c.accessKeyId,
        secretAccessKey: c.secretAccessKey,
        sessionToken: c.sessionToken,
      },
      sha256: Sha256,
    });
    const signed = await signer.sign({
      method: "POST",
      protocol: "https:",
      hostname: host,
      path: "/event",
      headers: {
        host,
        accept: "application/json, text/javascript",
        "content-encoding": "amz-1.0",
        "content-type": "application/json; charset=UTF-8",
      },
      body,
    });
    return signed.headers;
  }

  return { identityId, send, signEvents };
}
