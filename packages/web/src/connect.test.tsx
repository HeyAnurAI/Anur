import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FIRST_VOICE_CALLS, MIN_CONNECT, type AgentInfo } from "@anur/helper/protocol";
import { stepFor } from "./Connect.tsx";
import { codeIn, linkOf, supported, type Link } from "./connection.ts";

const agent = (state: AgentInfo["state"]): Link => {
  const kiro = { id: "kiro", name: "Kiro", state, install: "https://example.com/kiro" };
  return {
    kind: "on",
    agent: kiro,
    agents: [kiro],
    app: "0.4.2",
    start: null,
    newer: null,
    updates: false,
    probes: false,
    files: false,
    voice: false,
    voiceCalls: [],
    calls: [],
  };
};
const none = { download: () => undefined, signIn: () => undefined, update: () => undefined };
const words = (link: Link, downloaded = false) => {
  const step = stepFor(link, downloaded, none);
  if (!step) return null;
  return {
    why: renderToStaticMarkup(<>{step.why}</>).replace(/<[^>]+>/g, " "),
    act: step.act?.label ?? null,
  };
};
const links: Link[] = [
  { kind: "none" },
  { kind: "connecting", asking: true },
  { kind: "connecting", asking: false },
  { kind: "away" },
  { kind: "blocked" },
  { kind: "expired" },
  { kind: "old" },
  { kind: "unsupported" },
  agent("missing"),
  agent("signed-out"),
];

describe("connecting your agent", () => {
  it("never names an agent the helper didn't find", () => {
    for (const link of links) expect(JSON.stringify(words(link))).not.toMatch(/Claude/);
  });

  it("names the one it found where a step needs it", () => {
    expect(words(agent("missing"))?.act).toBe("Get Kiro");
    expect(words(agent("signed-out"))?.act).toBe("Sign in to Kiro");
    expect(words(agent("ready"))).toBeNull();
  });

  it("says why Chrome asks, only while it asks", () => {
    expect(words({ kind: "connecting", asking: true })?.why).toMatch(
      /Click Allow to connect your agent/,
    );
    expect(words({ kind: "connecting", asking: false })?.why).not.toMatch(/Allow/);
  });

  it("gives each state one next step", () => {
    expect(words({ kind: "none" })?.act).toBe("Download for Mac");
    expect(words({ kind: "none" }, true)?.why).toMatch(/connects by itself/);
    expect(words({ kind: "away" })?.act).toBe("Open Anur Connect");
    expect(words({ kind: "expired" })?.act).toBe("Open Anur Connect");
    expect(words({ kind: "old" })?.act).toBe("Update Anur Connect");
    // Below the minimum, it names both versions (34.1).
    expect(words({ kind: "old", need: "0.5.0", have: "0.4.2" })?.why).toMatch(
      /needs Anur Connect 0\.5\.0 or newer\.\s+You have 0\.4\.2\./,
    );
    expect(words({ kind: "blocked" })?.act).toBe("Reload");
    expect(words({ kind: "unsupported" })?.act).toBeNull();
  });
});

describe("the helper's link", () => {
  const code = "a".repeat(48);
  it("carries when it stops working", () => {
    expect(codeIn(`#pair=${code}&port=4388&until=1700`)).toEqual({ code, port: 4388, until: 1700 });
    expect(codeIn(`#pair=${code}&port=4388`)?.until).toBeNull();
    expect(codeIn("#pair=nope")).toBeNull();
  });
});

describe("where the agent can connect from", () => {
  const chrome = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/158.0 Safari/537.36";
  const safari = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15";
  it("is Chrome or another Chromium browser on a Mac", () => {
    expect(supported({ platform: "MacIntel", userAgent: chrome })).toBe(true);
    expect(
      supported({
        platform: "MacIntel",
        userAgent: chrome,
        userAgentData: { brands: [{ brand: "Chromium" }] },
      }),
    ).toBe(true);
    expect(supported({ platform: "MacIntel", userAgent: safari })).toBe(false);
    expect(supported({ platform: "Win32", userAgent: chrome })).toBe(false);
  });
});

describe("what Connect's ready means for the page (34.1)", () => {
  const claude = {
    id: "claude-code",
    name: "Claude Code",
    state: "ready" as const,
    install: "https://x",
  };
  const kiro = {
    id: "kiro",
    name: "Kiro",
    state: "ready" as const,
    install: "https://y",
    version: "3.8.2",
  };
  const ready = (over: object) => ({
    type: "ready" as const,
    token: "t",
    version: 3,
    agent: claude,
    ...over,
  });

  it("lists every agent Connect found", () => {
    expect(linkOf(ready({ agents: [claude, kiro], app: "0.4.2" }))).toEqual({
      kind: "on",
      agent: claude,
      agents: [claude, kiro],
      app: "0.4.2",
      start: null,
      newer: null,
      updates: false,
      probes: false,
      files: false,
      voice: false,
      voiceCalls: [...FIRST_VOICE_CALLS],
      calls: [],
    });
  });

  it("reads an older Connect's one agent as the list", () => {
    expect(linkOf(ready({}))).toMatchObject({ kind: "on", agents: [claude], app: null });
  });

  it("is too old below the minimum, saying which it needs and has", () => {
    expect(linkOf(ready({ app: "0.4.1" }))).toEqual({
      kind: "old",
      need: MIN_CONNECT,
      have: "0.4.1",
      updates: false,
    });
    expect(linkOf(ready({ app: "0.4.1", updates: true }))).toMatchObject({ updates: true });
  });
});

describe("updating Anur Connect from the page (34.2)", () => {
  const old = { kind: "old" as const, need: "0.5.0", have: "0.4.2" };
  const run = (link: Link) => stepFor(link, false, none);

  it("asks Connect to update itself when it can, the download kept as the other way", () => {
    const step = run({ ...old, updates: true });
    expect(step?.act).toMatchObject({ label: "Update Anur Connect" });
    expect(step?.act?.href).toBeUndefined();
    expect(renderToStaticMarkup(<>{step?.under}</>)).toContain("download it");
  });

  it("downloads instead from a Connect that can't, or when the update didn't go through", () => {
    expect(run(old)?.act?.href).toBe("https://apps.heyanur.ai/apps/Anur-Connect.dmg");
    for (const [failed, says] of [
      ["latest", /No newer Anur Connect is out yet/],
      ["unsupported", /can.{1,6}t update itself/],
      ["failed", /couldn.{1,6}t update itself/],
    ] as const) {
      expect(words({ ...old, updates: true, failed })?.why).toMatch(says);
      expect(run({ ...old, updates: true, failed })?.act?.href).toBeTruthy();
    }
  });

  it("says each step while it updates, and has nothing to click", () => {
    for (const [phase, says] of [
      ["checking", /Looking for the newest one/],
      ["downloading", /Downloading it/],
      ["waiting", /once the chat running now finishes/],
      ["restarting", /reconnects by itself/],
    ] as const) {
      const step = run({ kind: "updating", phase, version: "0.5.0" });
      expect(words({ kind: "updating", phase, version: "0.5.0" })?.why).toMatch(says);
      expect(step?.act).toBeUndefined();
    }
  });
});
