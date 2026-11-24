import { describe, expect, it } from "vitest";
import { createWaitlistService } from "./waitlist-service.ts";

const config = { apiUrl: "https://api.example/public/" };

function answering(status: number, body: string) {
  const calls: { url: string; body: unknown }[] = [];
  const fetch = ((url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string) as unknown });
    return Promise.resolve(new Response(body, { status }));
  }) as typeof globalThis.fetch;
  return { service: createWaitlistService(config, { fetch }), calls };
}

const offline = createWaitlistService(config, {
  fetch: () => Promise.reject(new TypeError("Failed to fetch")),
});

describe("waitlistService.join", () => {
  it("sends the trimmed email as a map signup", async () => {
    const { service, calls } = answering(200, '{"joined":true}');
    expect(await service.join({ email: "  ada@example.com " })).toEqual({ kind: "joined" });
    expect(calls).toEqual([
      {
        url: "https://api.example/public/waitlist",
        body: { email: "ada@example.com", source: "web-map" },
      },
    ]);
  });

  it("reads a refused email as rejected, and anything else as worth trying again", async () => {
    const bad = answering(400, '{"error":"a valid email is required"}').service;
    expect(await bad.join({ email: "nope" })).toEqual({
      kind: "rejected",
      error: "a valid email is required",
    });
    expect((await answering(500, "oops").service.join({ email: "a@b.co" })).kind).toBe("failed");
    expect((await answering(200, "{}").service.join({ email: "a@b.co" })).kind).toBe("failed");
    expect(await offline.join({ email: "a@b.co" })).toEqual({
      kind: "failed",
      error: "Failed to fetch",
    });
  });
});

describe("waitlistService.checkLink", () => {
  it("asks with the link's token", async () => {
    const { service, calls } = answering(200, '{"allowed":true}');
    expect(await service.checkLink({ token: "abc.def" })).toEqual({ kind: "allowed" });
    expect(calls).toEqual([
      { url: "https://api.example/public/waitlist/access", body: { token: "abc.def" } },
    ]);
  });

  it("tells a refused link from no answer", async () => {
    expect((await answering(200, '{"allowed":false}').service.checkLink({ token: "t" })).kind).toBe(
      "refused",
    );
    for (const service of [
      answering(500, '{"error":"could not check the link"}').service,
      answering(200, "<html>").service,
      answering(429, "{}").service,
      offline,
    ])
      expect((await service.checkLink({ token: "t" })).kind).toBe("failed");
  });
});
