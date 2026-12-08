import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { checkState } from "./check-state.ts";

const claim = (claim: string, verdict: "holds" | "wrong" | "unsupported" | "missing") => ({
  claim,
  verdict,
  source: "notion.com/pricing",
  note: "",
});
const thread = (items: ThreadView["items"]): ThreadView =>
  ({ id: "t", items, purpose: "check" }) as unknown as ThreadView;
const check = (corrected: boolean) => ({
  kind: "check" as const,
  turn: "1",
  corrected,
  claims: [
    claim("Notion Plus costs $8 a month per seat.", "wrong"),
    claim("Obsidian Sync costs $4 a month.", "holds"),
    claim("Linear was founded in 2019.", "unsupported"),
  ],
});
const used = (undone: boolean) => ({
  kind: "auto-used" as const,
  id: "u",
  doc: "Launch.md",
  sections: [["Launch", "Pricing"]],
  undoable: true,
  undone,
});
const BEFORE =
  "## Pricing\n\n- Notion Plus costs $8 a month per seat.\n- Obsidian Sync costs $4 a month.\n";
const AFTER = BEFORE.replace("$8", "$10");

describe("where a box's last check stands (31.9)", () => {
  it("keeps a wrong claim open while its line is still there and no fix landed", () => {
    const s = checkState(thread([check(true)]), BEFORE);
    expect(s).toMatchObject({ open: 1, fix: "waiting" });
  });

  it("closes it when the fix lands, as Auto does, and opens it again if the fix is undone", () => {
    expect(checkState(thread([check(true), used(false)]), AFTER)).toMatchObject({
      open: 0,
      fix: "applied",
    });
    expect(checkState(thread([check(true), used(true)]), BEFORE)).toMatchObject({
      open: 1,
      fix: "undone",
    });
  });

  it("closes it when the line is fixed by hand", () => {
    expect(checkState(thread([check(false)]), AFTER)).toMatchObject({ open: 0, fix: "none" });
  });

  it("never counts what holds or what only lacks a source", () => {
    const s = checkState(thread([check(false)]), BEFORE);
    expect(s?.problems.map((p) => p.claim.verdict)).toEqual(["wrong"]);
    // A claim with no source is said quietly instead.
    expect(s?.unsourced).toBe(1);
  });

  it("is nothing for a chat with no check", () => {
    expect(checkState(thread([]), BEFORE)).toBeNull();
  });
});

describe("a missing claim (31.9)", () => {
  it("closes once its line is in the box's text, as when its faint fix is kept", () => {
    const missing = {
      ...check(true),
      claims: [claim("Obsidian Sync costs $5 billed monthly", "missing")],
    };
    expect(checkState(thread([missing]), BEFORE)?.open).toBe(1);
    const kept = `${BEFORE}- Obsidian Sync costs $5 billed monthly.\n`;
    expect(checkState(thread([missing]), kept)?.open).toBe(0);
  });
});
