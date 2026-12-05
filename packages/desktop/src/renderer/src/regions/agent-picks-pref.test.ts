import { describe, expect, it } from "vitest";
import type { SessionOption } from "../../../shared/ipc-contract.ts";
import { loadPicks, savePick, withKept } from "./agent-picks-pref.ts";

const menu = (id: string, current: string, values: string[]): SessionOption => ({
  id,
  name: id,
  current,
  choices: values.map((value) => ({ value, name: value, description: null })),
});

const claude = [
  menu("model", "default", ["default", "opus", "haiku"]),
  menu("effort", "default", ["default", "low", "high"]),
  menu("mode", "default", ["default", "acceptEdits", "plan", "auto"]),
];

function memory(): Pick<Storage, "getItem" | "setItem"> {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

describe("an agent's last picks", () => {
  it("start a new chat in Auto before anything was picked, where the agent offers it", () => {
    expect(withKept(claude, {}).map((o) => o.current)).toEqual(["default", "default", "auto"]);
    const kiro = [menu("mode", "vibe", ["vibe", "plan"])];
    expect(withKept(kiro, {})[0]?.current).toBe("vibe");
  });

  it("are kept per agent and set again, each only while the agent still offers it", () => {
    const store = memory();
    savePick(store, "claude-code", "model", "haiku");
    savePick(store, "claude-code", "mode", "plan");
    savePick(store, "claude-code", "effort", "max");
    savePick(store, "kiro", "model", "claude-opus-5.5");
    const kept = withKept(claude, loadPicks(store, "claude-code"));
    expect(kept.map((o) => o.current)).toEqual(["haiku", "default", "plan"]);
    expect(loadPicks(store, "kiro")).toEqual({ model: "claude-opus-5.5" });
  });

  it("read nothing from storage that isn't theirs", () => {
    const store = memory();
    store.setItem("anur.agentPicks", "not json");
    expect(loadPicks(store, "claude-code")).toEqual({});
  });
});
