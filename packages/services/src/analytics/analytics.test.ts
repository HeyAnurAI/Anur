import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuestService } from "../guest/guest-service.ts";
import type { SendEventsRequest } from "../guest/request.ts";
import type { SendEventsResponse } from "../guest/response.ts";
import { createAnalytics } from "./analytics.ts";
import { sectionCount } from "./events.ts";

function guest(answers: SendEventsResponse[] = []) {
  const sent: SendEventsRequest[] = [];
  const service: GuestService = {
    sendEvents(req) {
      sent.push(req);
      return Promise.resolve(answers.shift() ?? { kind: "accepted", count: req.events.length });
    },
  };
  return { service, sent };
}

describe("createAnalytics", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const base = {
    channel: "release",
    platform: "desktop",
    appVersion: "1.2.3",
    sessionId: "s1",
  } as const;

  it("sends the person's name with each batch, trimmed and cut to 100, and none when there isn't one", async () => {
    const g = guest();
    let name: string | null = `  ${"A".repeat(120)} `;
    const a = createAnalytics({
      ...base,
      guest: g.service,
      personName: () => Promise.resolve(name),
    });
    a.track("app.opened", { first: true });
    await a.flush();
    expect(g.sent[0]?.personName).toBe("A".repeat(100));
    name = " ";
    a.track("app.opened", { first: false });
    await a.flush();
    expect(g.sent[1]).not.toHaveProperty("personName");
  });

  it("batches events and sends them after a pause, with the channel and app", async () => {
    const g = guest();
    const a = createAnalytics({ ...base, guest: g.service });
    a.track("app.opened", { first: true });
    a.track("map.tool_used", { tool: "fit" });
    expect(g.sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(g.sent).toHaveLength(1);
    expect(g.sent[0]).toMatchObject({
      channel: "release",
      platform: "desktop",
      appVersion: "1.2.3",
    });
    expect(g.sent[0]?.events.map((e) => [e.name, e.props, e.sessionId])).toEqual([
      ["app.opened", { first: true }, "s1"],
      ["map.tool_used", { tool: "fit" }, "s1"],
    ]);
  });

  it("sends at once when 25 are waiting, in batches of 25, without waiting for the timer", async () => {
    const g = guest();
    const a = createAnalytics({ ...base, guest: g.service });
    for (let i = 0; i < 30; i++) a.track("map.edited", { action: "add" });
    await vi.advanceTimersByTimeAsync(0);
    expect(g.sent.map((r) => r.events.length)).toEqual([25, 5]);
  });

  it("keeps a batch that failed and sends it again later; drops one the server refused", async () => {
    const g = guest([
      { kind: "failed", error: "offline" },
      { kind: "accepted", count: 1 },
    ]);
    const log = vi.fn();
    const a = createAnalytics({ ...base, guest: g.service, log });
    a.track("app.opened", { first: false });
    await a.flush();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(g.sent).toHaveLength(2);
    expect(g.sent[1]?.events).toHaveLength(1);

    const r = guest([{ kind: "rejected", status: 400, error: "Invalid batch." }]);
    const b = createAnalytics({ ...base, guest: r.service, log });
    b.track("app.opened", { first: false });
    await b.flush();
    await b.flush();
    expect(r.sent).toHaveLength(1);
    expect(log).toHaveBeenCalledWith("usage events refused: Invalid batch.");
  });

  it("tracks and sends nothing while sharing is off, and drops what was queued", async () => {
    const g = guest();
    let on = false;
    const a = createAnalytics({ ...base, guest: g.service, enabled: () => on });
    a.track("app.opened", { first: true });
    await a.flush();
    expect(g.sent).toHaveLength(0);
    on = true;
    a.track("app.opened", { first: true });
    on = false;
    await a.flush();
    on = true;
    await a.flush();
    expect(g.sent).toHaveLength(0);
  });

  it("sends perf events while sharing is off, without the person's name", async () => {
    const g = guest();
    const a = createAnalytics({
      ...base,
      guest: g.service,
      enabled: () => false,
      personName: () => "Ada",
    });
    a.track("app.opened", { first: true });
    a.track("perf.search", { by: "words", why: "late", ms: 1000 });
    await a.flush();
    expect(g.sent).toHaveLength(1);
    expect(g.sent[0]?.events.map((e) => e.name)).toEqual(["perf.search"]);
    expect(g.sent[0]).not.toHaveProperty("personName");
  });
});

describe("sectionCount", () => {
  it("counts headings into a bucket, never reading their names", () => {
    expect(sectionCount("# A\n\ntext")).toBe("1-5");
    expect(sectionCount(Array.from({ length: 8 }, (_, i) => `## S${String(i)}`).join("\n"))).toBe(
      "6-20",
    );
    expect(sectionCount(Array.from({ length: 30 }, () => "### x").join("\n"))).toBe("21+");
    expect(sectionCount("#no space\n    # code")).toBe("1-5");
  });
});
