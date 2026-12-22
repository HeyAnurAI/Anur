import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  codexHookLine,
  codexHooks,
  codexTrust,
  readCodexTrust,
  writeCodexTrust,
} from "./codex-hooks.ts";

const line = codexHookLine("/Apps/Anur's/Anur", "/x/hook.js", "/data/codex");

/** Anur's two hooks as Codex lists them, each with the trust it reports. */
const listed = (trust: string, more: Record<string, unknown> = {}) => ({
  cwd: "/data/codex",
  hooks: [
    {
      key: "<session-flags>/config.toml:session_start:0:0",
      eventName: "sessionStart",
      handlerType: "command",
      command: line,
      enabled: true,
      currentHash: "sha256:start",
      trustStatus: trust,
      ...more,
    },
    {
      key: "<session-flags>/config.toml:pre_tool_use:0:0",
      eventName: "preToolUse",
      handlerType: "command",
      command: line,
      enabled: true,
      currentHash: "sha256:tool",
      trustStatus: trust,
      ...more,
    },
  ],
});

describe("Anur's hook in Codex's start-up flags", () => {
  it("runs the hook program as Node, told it's Codex's and where its folder is", () => {
    expect(line).toBe(
      "/usr/bin/env ELECTRON_RUN_AS_NODE=1 '/Apps/Anur'\\''s/Anur' '/x/hook.js' --codex '/data/codex'",
    );
    // Anur Connect's host is Bun's.
    expect(codexHookLine("/c", "/h.js", "/d", { BUN_BE_BUN: "1" })).toBe(
      "/usr/bin/env BUN_BE_BUN=1 '/c' '/h.js' --codex '/d'",
    );
  });

  it("names a start hook and one before every tool call, which blocks the call if it fails", () => {
    expect(codexHooks(line)).toEqual({
      SessionStart: [{ hooks: [{ type: "command", command: line, timeout: 10 }] }],
      PreToolUse: [
        {
          matcher: "*",
          hooks: [{ type: "command", command: line, timeout: 10, onFailure: "block" }],
        },
      ],
    });
  });

  it("carries the hashes Codex is to trust, as its config keeps them", () => {
    expect(codexHooks(line, { "k:0:0": "sha256:a" }).state).toEqual({
      "k:0:0": { trusted_hash: "sha256:a" },
    });
  });
});

describe("what Codex says of Anur's hooks", () => {
  it("is ready once it trusts both", () => {
    expect(codexTrust(listed("trusted"), line)).toEqual({ ready: true });
  });

  it("gives the hashes to trust when it doesn't yet, or when Anur's hook changed", () => {
    const want = {
      trust: {
        "<session-flags>/config.toml:session_start:0:0": "sha256:start",
        "<session-flags>/config.toml:pre_tool_use:0:0": "sha256:tool",
      },
    };
    expect(codexTrust(listed("untrusted"), line)).toEqual(want);
    expect(codexTrust(listed("modified"), line)).toEqual(want);
  });

  it("fails when Codex didn't load them, as when only managed hooks may run", () => {
    expect(codexTrust({ hooks: [] }, line)).toMatchObject({
      fail: expect.stringMatching(/didn't load Anur's hook/) as unknown,
    });
    // Another program's hooks are never taken for Anur's.
    const other = listed("trusted", { command: "/usr/bin/true" });
    expect(codexTrust(other, line)).toMatchObject({ fail: expect.any(String) as unknown });
  });

  it("fails when its hook is switched off there", () => {
    expect(codexTrust(listed("trusted", { enabled: false }), line)).toMatchObject({
      fail: expect.stringMatching(/switched off in Codex/) as unknown,
    });
  });
});

describe("the hashes kept between starts", () => {
  it("are kept for the very line they were given for, and for no other", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "anur-codex-"));
    expect(await readCodexTrust(dir, line)).toEqual({});
    await writeCodexTrust(dir, line, { k: "sha256:a" });
    expect(await readCodexTrust(dir, line)).toEqual({ k: "sha256:a" });
    // The app moved: its line differs, and the old hashes would trust nothing.
    expect(await readCodexTrust(dir, `${line} `)).toEqual({});
  });
});
