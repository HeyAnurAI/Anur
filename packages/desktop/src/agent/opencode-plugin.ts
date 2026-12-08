import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Anur's guard in OpenCode (spike, 2026-12-08): a plugin in a config folder of
 * Anur's own, which OpenCode loads on top of the person's when Anur's process
 * names it (`OPENCODE_CONFIG_DIR`), so nothing goes into the person's config.
 * Before every tool call it runs Anur's hook program with OpenCode's own call
 * (`--opencode`), then refuses the call (by throwing) or points it at the
 * working copy (by changing its arguments). Each session's thread, and the
 * hook to run, are in the file the adapter writes once OpenCode names it.
 */

/** The folder OpenCode is told to load: Anur's plugin, and nothing else. */
export const opencodeConfigDir = (dir: string) => path.join(dir, "config");

/** The plugin, as plain JavaScript: OpenCode runs it in its own runtime. */
export const OPENCODE_PLUGIN = `// Anur's guard for OpenCode: loaded only by Anur's own OpenCode process.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const DIR = process.env.ANUR_OPENCODE;
const REFUSED = "Anur: this session isn't a thread Anur knows, so its tools are off.";

export const AnurGuard = async ({ directory }) => ({
  event: async ({ event }) => {
    // The start check-in: the session exists, and this plugin runs in it.
    if (!DIR || event.type !== "session.created") return;
    const id = event.properties?.info?.id;
    if (typeof id === "string")
      appendFileSync(
        path.join(DIR, "start.jsonl"),
        JSON.stringify({ at: new Date().toISOString(), session: id, event: "start" }) + "\\n",
      );
  },
  "tool.execute.before": async (input, output) => {
    const id = input.sessionID;
    const file = DIR && /^[\\w.-]+$/.test(id ?? "") ? path.join(DIR, "sessions", id + ".json") : null;
    // A session Anur can't place, such as a sub-agent's: refused rather than unguarded.
    if (!file || !existsSync(file)) throw new Error(REFUSED);
    const { hook } = JSON.parse(readFileSync(file, "utf8"));
    const run = spawnSync(hook.command, [...hook.args, "--opencode"], {
      input: JSON.stringify({
        hook_event_name: "PreToolUse",
        session_id: id,
        tool_name: input.tool,
        tool_input: output.args ?? {},
        tool_use_id: input.callID,
        cwd: directory,
      }),
      encoding: "utf8",
      timeout: 10000,
    });
    // A hook that can't decide refuses.
    if (run.status !== 0) throw new Error((run.stderr || "").trim() || "Anur's hook failed.");
    const said = (run.stdout || "").trim() ? JSON.parse(run.stdout).hookSpecificOutput : null;
    if (said?.permissionDecision === "deny") throw new Error(said.permissionDecisionReason);
    if (said?.updatedInput && output.args) Object.assign(output.args, said.updatedInput);
  },
});
`;

/**
 * Anur's config on top of the person's: OpenCode asks before touching a folder
 * outside the project, and the Mac app's working copies are one (in the app's
 * data). Those land only through Anur, with Undo, so they never ask; nothing
 * else outside the project changes.
 */
export const opencodeConfig = (copiesRoot: string | null) =>
  `${JSON.stringify(
    {
      $schema: "https://opencode.ai/config.json",
      ...(copiesRoot
        ? { permission: { external_directory: { [`${copiesRoot}/**`]: "allow" } } }
        : {}),
    },
    null,
    2,
  )}\n`;

/** Write Anur's OpenCode folder: the plugin and its config, as this app has them now. */
export async function writeOpencodePlugin(dir: string, copiesRoot: string | null): Promise<string> {
  const config = opencodeConfigDir(dir);
  await mkdir(path.join(config, "plugin"), { recursive: true });
  await mkdir(path.join(dir, "sessions"), { recursive: true });
  await writeFile(path.join(config, "plugin", "anur-guard.js"), OPENCODE_PLUGIN);
  await writeFile(path.join(config, "opencode.json"), opencodeConfig(copiesRoot));
  return config;
}
