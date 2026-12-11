import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { copilotHome, copilotHookFile } from "../agent/copilot-hook.ts";
import { kiroHooksDir } from "../agent/kiro-hook.ts";
import { AGENT_IDS } from "../shared/agents.ts";
import { knownFiles } from "./agents/decisions.ts";
import { opencodeHome } from "./agents/opencode-install.ts";
import { checkHomeFor, HOME_VARIABLES } from "./check-home.ts";
import { claudeHome } from "./claude-skill/install.ts";
import { shimPath } from "./pre-commit-shim.ts";

const temp = () => "/tmp/anur-check-home-x";

describe("a check run's home is a stand-in (2026-12-11)", () => {
  it("outside check mode, nothing changes", () => {
    expect(checkHomeFor({}, "darwin", temp)).toBeNull();
  });

  it("a throwaway home, else the shared profile's, else ANUR_CHECK_HOME", () => {
    expect(checkHomeFor({ ANUR_SCREENSHOT: "x.png" }, "darwin", temp)).toMatchObject({
      home: "/tmp/anur-check-home-x",
      throwaway: true,
    });
    expect(
      checkHomeFor({ ANUR_SCREENSHOT: "x.png", ANUR_CHECK_PROFILE: "/p" }, "darwin", temp),
    ).toMatchObject({ home: "/p/home", throwaway: false });
    expect(
      checkHomeFor(
        { ANUR_SCREENSHOT: "x.png", ANUR_CHECK_PROFILE: "/p", ANUR_CHECK_HOME: "/h" },
        "darwin",
        temp,
      ),
    ).toMatchObject({ home: "/h", throwaway: false });
  });

  it("Windows reads the home from USERPROFILE, so that moves too", () => {
    expect(checkHomeFor({ ANUR_SCREENSHOT: "x" }, "win32", temp)?.env.USERPROFILE).toBe(
      "/tmp/anur-check-home-x",
    );
  });

  it("every agent's own home variable is unset, so none points into the person's home", () => {
    const c = checkHomeFor(
      { ANUR_SCREENSHOT: "x", CLAUDE_CONFIG_DIR: "/real/.claude", GROK_HOME: "/real/.grok" },
      "darwin",
      temp,
    );
    for (const v of [
      "CLAUDE_CONFIG_DIR",
      "GROK_HOME",
      "COPILOT_HOME",
      "CODEX_HOME",
      "XDG_CONFIG_HOME",
    ])
      expect(c?.env[v]).toBeNull();
    expect(HOME_VARIABLES.length).toBeGreaterThanOrEqual(5);
  });

  it("with it applied, no place Anur writes under the home is the person's", () => {
    const real = os.homedir();
    const c = checkHomeFor({ ...process.env, ANUR_SCREENSHOT: "x" }, process.platform, temp);
    if (!c) throw new Error("no check home");
    const was = { ...process.env };
    try {
      for (const [k, v] of Object.entries(c.env)) {
        if (v === null) Reflect.deleteProperty(process.env, k);
        else process.env[k] = v;
      }
      const places = [
        os.homedir(),
        shimPath(),
        claudeHome().claudeDir,
        claudeHome().claudeConfig,
        opencodeHome(),
        copilotHome(),
        copilotHookFile(),
        kiroHooksDir(),
        ...knownFiles().flatMap((f) => [f.home, f.file]),
      ];
      expect(places.length).toBeGreaterThan(AGENT_IDS.length);
      for (const p of places) {
        expect(p.startsWith(c.home + path.sep) || p === c.home, p).toBe(true);
        expect(p.startsWith(real + path.sep), p).toBe(false);
      }
    } finally {
      for (const k of Object.keys(process.env))
        if (!(k in was)) Reflect.deleteProperty(process.env, k);
      Object.assign(process.env, was);
    }
  });

  it("main loads it before any other module", () => {
    const main = readFileSync(path.join(import.meta.dirname, "index.ts"), "utf8");
    const first = /^import\s[^;]*?from\s+"([^"]+)"|^import\s+"([^"]+)"/m.exec(main);
    expect(first?.[1] ?? first?.[2]).toBe("./check-home.ts");
  });
});
