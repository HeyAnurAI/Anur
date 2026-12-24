import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AgyInstall } from "./agy-install.ts";

// Every path under the home is a stand-in's: agy's plugins.
const home = mkdtempSync(path.join(tmpdir(), "anur-agy-install-"));
process.env.HOME = home;

const APP = "/Applications/Anur.app/Contents/MacOS/Anur";
const plugin = path.join(home, ".gemini", "config", "plugins", "anur");
const at = (rel: string) => path.join(plugin, rel);

function agy(release = true, node = APP) {
  return new AgyInstall({
    dir: mkdtempSync(path.join(tmpdir(), "anur-agy-data-")),
    node,
    hook: "/Applications/Anur.app/Contents/Resources/hook.js",
    mcp: { type: "stdio", command: node, args: ["mcp-server.js"], env: { ANUR_TERMINAL: "t" } },
    skillFiles: { "SKILL.md": "# anur\n" },
    release,
  });
}

describe("Anur in Antigravity", () => {
  it("is one plugin: its manifest, hook, skill and server, and nothing once switched off", async () => {
    const install = agy();
    await install.add();
    expect(JSON.parse(readFileSync(at("plugin.json"), "utf8"))).toEqual({ name: "anur" });
    expect(existsSync(at("hooks.json"))).toBe(true);
    expect(readFileSync(at("skills/anur/SKILL.md"), "utf8")).toBe("# anur\n");
    expect(JSON.parse(readFileSync(at("mcp_config.json"), "utf8"))).toEqual({
      mcpServers: { anur: { command: APP, args: ["mcp-server.js"], env: { ANUR_TERMINAL: "t" } } },
    });
    expect(await install.check()).toEqual([]);
    // The decisions kept for everywhere live in the same folder, and go with it.
    writeFileSync(at("plugin.json"), "{}");
    writeFileSync(at("skills/anur/SKILL.md"), "old");
    expect(await install.check()).toEqual(["hook", "skill"]);
    await install.remove();
    expect(existsSync(plugin)).toBe(false);
  });

  it("is left alone by a dev build while the released app's still works", async () => {
    // The app the plugin names must exist for a dev build to leave it.
    const released = process.execPath;
    await agy(true, released).add();
    const before = readFileSync(at("mcp_config.json"), "utf8");
    const dev = agy(false, "/dev/electron");
    await dev.add();
    expect(await dev.check()).toEqual([]);
    expect(readFileSync(at("mcp_config.json"), "utf8")).toBe(before);
    await dev.remove();
    expect(existsSync(at("mcp_config.json"))).toBe(true);
  });
});
