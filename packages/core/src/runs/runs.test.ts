import { describe, expect, it } from "vitest";
import {
  actionPrompt,
  askPrompt,
  outcomeState,
  planPrompt,
  REPORT_RUN,
  statusAfterRun,
  stepName,
} from "./runs.ts";

describe("runs, shared by the Mac and the web map", () => {
  it("asks both for the same report, and to act as Claude Code would", () => {
    for (const host of ["doc", "map"] as const) {
      const p = actionPrompt("build", "Email Arjun", "", host);
      expect(p).toContain(REPORT_RUN);
      expect(p).toContain("as Claude Code would when asked");
      expect(p).toContain("they send it with Send");
    }
  });

  it("judges a step of a plan on the step, not the whole box (31.18)", () => {
    for (const host of ["doc", "map"] as const) {
      const step = actionPrompt("build", "Haiku corner", "Write the first poem", host);
      expect(step).toContain("done once what the person adds is done");
      expect(step).not.toContain("done only if everything the section asks for is done");
      const box = actionPrompt("build", "Haiku corner", "", host);
      expect(box).toContain("done only if everything the section asks for is done");
    }
  });

  it("never tells the web's agent about folders or working copies", () => {
    for (const p of [
      actionPrompt("build", "X", "", "map"),
      actionPrompt("check", "X", "", "map"),
      planPrompt("X", "", "map"),
      askPrompt("/deeper", "map"),
    ]) {
      expect(p).not.toMatch(/working copy|folder|anur_offer_options|anur_report_check/);
    }
    expect(planPrompt("X", "", "map")).toContain("offer_options under that box");
  });

  it("maps each outcome to a state and a status", () => {
    expect(statusAfterRun("done", null)).toBe("done");
    expect(statusAfterRun("blocked", "pending")).toBe("blocked");
    // The status is the one place a run's result shows (2026-12-19).
    expect(statusAfterRun("nothing", "pending")).toBe("done");
    // An empty task with nothing to do was asked nothing: left as it was (31.16).
    expect(statusAfterRun("nothing", "pending", true)).toBe("pending");
    expect(statusAfterRun("done", "pending", true)).toBe("done");
    expect(statusAfterRun("needs_you", "pending")).toBe("blocked");
    expect(statusAfterRun("partial", null)).toBe("in_progress");
    expect(outcomeState({ kind: "needs_you", note: "", send: "the draft" }, "").state).toBe(
      "needs",
    );
    expect(outcomeState({ kind: "blocked", note: "No Gmail", send: null }, "").detail).toBe(
      "No Gmail",
    );
  });

  it("names Anur's own steps on both, and services by name", () => {
    expect(stepName("mcp__anur__anur_read_section")).toBe("Read section");
    expect(stepName("mcp__map__anur_report_run")).toBe("Report run");
    expect(stepName("mcp__map__change_map")).toBe("Change map");
    expect(stepName("mcp__claude_ai_Gmail__send_email")).toBe("Gmail: send email");
  });
});
