/**
 * The run pipeline's contract between hosts: the same run, gathered from the
 * Mac's thread lines and from the web's saved thread, shows the same on its
 * box. Each host only gathers facts; the pipeline's Check stage decides, so a
 * host that works the state out itself, or gathers a fact differently, fails here.
 */
import type { RunOutcome, ThreadLine } from "@anur/core";
import { describe, expect, it } from "vitest";
import { actionOf as macState } from "../../desktop/src/main/threads/turn-notes.ts";
import type { ThreadItem } from "../../desktop/src/shared/ipc-contract.ts";
import type { Item, Thread } from "./saved.ts";
import { actionOf as webState } from "./threads.ts";

type Step = { title: string; status: string };
type Run = {
  busy: boolean;
  steps: Step[];
  reply?: string;
  outcome?: RunOutcome;
  ended?: "done" | "stopped" | { error: string };
};

/** The run as the Mac records it: thread lines and the chat's items. */
function onMac(r: Run) {
  const lines = [
    { kind: "turn", turn: "u", event: "start" },
    ...(r.outcome
      ? [
          {
            kind: "run-outcome",
            turn: "u",
            outcome: r.outcome.kind,
            note: r.outcome.note,
            send: r.outcome.send,
          },
        ]
      : []),
    ...(r.ended
      ? [
          {
            kind: "turn",
            turn: "u",
            event: "end",
            stopReason:
              r.ended === "stopped"
                ? "cancelled"
                : typeof r.ended === "object"
                  ? `error: ${r.ended.error}`
                  : "end_turn",
          },
        ]
      : []),
  ] as unknown as ThreadLine[];
  const items = [
    ...r.steps.map((s) => ({ kind: "tool", ...s })),
    ...(r.reply ? [{ kind: "message", role: "agent", text: r.reply }] : []),
  ] as unknown as ThreadItem[];
  return macState(lines, r.busy, undefined, items);
}

/** The same run as the web saves it. */
function onWeb(r: Run) {
  const items: Item[] = [
    ...r.steps.map((s): Item => ({
      kind: "tool",
      turn: "u",
      toolUse: s.title,
      title: s.title,
      status: s.status,
    })),
    ...(typeof r.ended === "object"
      ? [{ kind: "error", turn: "u", text: r.ended.error } as Item]
      : []),
    ...(r.reply ? [{ kind: "message", turn: "u", role: "agent", text: r.reply } as Item] : []),
  ];
  const thread = {
    id: "t",
    box: "b",
    title: "Execute: Launch",
    purpose: "build",
    items,
    outcome: r.outcome ? { turn: "u", ...r.outcome } : null,
    ended: r.ended ? { turn: "u", how: typeof r.ended === "object" ? "error" : r.ended } : null,
  } as unknown as Thread;
  return webState(thread, r.busy ? "u" : null, false);
}

const gmail = "mcp__claude_ai_Gmail__send_email";
const RUNS: [string, Run][] = [
  ["running on a step", { busy: true, steps: [{ title: gmail, status: "in_progress" }] }],
  [
    "reported as waiting on the person",
    {
      busy: false,
      steps: [{ title: gmail, status: "completed" }],
      outcome: { kind: "needs_you", note: "Draft ready", send: "the draft to Arjun" },
      ended: "done",
    },
  ],
  [
    "stopped by the person",
    { busy: false, steps: [{ title: "Read", status: "completed" }], ended: "stopped" },
  ],
  ["failed with an error", { busy: false, steps: [], ended: { error: "No Gmail" } }],
  [
    "ended saying it couldn't",
    { busy: false, steps: [], reply: "I couldn't reach Gmail.", ended: "done" },
  ],
  [
    "done in a service",
    { busy: false, steps: [{ title: gmail, status: "completed" }], ended: "done" },
  ],
];

describe("a run shows the same on the Mac and on the web", () => {
  it.each(RUNS)("%s", (_, run) => {
    expect(onWeb(run)).toEqual(onMac(run));
  });
});
