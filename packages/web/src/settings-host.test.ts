import { describe, expect, it } from "vitest";
import type { AgentInfo } from "@anur/helper/protocol";
import type { Link } from "./connection.ts";
import { settingsHost } from "./settings-host.ts";

const agent = (id: string, on: boolean): AgentInfo => ({
  id,
  name: id,
  state: "ready",
  install: "https://x",
  runs: true,
  on,
  version: "1.0.0",
});
const linked = (kiro: boolean) =>
  ({
    kind: "on",
    agent: agent("claude-code", true),
    agents: [agent("claude-code", true), agent("kiro", kiro)],
    start: "claude-code",
  }) as Link;

/** A session as far as Settings reads it: its link, and Connect answering a switch. */
function fakeSession() {
  let link = linked(false);
  const listeners = new Set<() => void>();
  return {
    get: () => ({ link }),
    subscribe: (f: () => void) => {
      listeners.add(f);
      return () => {
        listeners.delete(f);
      };
    },
    /** Connect's answer: its agents as they stand now. */
    answer: (kiro: boolean) => {
      link = linked(kiro);
      for (const f of listeners) f();
    },
  };
}
/** Which agents read on, as the agents list would draw its switches. */
const on = (link: Link) =>
  link.kind === "on" ? link.agents.filter((a) => a.on).map((a) => a.id) : [];

describe("Settings on the web", () => {
  it("is drawn again when Connect answers a switch, with the agent on", () => {
    const session = fakeSession();
    const host = settingsHost(session, on);
    let told = 0;
    const off = host.changes.subscribe(() => told++);
    const before = host.changes.stamp();
    expect(host.settings).toEqual(["claude-code"]);
    session.answer(true);
    // Told, and what it reads differs: the interface draws Settings again, from the link now.
    expect(told).toBe(1);
    expect(host.changes.stamp()).not.toBe(before);
    expect(host.settings).toEqual(["claude-code", "kiro"]);
    off();
    session.answer(false);
    expect(told).toBe(1);
  });

  it("reads the same while the link is as it was, so nothing is drawn again for a reply's words", () => {
    const session = fakeSession();
    const host = settingsHost(session, on);
    const before = host.changes.stamp();
    session.answer(false);
    expect(host.changes.stamp()).toBe(before);
  });
});
