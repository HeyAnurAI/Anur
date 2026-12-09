import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { runNews, runsLine, runsSince, type RunNow } from "./voice-runs.ts";

const run = (
  id: string,
  task: string,
  startedAt: string,
  action: ThreadView["action"],
  busy = false,
  purpose: ThreadView["purpose"] = "build",
) => ({ id, path: ["Launch", task], title: task, startedAt, action, busy, purpose }) as ThreadView;
const ended = (
  state: "done" | "needs" | "failed" | "stopped",
  kind?: "done" | "needs_you" | "blocked",
  note = "",
) => ({ state, detail: "", ask: null, outcome: kind ? { kind, note, send: null } : null });

describe("voice runs", () => {
  const threads = [
    run("old", "Old task", "2026-12-09T09:00:00Z", ended("done")),
    run("a", "Run sheet", "2026-12-09T10:01:00Z", ended("done", "done", "Drafted beside the doc.")),
    run("b", "Launch email", "2026-12-09T10:02:00Z", null, true),
    run(
      "c",
      "Load test",
      "2026-12-09T10:03:00Z",
      ended("done", "needs_you", "Needs the staging key."),
    ),
    run("chat", "A chat", "2026-12-09T10:04:00Z", null, false, null),
  ];
  const since = "2026-12-09T10:00:00Z";

  it("lists the runs started since voice came on, not earlier ones or plain chats", () => {
    const runs = runsSince(threads, since);
    expect(runs.map((r) => `${r.task}:${r.state}`)).toEqual([
      "Run sheet:done",
      "Launch email:working",
      "Load test:needs",
    ]);
    expect(runsLine(runs)).toBe(
      '"Run sheet": done (Drafted beside the doc.); "Launch email": still working; "Load test": waiting on the person (Needs the staging key.)',
    );
    expect(runsLine([])).toBe("");
  });

  it("says a run has ended once, and not one that was over when first seen", () => {
    const was = new Map<string, RunNow["state"]>();
    // First look: one already done, one working. Nothing is news.
    expect(runNews(was, runsSince(threads.slice(1, 3), since))).toEqual([]);
    const later = [
      threads[1] as ThreadView,
      run("b", "Launch email", "2026-12-09T10:02:00Z", ended("done", "done")),
    ];
    expect(runNews(was, runsSince(later, since))).toEqual(["Launch email is done."]);
    expect(runNews(was, runsSince(later, since))).toEqual([]);
  });

  it("names what needs the person, and puts several done in one sentence", () => {
    const was = new Map<string, RunNow["state"]>([
      ["a", "working"],
      ["b", "working"],
      ["c", "working"],
    ]);
    const all = [
      threads[1] as ThreadView,
      run("b", "Launch email", "2026-12-09T10:02:00Z", ended("done")),
      threads[3] as ThreadView,
    ];
    expect(runNews(was, runsSince(all, since))).toEqual([
      "Run sheet and Launch email are done.",
      "Load test needs you.",
    ]);
  });
});
