import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CommittedEntry } from "@anur/core";
import {
  AGENT_IDS,
  decisionsOf,
  runsThreads,
  type AgentEntry,
  type AgentId,
} from "../../shared/agents.ts";
import { homeOf, userFileOf, wireEverywhere, type Where } from "./decisions.ts";
import { switchAgent, type AgentInstall, type Installs } from "./installs.ts";

const decision = {
  id: "d-1",
  at: "2026-12-11T10:00:00.000Z",
  dev: "m",
  seq: 0,
  kind: "decision",
  scope: "everywhere",
  ref: null,
  decision: "Answer in British English.",
  quote: "always British English",
  instead: null,
  until: null,
  who: "Sam",
  person: "sam",
} as CommittedEntry;

/** A stand-in home with no agent set up, and no environment of the person's. */
function standIn(): Where {
  return { env: {}, home: mkdtempSync(path.join(tmpdir(), "anur-agents-")) };
}

/** The agent's folder made, as if it were set up on this Mac. */
function setUp(id: AgentId, w: Where): string {
  const f = userFileOf(id, w);
  if (!f) throw new Error(`${id} has no user file`);
  mkdirSync(f.home, { recursive: true });
  return f.file;
}

describe("every agent says what decisions need (2026-12-11)", () => {
  it("an entry without it doesn't build", () => {
    // @ts-expect-error: an agent added without `decisions` is a type error, not a silent gap.
    const missing: AgentEntry = { name: "New", listed: "available", why: null, install: null };
    expect(missing.name).toBe("New");
  });

  it.each(AGENT_IDS)(
    "%s: a user file or a stated reason, and its tools or a stated reason",
    (id) => {
      const d = decisionsOf(id);
      if ("none" in d.everywhere) expect(d.everywhere.none.length).toBeGreaterThan(20);
      else {
        expect(d.everywhere.file).not.toMatch(/^[/~]/);
        if (d.everywhere.otherwise) expect(d.everywhere.onlyIfExists).toBe(true);
      }
      if (d.tools === "installed") expect(runsThreads(id)).toBe(true);
      else expect(d.tools.none.length).toBeGreaterThan(20);
      // Every agent that runs threads has its skill and tools installed when switched on.
      if (runsThreads(id)) expect(d.tools).toBe("installed");
    },
  );

  it("homes follow each agent's own variable, else its folder", () => {
    const w: Where = { env: { GROK_HOME: "/g", XDG_CONFIG_HOME: "/x" }, home: "/h" };
    expect(homeOf({ env: "GROK_HOME", under: "home", dir: ".grok" }, w)).toBe("/g");
    expect(homeOf({ env: "COPILOT_HOME", under: "home", dir: ".copilot" }, w)).toBe("/h/.copilot");
    expect(homeOf({ env: null, under: "xdg-config", dir: "opencode" }, w)).toBe("/x/opencode");
    expect(
      homeOf({ env: null, under: "xdg-config", dir: "opencode" }, { env: {}, home: "/h" }),
    ).toBe("/h/.config/opencode");
  });
});

describe("decisions kept for everywhere follow the agents switched on (18.3)", () => {
  it("writes nothing for an agent this Mac doesn't have, even switched on", () => {
    const w = standIn();
    expect(wireEverywhere([decision], AGENT_IDS.filter(runsThreads), w)).toEqual([]);
    for (const id of AGENT_IDS) {
      const f = userFileOf(id, w);
      if (f) expect(existsSync(f.home)).toBe(false);
    }
  });

  it("writes nothing for an agent set up but switched off", () => {
    const w = standIn();
    const copilot = setUp("copilot", w);
    const claude = setUp("claude-code", w);
    expect(wireEverywhere([decision], ["claude-code"], w)).toEqual([claude]);
    expect(existsSync(copilot)).toBe(false);
  });

  it("Copilot and Claude Code: Anur's block after the person's text, and out again when off", () => {
    const w = standIn();
    for (const id of ["copilot", "claude-code"] as const) {
      const file = setUp(id, w);
      writeFileSync(file, "Be brief.\n");
      expect(wireEverywhere([decision], [id], w)).toContain(file);
      expect(readFileSync(file, "utf8").startsWith("Be brief.\n")).toBe(true);
      expect(readFileSync(file, "utf8")).toContain("- Answer in British English. (Sam)");
      wireEverywhere([decision], [], w);
      expect(readFileSync(file, "utf8")).toBe("Be brief.\n");
    }
  });

  it("Kiro and Grok: a file of Anur's own, gone when off or with the last decision", () => {
    const w = standIn();
    const kiro = setUp("kiro", w);
    const grok = setUp("grok", w);
    wireEverywhere([decision], ["kiro", "grok"], w);
    expect(readFileSync(kiro, "utf8").startsWith("---\ninclusion: always\n---\n")).toBe(true);
    expect(kiro.endsWith(path.join(".kiro", "steering", "anur-decisions.md"))).toBe(true);
    expect(readFileSync(grok, "utf8")).toContain("- Answer in British English. (Sam)");
    expect(grok.endsWith(path.join(".grok", "rules", "anur-decisions.md"))).toBe(true);
    wireEverywhere([decision], ["kiro"], w);
    expect(existsSync(grok)).toBe(false);
    wireEverywhere([], ["kiro"], w);
    expect(existsSync(kiro)).toBe(false);
  });

  it("OpenCode: only in an AGENTS.md the person has; without one, in Claude Code's, which it reads", () => {
    const w = standIn();
    const opencode = setUp("opencode", w);
    const claude = setUp("claude-code", w);
    expect(wireEverywhere([decision], ["opencode"], w)).toEqual([claude]);
    expect(existsSync(opencode)).toBe(false);
    writeFileSync(opencode, "Mine.\n");
    wireEverywhere([decision], ["opencode"], w);
    expect(readFileSync(opencode, "utf8")).toContain("British English");
    // Claude Code switched off and OpenCode reading its own file: Claude's has none left.
    expect(readFileSync(claude, "utf8")).not.toContain("British English");
  });

  it("never writes for an agent that can't be switched on yet", () => {
    const w = standIn();
    const gemini = setUp("gemini-cli", w);
    expect(wireEverywhere([decision], ["gemini-cli"], w)).toEqual([]);
    expect(existsSync(gemini)).toBe(false);
  });
});

describe("switching an agent on or off (Settings → Agents)", () => {
  function fakeInstalls() {
    const done: string[] = [];
    const one = (id: string): AgentInstall => ({
      add: () => {
        done.push(`add ${id}`);
        return Promise.resolve();
      },
      remove: () => {
        done.push(`remove ${id}`);
        return Promise.resolve();
      },
      check: () => Promise.resolve([]),
    });
    const installs = Object.fromEntries(
      AGENT_IDS.filter(runsThreads).map((id) => [id, one(id)]),
    ) as unknown as Installs;
    return { installs, done };
  }

  it("on: its skill and tools, then its decisions; off: both out, the others kept", async () => {
    const w = standIn();
    const kiro = setUp("kiro", w);
    const claude = setUp("claude-code", w);
    const { installs, done } = fakeInstalls();
    const rewire = (on: AgentId[]) => {
      wireEverywhere([decision], on, w);
    };
    await switchAgent({ installs, was: ["claude-code"], rewire }, "kiro", true);
    expect(done).toEqual(["add kiro"]);
    expect(readFileSync(kiro, "utf8")).toContain("British English");
    expect(readFileSync(claude, "utf8")).toContain("British English");
    await switchAgent({ installs, was: ["claude-code", "kiro"], rewire }, "kiro", false);
    expect(done).toEqual(["add kiro", "remove kiro"]);
    expect(existsSync(kiro)).toBe(false);
    expect(readFileSync(claude, "utf8")).toContain("British English");
  });

  it("an agent that can't run threads is left alone", async () => {
    const { installs, done } = fakeInstalls();
    let rewired = false;
    const rewire = () => {
      rewired = true;
    };
    await switchAgent({ installs, was: [], rewire }, "gemini-cli", true);
    expect(done).toEqual([]);
    expect(rewired).toBe(false);
  });
});
