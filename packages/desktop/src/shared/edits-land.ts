import type { SessionOption } from "./ipc-contract.ts";

/**
 * Whether an agent's edits change the doc as they land, or wait as
 * proposals: the thread's mode decides. A mode that acts without asking
 * (auto, accept edits, bypass) lands them, each noted with Undo; the
 * default, which asks, and plan mode keep them as proposals. Options are
 * always the person's to pick, whatever the mode.
 */
// OpenCode's "build" edits without asking, as its plan mode doesn't edit (2026-12-08).
// Codex's "workspace-write", "agent" and "agent-full-access" edit the folder without
// asking; its "read-only" asks first (2026-12-22).
// Antigravity's "accept-edits" edits the folder without asking, as its "auto" does (2026-12-24).
const LANDS = new Set([
  "auto",
  "acceptEdits",
  "accept-edits",
  "bypassPermissions",
  "dontAsk",
  "build",
  "workspace-write",
  "agent",
  "agent-full-access",
]);

export function editsLand(options: readonly SessionOption[] | undefined): boolean {
  const mode =
    options?.find((o) => o.choices.some((c) => c.value === "plan")) ??
    // Codex's modes have no plan among them: its plan is a separate switch.
    options?.find((o) => o.choices.some((c) => c.value === "agent-full-access"));
  return !!mode && LANDS.has(mode.current);
}
