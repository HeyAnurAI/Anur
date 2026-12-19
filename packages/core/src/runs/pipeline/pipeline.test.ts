/**
 * The run pipeline's stages, held to their contracts, and Anur's prompts held
 * to the pipeline: a rule code now enforces never comes back as words the
 * agent must remember, and the prompts never quietly grow.
 */
import { describe, expect, it } from "vitest";
import { buildBundle } from "../../context/bundle.ts";
import { buildSectionTree } from "../../sections/tree.ts";
import type { RunOutcome } from "../runs.ts";
import {
  findingsInReply,
  mayHaveBeenBuilt,
  next,
  readRunReport,
  RESULT_LINE,
  policy,
  runStart,
  runState,
  usageLimit,
  type RunFacts,
  type RunKind,
} from "./index.ts";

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

  it("carries a note added to a command into its prompt and its chat (31.20)", () => {
    const plan = runStart({
      kind: "plan",
      box: "Launch week",
      note: "/plan\nOnly the paid channels",
      host: "map",
    });
    expect(plan.prompt).toContain("The person adds: Only the paid channels");
    expect(plan.prompt).not.toContain("adds: /plan");
    expect(plan.shown).toBe("/plan\nOnly the paid channels");
    const build = runStart({
      kind: "build",
      box: "Launch week",
      note: "Only LinkedIn",
      host: "map",
    });
    expect(build.shown).toBe("Execute: Only LinkedIn");
    expect(build.prompt).toContain("Only LinkedIn");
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

describe("Context: an Execute on a box never built", () => {
  it("leaves out the word on updating an earlier build only when there can't be one", () => {
    const build = (sectionText?: string) =>
      runStart({
        kind: "build",
        box: "Email Sam",
        note: "",
        host: "doc",
        ...(sectionText === undefined ? {} : { sectionText }),
      }).prompt;
    const EARLIER = "Look first for what an earlier run";
    expect(build("Send Sam the beta link.")).not.toContain(EARLIER);
    expect(build("Send it.\n\nBuilt 5 Dec: the note is in [[Welcome Note]].")).toContain(EARLIER);
    expect(build("See https://beta.example.com")).toContain(EARLIER);
    // When the host can't say, it stays.
    expect(build()).toContain(EARLIER);
    expect(mayHaveBeenBuilt("built: in [the doc](x.md)")).toBe(true);
    expect(mayHaveBeenBuilt("Email Arjun by Friday.")).toBe(false);
    // Anur's own result line, with no link: an id is enough (38.13).
    expect(mayHaveBeenBuilt("File it.\n\nDone 18 Dec: WEB-12")).toBe(true);
  });
});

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
  it("is over once it reports, while its closing reply still streams", () => {
    const outcome = { kind: "done" as const, note: "", send: null };
    expect(runState(facts({ outcome, busy: true })).state).toBe("done");
    expect(runState(facts({ outcome, busy: true, asking: true })).state).toBe("needs");
  });
  it("waits on a plan before anything else", () => {
    const planWaiting = { request: "r", option: "o" };
    expect(runState(facts({ planWaiting, busy: true })).detail).toBe("Plan waiting");
  });
  it("counts what it made and did in services when it ends unreported", () => {
    const steps = [{ title: "mcp__claude_ai_Gmail__send_email", status: "completed" }];
    expect(runState(facts({ steps, made: 2 })).detail).toBe("2 docs · 1 in services");
  });
  it("reads a usage limit apart from other failures, with when it resets (38.25)", () => {
    const resets = new Date(Date.now() + 3_600_000).toISOString();
    const hit = runState(facts({ ended: { how: "error", why: usageLimit.reason(resets) } }));
    expect(hit).toMatchObject({ state: "failed", limit: { resets } });
    expect(hit.detail).toMatch(/^Limit · resets \S/);
    const monthly = runState(facts({ ended: { how: "error", why: usageLimit.reason(null) } }));
    expect(monthly).toMatchObject({
      state: "failed",
      detail: "Usage limit",
      limit: { resets: null },
    });
    // Too many requests stays an ordinary failure, with Retry; a time it can't read waits for the person.
    for (const why of ["Too many requests", "Quota exceeded"])
      expect(runState(facts({ ended: { how: "error", why } })).limit).toBeUndefined();
    expect(usageLimit.of("Usage limit · resets soon")).toEqual({ resets: null });
  });
});

describe("Check: the findings a reply ends with", () => {
  it("reads each Finding line, with its source, and leaves the rest of the reply", () => {
    const reply =
      "Two figures are wrong.\n\nFinding: Splitwise Pro is £2.99 a month. (source: competitors.txt)\n- **Finding:** The beta has 27 flats.";
    expect(findingsInReply(reply)).toEqual({
      text: "Two figures are wrong.",
      findings: [
        { claim: "Splitwise Pro is £2.99 a month.", source: "competitors.txt" },
        { claim: "The beta has 27 flats.", source: null },
      ],
    });
    expect(findingsInReply("No findings here.").findings).toEqual([]);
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
    expect(next.after("nothing", "pending").status).toBe("done");
    expect(next.after("needs_you", "pending").status).toBe("blocked");
    expect(next.after("partial", null).status).toBe("in_progress");
  });

  it("tells an empty task: no text of its own and nothing under it", () => {
    const doc = "# Q\n\n## Empty ◌\n\n## Asked ◌\n\nReply to each.\n\n## Parent ◌\n\n### Child ◌\n";
    const t = buildSectionTree(doc, { fileName: "Q.md" });
    const at = (n: string) => t.sections.find((x) => x.path.at(-1) === n);
    const empty = (n: string) => {
      const node = at(n);
      return node ? next.empty(doc, t, node) : null;
    };
    expect([empty("Empty"), empty("Asked"), empty("Parent")]).toEqual([true, false, false]);
    // Anur's own result line is no text the person asked with.
    const again = "# Q\n\n## Empty ⛔\n\nBlocked 19 Dec: no text to go on\n";
    const t2 = buildSectionTree(again, { fileName: "Q.md" });
    const node = t2.sections.find((x) => x.path.at(-1) === "Empty");
    expect(node ? next.empty(again, t2, node) : null).toBe(true);
    expect(next.after("nothing", "pending", true).status).toBe("pending");
  });

  it("goes on only after a step that ends ✅: partly done holds the plan too", () => {
    const end = (kind: RunOutcome["kind"]) => ({
      state: "done" as const,
      outcome: { kind, note: "", send: null },
    });
    expect(next.goesOn(end("done"))).toBe(true);
    expect(next.goesOn(end("nothing"))).toBe(true);
    expect(next.goesOn(end("partial"))).toBe(false);
    expect(next.goesOn(end("needs_you"))).toBe(false);
    expect(next.goesOn({ state: "done" })).toBe(true);
    expect(next.goesOn({ state: "stopped" })).toBe(false);
  });
});

describe("Next: the box's result line (38.12, 38.13)", () => {
  const when = new Date("2026-12-18T10:00:00Z");
  it("says what the run made, a link as a link and a note as [[note]]", () => {
    expect(
      next.result(
        {
          kind: "done",
          note: "Sent it.",
          send: null,
          made: ["https://linear.app/x/WEB-12", "Launch post.md", "WEB-12"],
        },
        when,
      ),
    ).toBe("Done 18 Dec: <https://linear.app/x/WEB-12>, [[Launch post]], WEB-12");
    expect(next.result({ kind: "partial", note: "One of two filed.", send: null }, when)).toBe(
      "Partly done 18 Dec: One of two filed.",
    );
    expect(next.result({ kind: "nothing", note: "Nothing to do.", send: null }, when)).toBeNull();
  });

  it("puts it at the end of the box's own text, and replaces it on the next run", () => {
    const doc = "# Plan\n\n## File the bug ✅\n\nFile it for Web.\n\n### Email Sam ◌\n";
    const put = (text: string, line: string) => {
      const tree = buildSectionTree(text, { fileName: "Plan.md" });
      const s = tree.sections[1];
      const e = s ? next.resultEdit(text, tree, s, line) : null;
      return e ? text.slice(0, e.from) + e.insert + text.slice(e.to) : text;
    };
    const once = put(doc, "Done 18 Dec: WEB-12");
    expect(once).toBe(
      "# Plan\n\n## File the bug ✅\n\nFile it for Web.\n\nDone 18 Dec: WEB-12\n\n### Email Sam ◌\n",
    );
    expect(put(once, "Done 19 Dec: WEB-13")).toBe(
      once.replace("Done 18 Dec: WEB-12", "Done 19 Dec: WEB-13"),
    );
    // The bare link Anur adds for a note the run made goes: the result line names it.
    const linked = "# Plan\n\n## Write the post ✅\n\nWrite it.\n\n[[Post]]\n\n## Next\n";
    expect(put(linked, "Done 18 Dec: [[Post]]")).toBe(
      "# Plan\n\n## Write the post ✅\n\nWrite it.\n\nDone 18 Dec: [[Post]]\n\n## Next\n",
    );
    // A box with no text of its own, last in the doc.
    expect(put("# Plan\n\n## Ship ◐\n", "Blocked 18 Dec: no team")).toBe(
      "# Plan\n\n## Ship ◐\n\nBlocked 18 Dec: no team\n",
    );
  });

  it("writes a held step's line when the person skipped it or did it (38.11)", () => {
    const when = new Date(2026, 11, 18, 12);
    expect(next.passed("skipped", "no budget", when)).toBe("Skipped 18 Dec: no budget");
    expect(next.passed("done", "", when)).toBe("Done 18 Dec: by hand");
    expect(RESULT_LINE.test("Skipped 18 Dec: no budget")).toBe(true);
  });

  it('writes the month from a fixed list, never the locale\'s "Sept"', () => {
    const line = next.result({ kind: "done", note: "x", send: null }, new Date(2027, 8, 5, 12));
    expect(line).toBe("Done 5 Sep: x");
    expect(RESULT_LINE.test(line ?? "")).toBe(true);
  });

  it("writes a made thing on one line, and leaves bullets alone", () => {
    const when = new Date(2026, 11, 18, 12);
    expect(
      next.result(
        { kind: "done", note: "", send: null, made: ["x\n## Evil ◌", "https://a.b/c d>"] },
        when,
      ),
    ).toBe("Done 18 Dec: x ## Evil ◌, <https://a.b/cd>");
    const doc = "# T\n\n###### Six\n\n- File it ◌\n  - Sub ◌\n- Email ◌\n";
    const tree = buildSectionTree(doc, { fileName: "T.md" });
    const bullet = tree.sections.find((x) => x.path.at(-1) === "File it");
    expect(bullet && next.resultEdit(doc, tree, bullet, "Done 18 Dec: WEB-1")).toBeNull();
  });

  it("reads `made` off the report, one per item, and ignores what isn't text", () => {
    const r = readRunReport({ outcome: "done", note: "x", made: ["a.md", " ", 3, "https://x.y"] });
    expect(r).toMatchObject({ kind: "done", made: ["a.md", "https://x.y"] });
  });
});

describe("Next: a plan's tasks in reading order (38.7)", () => {
  const HIRE = `# Q1

## Hire a designer ◌

### Write the job post ◌

The post, from the brief.

#### Post on LinkedIn ◌

### Sourcing

#### Ask Sam for referrals ⛔

#### Email the old candidates ✅

### Interview loop

#### Schedule 3 calls 🚧

##### Questions

What they built, and why.

### Budget and hours

Remote, EU hours.
`;
  const tree = buildSectionTree(HIRE, { fileName: "Q1.md" });
  const names = (box: string[]) => next.plan(HIRE, tree, box).map((s) => s.path.at(-1));

  it("goes down before along, through sections, and passes done tasks and notes", () => {
    expect(names(["Q1", "Hire a designer"])).toEqual([
      "Write the job post",
      "Post on LinkedIn",
      "Ask Sam for referrals",
      "Schedule 3 calls",
    ]);
  });

  it("runs a parent with text of its own first, never one that is a title only", () => {
    // "Write the job post" has text and a task under it: it runs, then its task.
    expect(names(["Q1", "Hire a designer", "Write the job post"])).toEqual([
      "Write the job post",
      "Post on LinkedIn",
    ]);
    // "Hire a designer" is a title only: a heading for its tasks.
    expect(names(["Q1"])).not.toContain("Hire a designer");
  });

  it("runs a blocked task again and waits on one in progress", () => {
    const steps = next.plan(HIRE, tree, ["Q1", "Hire a designer"]);
    expect(steps.find((s) => s.path.at(-1) === "Ask Sam for referrals")?.waits).toBe(false);
    expect(steps.find((s) => s.path.at(-1) === "Schedule 3 calls")?.waits).toBe(true);
  });

  it("gives a lone task itself, and a box with no task nothing", () => {
    expect(names(["Q1", "Hire a designer", "Sourcing", "Ask Sam for referrals"])).toEqual([
      "Ask Sam for referrals",
    ]);
    expect(names(["Q1", "Hire a designer", "Budget and hours"])).toEqual([]);
  });

  it("gives a parent's own Execute its text and notes, never its tasks' text", () => {
    const at = tree.sections.findIndex((s) => s.path.at(-1) === "Hire a designer");
    const own = buildBundle({
      text: HIRE,
      tree,
      index: at,
      docPath: "Q1.md",
      chat: false,
      ownOnly: true,
    }).markdown;
    expect(own).toContain("Remote, EU hours.");
    expect(own).not.toContain("What they built, and why.");
    expect(own).toContain("this section's own part");
    // A Check on it, and a chat, still read the whole branch.
    for (const input of [{ chat: false }, {}]) {
      const all = buildBundle({ text: HIRE, tree, index: at, docPath: "Q1.md", ...input }).markdown;
      expect(all).toContain("What they built, and why.");
    }
  });

  it("tells a parent's own run, on both hosts, which tasks run after it", () => {
    for (const host of HOSTS) {
      const s = runStart({
        kind: "build",
        box: "Write the job post",
        note: "",
        host,
        tasksAfter: ["Post on LinkedIn"],
      });
      expect(s.prompt).toContain("- Post on LinkedIn");
      expect(s.prompt).toContain("leave theirs to them");
      expect(
        runStart({ kind: "check", box: "x", note: "", host, tasksAfter: ["y"] }).prompt,
      ).not.toContain("- y");
    }
  });

  it("puts the steps under a Together box in a lane each, the next sibling in none (38.19)", () => {
    const doc =
      "# Ship\n\n## Release ⇉\n\n### iOS\n\n#### Build iOS ◌\n\n#### Submit iOS ◌\n\n### Web ◌\n\nShip the web.\n\n#### Deploy web ◌\n\n## Announce ◌\n";
    const t = buildSectionTree(doc, { fileName: "Ship.md" });
    const at = (name: string) => t.sections.find((s) => s.path.at(-1) === name)?.index;
    const lanes = next.plan(doc, t, ["Ship"]).map((s) => [s.path.at(-1), s.lane?.lane]);
    expect(lanes).toEqual([
      ["Build iOS", at("iOS")],
      ["Submit iOS", at("iOS")],
      ["Web", at("Web")],
      ["Deploy web", at("Web")],
      ["Announce", undefined],
    ]);
    expect(next.plan(doc, t, ["Ship"])[0]?.lane?.group).toBe(at("Release"));
    // Execute on a lane alone runs it in order.
    expect(next.plan(doc, t, ["Ship", "Release", "iOS"]).every((s) => !s.lane)).toBe(true);
  });

  it("numbers a plan's tasks in run order, done ones too, lanes sharing numbers (38.21)", () => {
    // Mock frame 6: a title-only parent, done tasks, sections between.
    const hire =
      "# Q1\n\n## Hire a designer ◐\n\n### Write the job post ✅\n\nFor a senior product designer.\n\n#### Post on LinkedIn ✅\n\n### Sourcing\n\n#### Ask Sam for referrals ◐\n\n### Interview loop\n\n#### Schedule 3 calls ◌\n\n##### Questions\n\n### Budget and hours\n";
    const t = buildSectionTree(hire, { fileName: "Q1.md" });
    const named = (doc: string, tr: typeof t, box: string[]) =>
      [...next.order(doc, tr, box)].map(([i, n]) => [tr.sections[i]?.path.at(-1), n]);
    expect(named(hire, t, ["Q1", "Hire a designer"])).toEqual([
      ["Write the job post", 1],
      ["Post on LinkedIn", 2],
      ["Ask Sam for referrals", 3],
      ["Schedule 3 calls", 4],
    ]);
    const ship =
      "# Ship\n\n## Release ⇉\n\n### iOS\n\n#### Build iOS ◌\n\n#### Submit iOS ◌\n\n### Web\n\n#### Deploy web ✅\n\n## Announce ◌\n";
    const u = buildSectionTree(ship, { fileName: "Ship.md" });
    expect(named(ship, u, ["Ship"])).toEqual([
      ["Build iOS", 1],
      ["Submit iOS", 2],
      ["Deploy web", 1],
      ["Announce", 3],
    ]);
  });

  it("takes a task with an old Ask me ✋ like any other: no stop, its name without the sign", () => {
    const doc = "# Q1\n\n## Post ✋ ◌\n\nPost it.\n\n## Email ◌\n";
    const t = buildSectionTree(doc, { fileName: "Q1.md" });
    expect(next.plan(doc, t, ["Q1"])).toEqual([
      { index: 1, path: ["Q1", "Post"], waits: false },
      { index: 2, path: ["Q1", "Email"], waits: false },
    ]);
  });

  it("drops a cancelled task's branch, and never makes the pressed box wait", () => {
    const doc =
      "# Q1\n\n## Hire ❌\n\n### Post the job ◌\n\n## Ship 🚧\n\nShip it.\n\n### Tell Sam ◌\n";
    const t = buildSectionTree(doc, { fileName: "Q1.md" });
    expect(next.plan(doc, t, ["Q1"]).map((s) => s.path.at(-1))).toEqual(["Ship", "Tell Sam"]);
    expect(next.plan(doc, t, ["Q1", "Ship"])[0]).toMatchObject({ waits: false });
    expect(next.plan(doc, t, ["Q1"])[0]).toMatchObject({ waits: true });
  });
});

/**
 * Rules the pipeline now enforces in code: once one moves out of a prompt,
 * its wording goes here, and no prompt may say it again.
 */
const ENFORCED_IN_CODE: string[] = [
  // Threads keep a run's, a /plan's, a /deeper's and an explored option's name (threads.ts, session.ts).
  "Don't rename this chat",
  // Anur writes a run's result line on its box from the report's `made` (38.13).
  "saying it was built and where the work is",
];

/** Today's prompt sizes, in characters: a prompt may shrink, never grow past these. */
const BUDGET: Record<string, number> = {
  /**
   * 2780, then 2270 when Anur wrote the box's result line instead of the agent (38.13), then
   * 2234 with For each's hint paid for by trimmed examples (38.20; it was 2238 before).
   */
  "doc build": 2234,
  /** An Execute on a box never built: no word on an earlier build (33.3); 2172, 2078 (38.13), 2042 (38.20). */
  "doc build, never built": 2042,
  "doc check": 769,
  "doc plan": 856,
  "doc ask": 376,
  "map build": 1501,
  "map check": 452,
  "map plan": 849,
  "map ask": 367,
  /**
   * What every chat on the Mac starts with, around a one-line section. 5634, then 5706 for
   * "look for its source in the folder's files" (head-to-head's price check went from 1 in 3
   * right to 8 in 9), then 5747 for "how to write comes from this doc… never from other notes"
   * (told only to read the folder, an email took other notes' rules: 4 of 9 right, now 7 of 9),
   * then 5840 for "Anur links each note you make from this section itself" (33.8: the agent
   * stopped spending two turns on it; head-to-head's email went from ~26 s to 21.8 s),
   * then 5867 for a box's due date, a mark the agent sets as it sets the others (35.4).
   */
  bundle: 5867,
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
      "doc build, never built",
      runStart({ kind: "build", box: "B", note: "", host: "doc", sectionText: "Send it." }).prompt,
    ],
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
