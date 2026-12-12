import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TERMINAL_TOOLS } from "../../agent/tool-list.ts";
import { terminalHandler, type TerminalDeps } from "./terminal.ts";

/** A terminal session presses Execute on a box as an in-app chat does (2026-12-12). */
function setup(runs: boolean) {
  const folder = mkdtempSync(path.join(tmpdir(), "anur-term-run-"));
  writeFileSync(path.join(folder, "lead.md"), "# Lead\n\n## 1. A new lead arrives\n");
  const asked: { id: number; rel: string; call: unknown }[] = [];
  const deps = {
    front: () => ({ folder, docs: ["lead.md"], webContentsId: 7 }),
    ...(runs
      ? {
          runAction: (id: number, rel: string, call: unknown) => {
            asked.push({ id, rel, call });
            return Promise.resolve({ ok: true, says: "Execute: 1. A new lead arrives" });
          },
        }
      : {}),
  } as unknown as TerminalDeps;
  return { call: terminalHandler(deps), asked };
}

describe("anur_run_action from a terminal", () => {
  it("is offered to terminal sessions, on a doc", () => {
    const tool = TERMINAL_TOOLS.find((t) => t.name === "anur_run_action");
    expect(tool?.description).toContain("box.execute");
    expect((tool?.inputSchema as { required: string[] }).required).toEqual(["doc", "action"]);
  });

  it("runs the action on the doc's box in the front window", async () => {
    const { call, asked } = setup(true);
    const r = await call("anur_run_action", {
      doc: "lead",
      action: "box.execute",
      boxes: ["1. A new lead arrives"],
      text: "only as a draft",
    });
    expect(r).toEqual({ text: "Done: Execute: 1. A new lead arrives. Say so in a few words." });
    expect(asked).toEqual([
      {
        id: 7,
        rel: "lead.md",
        call: {
          action: "box.execute",
          value: null,
          text: "only as a draft",
          boxes: ["1. A new lead arrives"],
        },
      },
    ]);
  });

  it("says Anur must be open when it's closed", async () => {
    const { call } = setup(false);
    const r = await call("anur_run_action", { doc: "lead", action: "box.execute" });
    expect(r).toEqual({
      error: "Anur is closed, so it can't run an action. Ask the person to open Anur.",
    });
  });
});
