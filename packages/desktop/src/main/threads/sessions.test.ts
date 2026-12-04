import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ToHost } from "../../agent/protocol.ts";
import { CommittedDecisions } from "../committed-decisions.ts";
import { SectionVersions } from "../folder/versions.ts";
import type { AgentHub } from "./hub.ts";
import { THINKING_TOOLS } from "../../agent/thinking-tools.ts";
import { Threads } from "./threads.ts";

const DOC = `# Plan

Ship in March.

## Risks

The host is untested.

## Budget

Two people.
`;
const risks = { index: 1, path: ["Plan", "Risks"] };
const budget = { index: 2, path: ["Plan", "Budget"] };

let open: Threads | null = null;
afterEach(async () => {
  await open?.close();
  open = null;
});

async function make(committed: boolean, person: string | null = "harshit") {
  const folder = await mkdtemp(path.join(tmpdir(), "anur-reach-"));
  const versions = new SectionVersions(folder, "dev1");
  const sent: ToHost[] = [];
  const hub = {
    status: () => ({
      id: "claude-code",
      connected: true,
      reason: null,
      agent: { agent: "2.1.326", adapter: "0.107.3" },
    }),
    route: () => undefined,
    drop: () => undefined,
    send: (m: ToHost) => sent.push(m),
  } as unknown as AgentHub;
  // The person's identity comes from git or gh; CI has neither, so the test sets it.
  const store = new CommittedDecisions(folder, "dev1", () => Promise.resolve(person));
  open = new Threads({
    folder,
    device: "dev1",
    appSupport: path.join(folder, "..", `${path.basename(folder)}-support`),
    hub,
    hookScript: "/x/hook.js",
    node: "/x/node",
    locate: (rel, text) => versions.locate(rel, text),
    emit: () => undefined,
    previewsChanged: () => undefined,
    defaultAgent: () => "claude-code",
    ...(committed
      ? {
          committed: {
            keep: store.keep.bind(store),
            drop: store.drop.bind(store),
            revise: store.revise.bind(store),
            keepFor: store.keepFor.bind(store),
            collected: () => store.all([]),
          },
        }
      : {}),
  });
  return { t: open, sent };
}

describe("a decision for the whole doc", () => {
  // Through the folder's committed decisions when the person has a git or gh
  // identity; through the doc's own chats when they have none.
  for (const person of ["harshit", null])
    it(`reaches a sibling section's new chat, ${person ? "with" : "without"} a git identity`, async () => {
      const { t, sent } = await make(true, person);
      const a = await t.start("plan.md", DOC, risks, "No, the price is ₹749 a month, not ₹999.");
      if (a.kind !== "started") throw new Error(a.reason);
      const tool = (
        t as unknown as {
          tool: (th: string, n: string, args: unknown) => Promise<{ text?: string }>;
        }
      ).tool.bind(t);
      const noted = await tool(a.thread.id, "anur_note_decision", {
        quote: "No, the price is ₹749 a month, not ₹999.",
        decision: "Price is ₹749 a month.",
        instead: "₹999 a month",
        confidence: 0.95,
      });
      expect(noted.text).toMatch(/Recorded/);
      const b = await t.start("plan.md", DOC, budget, "What's our price?");
      if (b.kind !== "started") throw new Error(b.reason);
      const asked = sent.filter((m) => m.type === "prompt").at(-1);
      const text = asked?.type === "prompt" ? asked.text : "";
      expect(text).toContain("₹749");
      // Once, though both the committed copy and the chat's own carry it.
      expect(text.split("Price is ₹749 a month.").length - 1).toBe(1);
    });
});

describe("a session's tools", () => {
  it("are the thinking list for a chat, and all of them for an Execute or Fact-check", async () => {
    const { t, sent } = await make(true);
    const prompts = () => sent.filter((m) => m.type === "prompt");
    const chat = await t.start("plan.md", DOC, risks, "What could go wrong?");
    if (chat.kind !== "started") throw new Error(chat.reason);
    const first = prompts().at(-1);
    expect(first?.type === "prompt" ? first.spec.tools : "none").toEqual(THINKING_TOOLS);
    for (const purpose of ["build", "check"] as const) {
      const run = await t.start("plan.md", DOC, budget, "-", undefined, [], purpose);
      if (run.kind !== "started") throw new Error(run.reason);
      const asked = prompts().at(-1);
      expect(asked?.type === "prompt" ? asked.spec.tools : "none").toBeUndefined();
    }
  });
});
