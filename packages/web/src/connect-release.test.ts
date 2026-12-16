import { describe, expect, it } from "vitest";
import type { Link } from "./connection.ts";
import { latestConnect, withRelease } from "./connect-release.ts";

const on = (app: string | null, newer: string | null = null): Link => ({
  kind: "on",
  agent: { id: "claude", name: "Claude", state: "ready" } as never,
  agents: [],
  app,
  start: null,
  newer,
  updates: true,
  probes: true,
  files: true,
  voice: true,
  calls: [],
});

const reply = (body: unknown, ok = true) =>
  (() => Promise.resolve({ ok, json: () => Promise.resolve(body) })) as unknown as typeof fetch;

describe("withRelease", () => {
  it("names a release newer than the connected Connect", () => {
    expect(withRelease(on("0.4.16"), "0.4.17")).toMatchObject({ newer: "0.4.17" });
    expect(withRelease(on("0.4.9"), "0.4.10")).toMatchObject({ newer: "0.4.10" });
  });
  it("leaves it alone when Connect is up to date or ahead", () => {
    expect(withRelease(on("0.4.17"), "0.4.17")).toMatchObject({ newer: null });
    expect(withRelease(on("0.4.18"), "0.4.17")).toMatchObject({ newer: null });
  });
  it("keeps what Connect said, and needs a version to compare", () => {
    expect(withRelease(on("0.4.16", "0.4.17"), "0.4.18")).toMatchObject({ newer: "0.4.17" });
    expect(withRelease(on(null), "0.4.17")).toMatchObject({ newer: null });
    expect(withRelease(on("0.4.16"), null)).toMatchObject({ newer: null });
    expect(withRelease({ kind: "away" }, "0.4.17")).toEqual({ kind: "away" });
  });
});

describe("latestConnect", () => {
  it("reads the feed's version", async () => {
    expect(await latestConnect(reply({ version: "0.4.17", url: "x" }))).toBe("0.4.17");
  });
  it("is null for a failed or odd feed", async () => {
    expect(await latestConnect(reply({ version: "0.4.17" }, false))).toBeNull();
    expect(await latestConnect(reply({ version: "<b>" }))).toBeNull();
    expect(await latestConnect(() => Promise.reject(new Error("cors")))).toBeNull();
  });
});
