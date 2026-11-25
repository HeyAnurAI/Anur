import { describe, expect, it, vi } from "vitest";
import { signInAddress, signedIn, type SignInConfig, type Store } from "./sign-in.ts";

const config: SignInConfig = {
  domain: "https://auth.example.com",
  clientId: "client",
  provider: "cognito-idp.us-east-1.amazonaws.com/pool",
};
const memory = (): Store & { all: Map<string, string> } => {
  const all = new Map<string, string>();
  return {
    all,
    get: (k) => all.get(k) ?? null,
    set: (k, v) => {
      if (v === null) all.delete(k);
      else all.set(k, v);
    },
  };
};
const answer = (body: unknown, ok = true) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: ok ? 200 : 400 }));

async function cameBack(pending: Store, extra = "") {
  const address = new URL(await signInAddress(config, "https://map.example.com", pending));
  const state = address.searchParams.get("state") ?? "";
  return new URL(`https://map.example.com/?code=abc&state=${state}${extra}`);
}

describe("signInAddress", () => {
  it("asks Google through the pool with PKCE, and keeps what to check on the way back", async () => {
    const pending = memory();
    const url = new URL(await signInAddress(config, "https://map.example.com", pending));
    expect(url.origin + url.pathname).toBe("https://auth.example.com/oauth2/authorize");
    expect(url.searchParams.get("identity_provider")).toBe("Google");
    expect(url.searchParams.get("redirect_uri")).toBe("https://map.example.com/");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(pending.all.size).toBe(1);
  });
});

describe("signedIn", () => {
  const base = { config, now: 1_000_000, clearAddress: () => undefined };

  it("trades the code for tokens, keeps them and clears the address", async () => {
    const pending = memory();
    const store = memory();
    const url = await cameBack(pending);
    const fetch = vi.fn(() => answer({ id_token: "id", refresh_token: "r", expires_in: 3600 }));
    const clearAddress = vi.fn();
    const got = await signedIn({ ...base, url, store, pending, fetch, clearAddress });
    expect(got).toMatchObject({ kind: "in", tokens: { idToken: "id", refreshToken: "r" } });
    expect(clearAddress).toHaveBeenCalled();
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const body = new URLSearchParams(init.body as string);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code_verifier")).toMatch(/^[\w-]{64}$/);
    expect(store.all.size).toBe(1);
    expect(pending.all.size).toBe(0);
  });

  it("refuses a code that comes back with another state, without calling the server", async () => {
    const pending = memory();
    await signInAddress(config, "https://map.example.com", pending);
    const url = new URL("https://map.example.com/?code=abc&state=forged");
    const fetch = vi.fn(() => answer({}));
    const got = await signedIn({ ...base, url, store: memory(), pending, fetch });
    expect(got).toEqual({ kind: "out", failed: true });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("lets a fresh token in, and renews one about to expire", async () => {
    const store = memory();
    const url = new URL("https://map.example.com/");
    store.set("anur.sign-in", JSON.stringify({ idToken: "id", refreshToken: "r", expiresAt: 9e9 }));
    const fetch = vi.fn(() => answer({ id_token: "id2", expires_in: 3600 }));
    expect(await signedIn({ ...base, url, store, pending: memory(), fetch })).toMatchObject({
      kind: "in",
    });
    expect(fetch).not.toHaveBeenCalled();
    store.set("anur.sign-in", JSON.stringify({ idToken: "id", refreshToken: "r", expiresAt: 0 }));
    const renewed = await signedIn({ ...base, url, store, pending: memory(), fetch });
    expect(renewed).toMatchObject({ kind: "in", tokens: { idToken: "id2", refreshToken: "r" } });
  });

  it("signs out when the refresh is refused, and is out with nothing kept", async () => {
    const store = memory();
    const url = new URL("https://map.example.com/");
    store.set("anur.sign-in", JSON.stringify({ idToken: "id", refreshToken: "r", expiresAt: 0 }));
    const refused = vi.fn(() => answer({ error: "invalid_grant" }, false));
    expect(await signedIn({ ...base, url, store, pending: memory(), fetch: refused })).toEqual({
      kind: "out",
      failed: false,
    });
    expect(store.all.size).toBe(0);
  });
});
