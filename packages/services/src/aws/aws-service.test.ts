import { GetCredentialsForIdentityCommand, GetIdCommand } from "@aws-sdk/client-cognito-identity";
import { describe, expect, it, vi } from "vitest";
import { createAwsService } from "./aws-service.ts";
import type { IdentityStore } from "./model.ts";

const config = {
  region: "us-east-1",
  identityPoolId: "us-east-1:pool",
  guestApiUrl: "https://api.example.com/prod",
  eventsHttpHost: "events.example.com",
  eventsRealtimeHost: "events-rt.example.com",
};

function memoryStore(start: string | null = null): IdentityStore & { id: string | null } {
  return {
    id: start,
    load() {
      return this.id;
    },
    save(id) {
      this.id = id;
    },
  };
}

function cognito(opts: { failFor?: string } = {}) {
  let made = 0;
  const send = vi.fn((cmd: unknown) => {
    if (cmd instanceof GetIdCommand) return Promise.resolve({ IdentityId: `id-${String(++made)}` });
    if (cmd instanceof GetCredentialsForIdentityCommand) {
      if (cmd.input.IdentityId === opts.failFor)
        return Promise.reject(
          Object.assign(new Error("gone"), { name: "ResourceNotFoundException" }),
        );
      return Promise.resolve({
        Credentials: {
          AccessKeyId: "AKIA",
          SecretKey: "secret",
          SessionToken: "token",
          Expiration: new Date(Date.now() + 3600_000),
        },
      });
    }
    return Promise.reject(new Error("unexpected"));
  });
  return { send } as unknown as Parameters<typeof createAwsService>[2] extends infer D
    ? NonNullable<D extends { cognito?: infer C } ? C : never> & { send: typeof send }
    : never;
}

describe("createAwsService", () => {
  it("makes an identity once, keeps it, and signs calls to the guest API", async () => {
    const store = memoryStore();
    const fetch = vi.fn(() => Promise.resolve(new Response('{"accepted":1}', { status: 202 })));
    const c = cognito();
    const aws = createAwsService(config, store, { cognito: c, fetch });
    const res = await aws.send({ method: "POST", path: "/events", body: "{}" });
    await aws.send({ method: "POST", path: "/events", body: "{}" });

    expect(res).toEqual({ kind: "answered", status: 202, body: '{"accepted":1}' });
    expect(store.id).toBe("id-1");
    // One identity and one set of credentials for both calls.
    expect(c.send).toHaveBeenCalledTimes(2);
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://api.example.com/prod/events");
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIA\/\d{8}\/us-east-1\/execute-api\/aws4_request/,
    );
    expect(headers["x-amz-security-token"]).toBe("token");
    expect(headers).not.toHaveProperty("host");
  });

  it("starts again with a new identity when the pool no longer knows the kept one", async () => {
    const store = memoryStore("old-id");
    const fetch = vi.fn(() => Promise.resolve(new Response("{}", { status: 202 })));
    const aws = createAwsService(config, store, { cognito: cognito({ failFor: "old-id" }), fetch });
    const res = await aws.send({ method: "POST", path: "/events", body: "{}" });
    expect(res.kind).toBe("answered");
    expect(store.id).toBe("id-1");
  });

  it("says unreachable instead of throwing when the network fails", async () => {
    const fetch = vi.fn(() => Promise.reject(new TypeError("offline")));
    const aws = createAwsService(config, memoryStore(), { cognito: cognito(), fetch });
    expect(await aws.send({ method: "POST", path: "/events", body: "{}" })).toEqual({
      kind: "unreachable",
      error: "offline",
    });
  });

  it("signs as the signed-in person, with their token, and keeps the guest id for guests", async () => {
    const store = memoryStore();
    const fetch = vi.fn(() => Promise.resolve(new Response("{}", { status: 202 })));
    const c = cognito();
    const login = { provider: "cognito-idp.us-east-1.amazonaws.com/pool", idToken: "jwt" };
    const aws = createAwsService(config, store, {
      cognito: c,
      fetch,
      signedIn: () => Promise.resolve(login),
    });
    await aws.send({ method: "POST", path: "/events", body: "{}" });
    const sent = c.send.mock.calls.map(([cmd]) => cmd as { input: Record<string, unknown> });
    expect(sent.map((cmd) => cmd.input["Logins"])).toEqual([
      { [login.provider]: "jwt" },
      { [login.provider]: "jwt" },
    ]);
    expect(store.id).toBeNull();
  });

  it("falls back to guest credentials when Cognito refuses the person's token", async () => {
    const store = memoryStore();
    const fetch = vi.fn(() => Promise.resolve(new Response("{}", { status: 202 })));
    const base = cognito();
    const c = {
      send: vi.fn((cmd: { input: { Logins?: unknown } }) =>
        cmd.input.Logins
          ? Promise.reject(Object.assign(new Error("expired"), { name: "NotAuthorizedException" }))
          : base.send(cmd),
      ),
    } as unknown as typeof base;
    const aws = createAwsService(config, store, {
      cognito: c,
      fetch,
      signedIn: () => Promise.resolve({ provider: "p", idToken: "old" }),
    });
    const res = await aws.send({ method: "POST", path: "/events", body: "{}" });
    expect(res.kind).toBe("answered");
    expect(store.id).toBe("id-1");
  });

  it("signs an events request for AppSync, over the body it'll carry", async () => {
    const aws = createAwsService(config, memoryStore(), { cognito: cognito() });
    const headers = await aws.signEvents('{"channel":"/linear/org/*"}');
    expect(headers.host).toBe("events.example.com");
    expect(headers["x-amz-security-token"]).toBeTruthy();
    expect(headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=.*\/us-east-1\/appsync\/aws4_request/,
    );
  });

  it("refuses to sign when no events API is set", async () => {
    const aws = createAwsService({ ...config, eventsHttpHost: "" }, memoryStore(), {
      cognito: cognito(),
    });
    await expect(aws.signEvents("{}")).rejects.toThrow("No events API");
  });
});
