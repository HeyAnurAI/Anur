/**
 * The run pipeline's stages, held to their contracts, and Anur's prompts held
 * to the pipeline: a rule code now enforces never comes back as words the
 * agent must remember, and the prompts never quietly grow.
 */
import { describe, expect, it } from "vitest";
import { buildBundle } from "../../context/bundle.ts";
import { buildSectionTree } from "../../sections/tree.ts";
import { next, policy, runStart, runState, type RunFacts, type RunKind } from "./index.ts";

const HOSTS = ["doc", "map"] as const;
const KINDS: RunKind[] = ["build", "check", "plan", "ask", "chat"];

describe("Context: how a run starts", () => {
  it("asks, shows and names every kind of run on both hosts", () => {
    for (const host of HOSTS)
      for (const kind of KINDS) {
        const s = runStart({ kind, box: "Launch", note: "by Friday", host });
        expect(s.prompt).toContain(kind === "chat" || kind === "ask" ? "by Friday" : "Launch");
        expect(s.title === null).toBe(kind !== "build" && kind !== "check");
      }
    expect(runStart({ kind: "build", box: "Launch", note: "", host: "doc" }).shown).toBe("Execute");
    expect(runStart({ kind: "plan", box: "Launch", note: "/plan", host: "map" }).shown).toBe(
      "/plan",
    );
  });
});

// AGENTS.md, the first rule: "never less able". Policy may ask the person; it never refuses.
const NEVER_REFUSED = ["mode", "ask"];
const CALLS = [
  "Read",
  "Write",
  "Edit",
  "Bash",
  "WebFetch",
  "mcp__claude_ai_Gmail__send_email",
  "mcp__claude_ai_Linear__create_issue",
  "mcp__anur__anur_set_mark",
];

describe("Context: a step of a plan", () => {
  it("builds on what the steps before it made, and adds nothing when there were none", () => {
    const alone = runStart({ kind: "build", box: "Email Sam", note: "", host: "doc" }).prompt;
    const after = runStart({
      kind: "build",
      box: "Email Sam",
      note: "",
      host: "doc",
      earlier: [
        {
          task: "File the bug",
          outcome: "done",
          note: "Filed WEB-12",
          reply: "https://linear.app/x/issue/WEB-12",
        },
      ],
    }).prompt;
    expect(after.startsWith(alone)).toBe(true);
    expect(after).toContain("File the bug (done): Filed WEB-12");
    expect(after).toContain("https://linear.app/x/issue/WEB-12");
  });
});

describe("Policy: what goes without asking", () => {
  it.each(CALLS)("never refuses %s, whatever the mode allows", (tool) => {
    expect(NEVER_REFUSED).toContain(policy.decide({ tool, input: {} }).kind);
  });

  it("leaves every call to the person's mode, as today", () => {
    expect(policy.decide({ tool: "mcp__claude_ai_Gmail__send_email", input: {} })).toEqual({
      kind: "mode",
    });
  });
});

describe("Check: what a run's box shows", () => {
  const facts = (over: Partial<RunFacts>): RunFacts => ({
    planWaiting: null,
    asking: false,
    busy: false,
    steps: [],
    made: 0,
    outcome: null,
    ended: null,
    lastReply: null,
    ...over,
  });
  it("follows its report over any guess", () => {
    const outcome = { kind: "blocked" as const, note: "No Gmail access", send: null };
    expect(runState(facts({ outcome, lastReply: "All done!" }))).toMatchObject({
      state: "failed",
      detail: "No Gmail access",
    });
  });
  it("waits on a plan before anything else", () => {
    const planWaiting = { request: "r", option: "o" };
    expect(runState(facts({ planWaiting, busy: true })).detail).toBe("Plan waiting");
  });
  it("counts what it made and did in services when it ends unreported", () => {
    const steps = [{ title: "mcp__claude_ai_Gmail__send_email", status: "completed" }];
    expect(runState(facts({ steps, made: 2 })).detail).toBe("2 docs · 1 in services");
  });
});

describe("Next: what a run leaves behind", () => {
  it("goes on to a plan's next task only after one that ended well", () => {
    const report = (kind: "done" | "needs_you" | "blocked") => ({ kind, note: "", send: null });
    expect(next.goesOn({ state: "done", outcome: report("done") })).toBe(true);
    expect(next.goesOn({ state: "needs", outcome: report("needs_you") })).toBe(false);
    expect(next.goesOn({ state: "failed", outcome: report("blocked") })).toBe(false);
    expect(next.goesOn({ state: "stopped" })).toBe(false);
    expect(next.goesOn({ state: "needs" })).toBe(false);
  });

  it("sets the box's status from how it ended, and waits for the person", () => {
    expect(next.after("done", "in_progress")).toEqual({ status: "done", then: { kind: "wait" } });
    expect(next.after("nothing", "pending").status).toBe("pending");
    expect(next.after("partial", null).status).toBe("in_progress");
  });
});

/**
 * Rules the pipeline now enforces in code: once one moves out of a prompt,
 * its wording goes here, and no prompt may say it again.
 */
const ENFORCED_IN_CODE: string[] = [];

/** Today's prompt sizes, in characters: a prompt may shrink, never grow past these. */
const BUDGET: Record<string, number> = {
  "doc build": 2780,
  "doc check": 769,
  "doc plan": 911,
  "doc ask": 447,
  "map build": 1501,
  "map check": 452,
  "map plan": 904,
  "map ask": 438,
  /** What every chat on the Mac starts with, around a one-line section. */
  bundle: 5634,
};

describe("the prompts hold to the pipeline", () => {
  const doc = "# T\n\n## S\n\nx\n";
  const prompts: [string, string][] = [
    ...HOSTS.flatMap((host) =>
      (["build", "check", "plan", "ask"] as const).map((kind): [string, string] => [
        `${host} ${kind}`,
        runStart({ kind, box: "B", note: "", host }).prompt,
      ]),
    ),
    [
      "bundle",
      buildBundle({
        text: doc,
        tree: buildSectionTree(doc, { fileName: "t.md" }),
        index: 1,
        docPath: "t.md",
      }).markdown,
    ],
  ];

  it.each(prompts)("%s stays within its budget", (name, text) => {
    expect(text.length).toBeLessThanOrEqual(BUDGET[name] ?? 0);
  });

  it.each(prompts)("%s never asks for what code now does", (_, text) => {
    expect(ENFORCED_IN_CODE.filter((rule) => text.includes(rule))).toEqual([]);
  });
});
