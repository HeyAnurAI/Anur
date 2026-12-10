import { describe, expect, it } from "vitest";
import type { AwsService } from "../aws/aws-service.ts";
import type { SignedResponse } from "../aws/response.ts";
import { createGuestService } from "./guest-service.ts";
import type { SendEventsRequest } from "./request.ts";

const request: SendEventsRequest = {
  channel: "dev",
  platform: "web",
  appVersion: "test",
  events: [{ name: "app.opened", time: "2026-11-22T00:00:00.000Z", sessionId: "s" }],
};

function answering(res: SignedResponse): AwsService {
  return {
    identityId: () => Promise.resolve("id"),
    send: () => Promise.resolve(res),
    signEvents: () => Promise.resolve({}),
  };
}

describe("guestService.sendEvents", () => {
  it("reads each answer as accepted, rejected or failed", async () => {
    const cases: [SignedResponse, string][] = [
      [{ kind: "answered", status: 202, body: '{"accepted":1}' }, "accepted"],
      [
        { kind: "answered", status: 400, body: '{"error":"Invalid batch.","issues":["x"]}' },
        "rejected",
      ],
      [{ kind: "answered", status: 413, body: "{}" }, "rejected"],
      [{ kind: "answered", status: 429, body: "{}" }, "failed"],
      [{ kind: "answered", status: 403, body: '{"message":"expired"}' }, "failed"],
      [{ kind: "answered", status: 502, body: "{}" }, "failed"],
      [{ kind: "unreachable", error: "offline" }, "failed"],
    ];
    for (const [res, kind] of cases)
      expect((await createGuestService(answering(res)).sendEvents(request)).kind).toBe(kind);
  });

  it("refuses an empty or oversized batch without calling", async () => {
    const guest = createGuestService(answering({ kind: "unreachable", error: "not called" }));
    expect((await guest.sendEvents({ ...request, events: [] })).kind).toBe("rejected");
    const many = Array.from({ length: 26 }, () => ({
      ...request.events[0],
      name: "app.opened",
      time: "2026-11-22T00:00:00.000Z",
      sessionId: "s",
    }));
    expect((await guest.sendEvents({ ...request, events: many })).kind).toBe("rejected");
  });
});
