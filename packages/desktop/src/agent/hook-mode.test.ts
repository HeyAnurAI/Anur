import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const hook = path.join(import.meta.dirname, "hook.ts");

/** The real hook program's answer to one Write, in the given mode. */
async function answer(mode: string, file: string) {
  const root = await mkdtemp(path.join(tmpdir(), "anur-hook-mode-"));
  const folder = path.join(root, "folder");
  const config = path.join(root, "config.json");
  await writeFile(
    config,
    JSON.stringify({
      folder,
      anurDir: path.join(folder, ".anur"),
      thread: "t1",
      log: path.join(root, "log.jsonl"),
      copies: path.join(root, "copies", "t1"),
      copiesRoot: path.join(root, "copies"),
    }),
  );
  const out = execFileSync(process.execPath, [hook, config], {
    input: JSON.stringify({
      hook_event_name: "PreToolUse",
      tool_name: "Write",
      tool_input: { file_path: path.join(folder, file), content: "# Brief\n" },
      cwd: folder,
      permission_mode: mode,
    }),
    encoding: "utf8",
  });
  const said = (out ? JSON.parse(out) : {}) as {
    hookSpecificOutput?: { permissionDecision?: string; updatedInput?: { file_path?: string } };
  };
  return { root, ...said.hookSpecificOutput };
}

describe("the hook in each mode", () => {
  it("allows a new note pointed at the working copy in auto, where auto's check can block it", async () => {
    const a = await answer("auto", "Brief.md");
    expect(a.permissionDecision).toBe("allow");
    expect(a.updatedInput?.file_path).toBe(path.join(a.root, "copies", "t1", "Brief.md"));
  });

  it("leaves the call to the mode everywhere else", async () => {
    for (const mode of ["default", "plan", "acceptEdits"]) {
      const a = await answer(mode, "Brief.md");
      expect(a.permissionDecision).toBeUndefined();
      expect(a.updatedInput?.file_path).toBe(path.join(a.root, "copies", "t1", "Brief.md"));
    }
  });

  it("still refuses what it refuses in auto: Anur's own folder", async () => {
    const a = await answer("auto", ".anur/state.md");
    expect(a.permissionDecision).toBe("deny");
  });
});
