import { describe, expect, it } from "vitest";
import { createPostHogService } from "./posthog-service.ts";

const config = { host: "https://ph.test", key: "phc_test" };
const request = {
  channel: "release",
  platform: "desktop",
  appVersion: "1.2.3",
  personName: "Ada",
  events: [
    {
      name: "thread.replied",
      time: "2026-12-10T00:00:00.000Z",
      sessionId: "s1",
      props: { ok: true, ms: 900 },
    },
  ],
} as const;

function fake(status: number | Error) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return status instanceof Error
      ? Promise.reject(status)
      : Promise.resolve(new Response("{}", { status }));
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

describe("createPostHogService", () => {
  it("posts the batch with the key, who it's about, and the app's labels", async () => {
    const f = fake(200);
    const ph = createPostHogService({ config, distinctId: () => "id-1", fetch: f.fetch });
    expect(
      await ph.sendEvents({ ...request, events: [...request.events] }, { keepalive: true }),
    ).toEqual({
      kind: "accepted",
      count: 1,
    });
    expect(f.calls[0]?.url).toBe("https://ph.test/batch/");
    expect(f.calls[0]?.init.keepalive).toBe(true);
    expect(JSON.parse(f.calls[0]?.init.body as string)).toEqual({
      api_key: "phc_test",
      batch: [
        {
          event: "thread.replied",
          timestamp: "2026-12-10T00:00:00.000Z",
          properties: {
            distinct_id: "id-1",
            ok: true,
            ms: 900,
            session: "s1",
            channel: "release",
            platform: "desktop",
            app_version: "1.2.3",
            $lib: "anur",
            $set: { name: "Ada" },
          },
        },
      ],
    });
  });

  it("tries again later on a network or server failure, and drops a refused batch", async () => {
    const r = { ...request, events: [...request.events] };
    const send = (s: number | Error) =>
      createPostHogService({ config, distinctId: () => "id", fetch: fake(s).fetch }).sendEvents(r);
    expect((await send(new Error("offline"))).kind).toBe("failed");
    expect((await send(503)).kind).toBe("failed");
    expect((await send(429)).kind).toBe("failed");
    expect(await send(400)).toEqual({ kind: "rejected", status: 400, error: "HTTP 400" });
  });

  it("sends an error in PostHog's error-tracking shape", async () => {
    const f = fake(200);
    const ph = createPostHogService({ config, distinctId: () => "id", fetch: f.fetch });
    await ph.sendEvents({
      ...request,
      events: [
        {
          name: "$exception",
          time: "2026-12-10T00:00:00.000Z",
          sessionId: "s1",
          props: {
            type: "TypeError",
            message: "x is null",
            stack: "TypeError: x is null\n    at f (app.asar/out/main/a.js:3:4)",
            where: "main",
          },
        },
      ],
    });
    const sent = JSON.parse(f.calls[0]?.init.body as string) as {
      batch: { event: string; properties: Record<string, unknown> }[];
    };
    expect(sent.batch[0]?.event).toBe("$exception");
    expect(sent.batch[0]?.properties).toMatchObject({
      where: "main",
      $exception_level: "error",
      $exception_list: [
        {
          type: "TypeError",
          value: "x is null",
          stacktrace: { type: "raw", frames: [{ function: "f", lineno: 3, colno: 4 }] },
        },
      ],
    });
    expect(sent.batch[0]?.properties).not.toHaveProperty("stack");
  });
});
