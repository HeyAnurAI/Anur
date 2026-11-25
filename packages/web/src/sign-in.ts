/**
 * Signing in to the map on the web with Google, through Anur's Cognito user pool
 * (HiAnur/AnurService, AuthStack): the authorization-code flow with PKCE, no client secret.
 * The tokens are kept in this browser, and a refresh token renews them without asking again.
 */

export type SignInConfig = {
  /** The pool's sign-in address, such as https://heyanur.auth.us-east-1.amazoncognito.com. */
  readonly domain: string;
  /** The pool's `web` client. */
  readonly clientId: string;
  /** The pool itself, as the identity pool names it: `cognito-idp.<region>.amazonaws.com/<pool id>`. */
  readonly provider: string;
};

export const SIGN_IN_CONFIG: SignInConfig = {
  domain: "https://heyanur.auth.us-east-1.amazoncognito.com",
  clientId: "74vn8mb1mka7tn0bggtqh59v7s",
  provider: "cognito-idp.us-east-1.amazonaws.com/us-east-1_5w7VnNeJn",
};

/** What a signed-in browser keeps. */
export type Tokens = { idToken: string; refreshToken: string; expiresAt: number };

export type Store = {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
};

const TOKENS = "anur.sign-in";
const PENDING = "anur.sign-in.pending";

/** Where Cognito sends the browser back: the page's own root, as the client lists it. */
export const returnTo = (origin: string) => `${origin}/`;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const randomText = (n: number) => base64url(crypto.getRandomValues(new Uint8Array(n)));

/** The address that starts a Google sign-in, with what to check when it comes back. */
export async function signInAddress(
  config: SignInConfig,
  origin: string,
  pending: Store,
): Promise<string> {
  const verifier = randomText(48);
  const state = randomText(16);
  const challenge = base64url(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
  );
  pending.set(PENDING, JSON.stringify({ verifier, state }));
  const query = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    scope: "openid email profile",
    redirect_uri: returnTo(origin),
    identity_provider: "Google",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return `${config.domain}/oauth2/authorize?${query.toString()}`;
}

type TokenAnswer = { id_token?: string; refresh_token?: string; expires_in?: number };

async function tokenCall(
  config: SignInConfig,
  body: Record<string, string>,
  fetchFn: typeof fetch,
) {
  const res = await fetchFn(`${config.domain}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.clientId, ...body }).toString(),
  });
  if (!res.ok) return null;
  return (await res.json()) as TokenAnswer;
}

const kept = (store: Store): Tokens | null => {
  try {
    const t = JSON.parse(store.get(TOKENS) ?? "null") as Partial<Tokens> | null;
    return t && typeof t.idToken === "string" && typeof t.refreshToken === "string"
      ? { idToken: t.idToken, refreshToken: t.refreshToken, expiresAt: Number(t.expiresAt) || 0 }
      : null;
  } catch {
    return null;
  }
};

export type SignedIn =
  { kind: "in"; tokens: Tokens } | { kind: "out"; failed: boolean } | { kind: "unreachable" };

/**
 * Where this browser stands: back from Google with a code (traded for tokens), signed in
 * already (renewed if close to expiring), or not.
 */
export async function signedIn(on: {
  config: SignInConfig;
  url: URL;
  store: Store;
  pending: Store;
  now: number;
  fetch: typeof fetch;
  clearAddress: () => void;
}): Promise<SignedIn> {
  const { config, url, store, pending, now } = on;
  const code = url.searchParams.get("code");
  const returnedError = url.searchParams.has("error");
  if (code || returnedError) {
    on.clearAddress();
    const asked = JSON.parse(pending.get(PENDING) ?? "null") as {
      verifier: string;
      state: string;
    } | null;
    pending.set(PENDING, null);
    if (!code || !asked || url.searchParams.get("state") !== asked.state)
      return { kind: "out", failed: true };
    try {
      const answer = await tokenCall(
        config,
        {
          grant_type: "authorization_code",
          code,
          redirect_uri: returnTo(url.origin),
          code_verifier: asked.verifier,
        },
        on.fetch,
      );
      if (!answer?.id_token || !answer.refresh_token) return { kind: "out", failed: true };
      const tokens = {
        idToken: answer.id_token,
        refreshToken: answer.refresh_token,
        expiresAt: now + (answer.expires_in ?? 3600) * 1000,
      };
      store.set(TOKENS, JSON.stringify(tokens));
      return { kind: "in", tokens };
    } catch {
      return { kind: "unreachable" };
    }
  }
  const tokens = kept(store);
  if (!tokens) return { kind: "out", failed: false };
  // A minute's margin, so a call made right after this doesn't carry an expired token.
  if (tokens.expiresAt - now > 60_000) return { kind: "in", tokens };
  try {
    const answer = await tokenCall(
      config,
      { grant_type: "refresh_token", refresh_token: tokens.refreshToken },
      on.fetch,
    );
    if (!answer?.id_token) {
      store.set(TOKENS, null);
      return { kind: "out", failed: false };
    }
    const renewed = {
      idToken: answer.id_token,
      refreshToken: tokens.refreshToken,
      expiresAt: now + (answer.expires_in ?? 3600) * 1000,
    };
    store.set(TOKENS, JSON.stringify(renewed));
    return { kind: "in", tokens: renewed };
  } catch {
    // Offline with a token that has run out: let them in, as a signed-out guest would be.
    return { kind: "in", tokens };
  }
}

/** A Storage, or nothing kept when the browser refuses storage (a private window). */
export const storeIn = (storage: () => Storage): Store => ({
  get(key) {
    try {
      return storage().getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value === null) storage().removeItem(key);
      else storage().setItem(key, value);
    } catch {
      // Not kept: they sign in again next time.
    }
  },
});
