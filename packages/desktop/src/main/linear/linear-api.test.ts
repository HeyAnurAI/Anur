import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  REDIRECT_URI,
  authorizeUrl,
  issuesFrom,
  issuesQuery,
  pkce,
  stateFor,
  statusFromState,
  tokensFrom,
} from "./linear-api.ts";

describe("Linear sign-in", () => {
  it("makes a PKCE pair whose challenge is the verifier's SHA-256", () => {
    const { verifier, challenge } = pkce();
    expect(verifier).toMatch(/^[\w-]{43}$/);
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
  });

  it("asks Linear for a code with the challenge, never a secret", () => {
    const url = new URL(authorizeUrl("client-1", "chal", "st"));
    expect(url.origin + url.pathname).toBe("https://linear.app/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "client-1",
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: "read,issues:create",
      state: "st",
      code_challenge: "chal",
      code_challenge_method: "S256",
    });
    expect(url.searchParams.has("client_secret")).toBe(false);
  });

  it("reads Linear's token answer, expiry included", () => {
    expect(tokensFrom({ access_token: "a", refresh_token: "r", expires_in: 100 }, 1_000)).toEqual({
      access: "a",
      refresh: "r",
      expiresAt: 101_000,
    });
    expect(tokensFrom({ error: "invalid_grant" })).toBeNull();
  });
});

describe("Linear statuses", () => {
  it("reads each state type as one of the map's five", () => {
    expect(statusFromState({ type: "backlog", name: "Backlog" })).toBe("pending");
    expect(statusFromState({ type: "unstarted", name: "Todo" })).toBe("pending");
    expect(statusFromState({ type: "started", name: "In Review" })).toBe("in_progress");
    expect(statusFromState({ type: "completed", name: "Done" })).toBe("done");
    expect(statusFromState({ type: "canceled", name: "Canceled" })).toBe("cancelled");
    expect(statusFromState({ type: "started", name: "Blocked" })).toBe("blocked");
  });

  const states = [
    { id: "b", name: "Backlog", type: "backlog", position: 0 },
    { id: "t", name: "Todo", type: "unstarted", position: 1 },
    { id: "p", name: "In Progress", type: "started", position: 2 },
    { id: "x", name: "Blocked", type: "started", position: 3 },
    { id: "d", name: "Done", type: "completed", position: 4 },
    { id: "c", name: "Canceled", type: "canceled", position: 5 },
  ];

  it("moves an issue to its team's first state of the status set on the map", () => {
    expect(stateFor("pending", states)).toBe("b");
    expect(stateFor("in_progress", states)).toBe("p");
    expect(stateFor("blocked", states)).toBe("x");
    expect(stateFor("done", states)).toBe("d");
    expect(stateFor("cancelled", states)).toBe("c");
  });

  it("has nowhere to put Blocked when the team has no such state", () => {
    expect(
      stateFor(
        "blocked",
        states.filter((s) => s.id !== "x"),
      ),
    ).toBeNull();
  });
});

describe("Linear issues", () => {
  it("asks for several issues in one request, each by its number", () => {
    const q = issuesQuery(["PIC-1", "PIC-22"]);
    expect(q).toContain('i0: issue(id: "PIC-1")');
    expect(q).toContain('i1: issue(id: "PIC-22")');
  });

  it("reads the answer, leaving out an issue Linear didn't return", () => {
    const got = issuesFrom(["PIC-1", "PIC-2"], {
      i0: {
        identifier: "PIC-1",
        url: "https://linear.app/w/issue/PIC-1/x",
        title: "Pilot list",
        updatedAt: "2026-11-28T10:00:00.000Z",
        state: { name: "In Progress", type: "started" },
        assignee: { name: "Alex" },
      },
      i1: null,
    });
    expect([...got.keys()]).toEqual(["PIC-1"]);
    expect(got.get("PIC-1")).toMatchObject({
      title: "Pilot list",
      state: "In Progress",
      status: "in_progress",
      assignee: "Alex",
    });
  });
});
