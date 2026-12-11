import { format } from "prettier";
import { describe, expect, it } from "vitest";
import type { CommittedEntry } from "./committed.ts";
import {
  AGENTS_POINTER,
  BLOCK_BEGIN,
  BLOCK_END,
  importsAgentsMd,
  PERSONAL_BEGIN,
  PERSONAL_END,
  renderBlock,
  teamFiles,
  withBlock,
} from "./claude-md.ts";

const decision = (id: string, text: string, more: Partial<CommittedEntry> = {}): CommittedEntry =>
  ({
    id,
    at: "2026-11-18T10:00:00.000Z",
    dev: "mac-a",
    seq: 0,
    kind: "decision",
    scope: "repo",
    ref: null,
    decision: text,
    quote: text,
    instead: null,
    until: null,
    who: "Sam",
    person: "sam",
    ...more,
  }) as CommittedEntry;
const finding = (
  id: string,
  claim: string,
  source: string | null,
  scope = "section:docs/ops.md#Jobs",
): CommittedEntry => ({
  id,
  at: "2026-11-18T10:00:00.000Z",
  dev: "mac-b",
  seq: 0,
  kind: "finding",
  scope,
  ref: null,
  claim,
  source,
  person: "priya",
});

describe("a part's or line's decision in the block (23.1)", () => {
  it("names the part or line it's on, as the map does", () => {
    const block = renderBlock([
      decision("d-1", "Paginate every list endpoint.", {
        scope: "part:abc",
        on: "@acme/api",
        within: "src",
      }),
      decision("d-2", "Keep the v1 shape.", { scope: "edge:xyz", on: "web → api: /v1/users" }),
    ]);
    expect(block).toContain("- Paginate every list endpoint. (Sam, on @acme/api)");
    expect(block).toContain("- Keep the v1 shape. (Sam, on web → api: /v1/users)");
  });
});

describe("what reaches every agent in the repo (2026-12-11)", () => {
  // From the vault's chat "Content plan: video, X, blogs": kept on its doc.
  const onDoc = "gtm/harshit/Harshit - Posting Plan.md";
  const entries = [
    decision("d1", "Three retries, not infinite.", { scope: "repo" }),
    decision("d2", "Posting videos aim for 90% automation.", { scope: onDoc }),
    decision("d3", "LinkedIn post goes out on Wednesdays.", { scope: `section:${onDoc}#X posts` }),
    finding("f1", "Anur published 43 releases in a week.", "gh release list", onDoc),
    decision("d4", "Every plan has an owner.", { scope: "folder:gtm" }),
    decision("d5", "Keep the v1 shape.", { scope: "edge:xyz", on: "web → api: /v1/users" }),
    decision("d6", "Drafts allowed, never sent.", { scope: "everywhere" }),
  ];
  const items = (b: string | null) => b?.split("\n").filter((l) => l.startsWith("- "));

  it("lists only what reaches the whole repo, and counts what's kept on single docs", () => {
    for (const kind of ["team", "local"] as const) {
      const block = renderBlock(entries, kind);
      expect(items(block)).toEqual([
        "- Three retries, not infinite. (Sam)",
        "- Every plan has an owner. (Sam, on gtm)",
        "- Keep the v1 shape. (Sam, on web → api: /v1/users)",
        "- Drafts allowed, never sent. (Sam)",
      ]);
      expect(block).toContain(
        "3 more are kept on single docs, not listed here: Anur gives each to chats on its doc.",
      );
    }
  });

  it("still makes a block when everything is on single docs, saying so", () => {
    const block = renderBlock([entries[1], entries[2]].flatMap((e) => (e ? [e] : [])));
    expect(items(block)).toEqual([]);
    expect(block).toContain("2 more are kept on single docs");
  });

  it("keeps a person's own blocks whole: their Mac, their docs", () => {
    for (const kind of ["everywhere", "personal"] as const)
      expect(items(renderBlock(entries, kind))).toHaveLength(7);
  });
});

describe("the CLAUDE.md block (23.5)", () => {
  it("lists decisions, then kept findings, each with who and where, between Anur's markers", () => {
    const block = renderBlock([
      finding("f1", "The job runs at 2am.", "cron.ts:4", "folder:ops"),
      decision("d2", "Use Stripe for payments.", {
        who: "Priya",
        scope: "folder:docs/pay",
      }),
      decision("d1", "Three retries, not infinite.", {
        instead: "infinite retries",
        until: "4.8 ships",
      }),
    ]);
    expect(block).toBe(
      [
        BLOCK_BEGIN,
        "",
        "## Decisions",
        "",
        "Made by Anur from `.anur/decisions/`; edits between these markers are replaced.",
        "",
        "People working on this repo decided these. Follow them. When your work relies on one, say so in one line. If a task can't be done without going against one, don't: say which, and ask. Never edit `.anur/decisions/` yourself; a person changes a decision.",
        "",
        "- Three retries, not infinite. Instead of: infinite retries. Until: 4.8 ships. (Sam)",
        "- Use Stripe for payments. (Priya, on docs/pay)",
        "",
        "Facts people kept about this repo. Treat them as settled unless a source you read now says otherwise.",
        "",
        "- The job runs at 2am. (source: cron.ts:4, on ops)",
        "",
        BLOCK_END,
      ].join("\n"),
    );
  });

  it("is the same bytes whatever order the entries arrive in, as two Macs read them", () => {
    const a = [decision("d1", "One."), decision("d2", "Two."), finding("f1", "Fact.", null)];
    const b = [finding("f1", "Fact.", null), decision("d2", "Two."), decision("d1", "One.")];
    expect(renderBlock(a)).toBe(renderBlock(b));
  });

  it("keeps each entry to one line, and never lets one close the block early", () => {
    const block = renderBlock([decision("d1", "Retry three times.\n\n- not a list item --> end")]);
    expect(block?.split("\n").filter((l) => l.startsWith("- "))).toEqual([
      "- Retry three times. - not a list item -- > end (Sam)",
    ]);
    expect(block?.split(BLOCK_END)).toHaveLength(2);
  });

  it("is nothing when there's nothing to say", () => {
    expect(renderBlock([])).toBeNull();
  });

  it("lists the same decision kept twice once, naming each person who kept it (2026-12-11)", () => {
    const items = (b: string | null) => b?.split("\n").filter((l) => l.startsWith("- "));
    for (const kind of ["team", "local", "everywhere", "personal"] as const)
      expect(
        items(
          renderBlock(
            [
              decision("d1", "Three retries, not infinite."),
              decision("d2", "Three retries, not infinite"),
              decision("d3", "three retries, not infinite.", { who: "Priya", person: "priya" }),
            ],
            kind,
          ),
        ),
      ).toEqual(["- Three retries, not infinite. (Sam, Priya)"]);
    // Kept for another place, with another "instead", or disputed, it's another line.
    expect(
      items(
        renderBlock([
          decision("d1", "Three retries."),
          decision("d2", "Three retries.", { scope: "folder:plans" }),
          decision("d3", "Three retries.", { instead: "five" }),
        ]),
      ),
    ).toHaveLength(3);
    expect(
      items(
        renderBlock([
          decision("d1", "Three retries."),
          decision("d2", "Three retries.", { against: "d1", who: "Priya" }),
        ]),
      ),
    ).toHaveLength(2);
  });
});

describe("the block in CLAUDE.md (23.5)", () => {
  const block = renderBlock([decision("d1", "Three retries.")]) ?? "";
  const mine = "# Api\n\nRun `npm test` before pushing.\n";

  it("goes at the end of the person's file, set apart by a blank line, and is replaced in place after", () => {
    const added = withBlock(mine, block);
    expect(added).toBe(`${mine}\n${block}\n`);
    const changed = renderBlock([decision("d1", "Three retries."), decision("d2", "Use Stripe.")]);
    const next = withBlock(`${added ?? ""}\nMore of my own notes.\n`, changed);
    expect(next).toBe(`${mine}\n${changed ?? ""}\n\nMore of my own notes.\n`);
  });

  it("is idempotent, and comes out cleanly, leaving the file as it was", () => {
    const added = withBlock(mine, block);
    expect(withBlock(added, block)).toBe(added);
    expect(withBlock(added, null)).toBe(mine);
  });

  it("makes CLAUDE.md only when there's a block for it, and leaves a file without one alone", () => {
    expect(withBlock(null, null)).toBeNull();
    expect(withBlock(null, block)).toBe(`${block}\n`);
    expect(withBlock(mine, null)).toBe(mine);
    expect(withBlock(withBlock(null, block), null)).toBe("");
  });
});

describe("the block under a repo's Prettier", () => {
  it("is left exactly as written, so a repo formatting Markdown on commit never rewrites it", async () => {
    const block = renderBlock([
      decision("d1", "Three retries, not infinite.", { instead: "infinite retries" }),
      finding("f1", "The job runs at 2am.", "cron.ts:4"),
    ]);
    const file = withBlock("# Api\n\nRun the tests first.\n", block) ?? "";
    expect(await format(file, { parser: "markdown" })).toBe(file);
  });
});

describe("a decision without a full stop", () => {
  it("gets one before what it replaces, so the line reads as two sentences", () => {
    const block = renderBlock([decision("d1", "Three retries", { instead: "infinite" })]) ?? "";
    expect(block).toContain("- Three retries. Instead of: infinite. (Sam)");
    expect(renderBlock([decision("d2", "Use Stripe")])).toContain("- Use Stripe (Sam)");
  });
});

describe("until and disagreements in the committed block (23.3)", () => {
  const today = new Date("2026-11-18T12:00:00.000Z");

  it("lists one past its until apart, no longer followed, and one still dated as usual", async () => {
    const block =
      renderBlock(
        [
          decision("d1", "Node 20 for builds.", {
            until: "2026-01-01",
            at: "2025-12-01T10:00:00.000Z",
          }),
          decision("d2", "Freeze deploys.", { until: "Dec 24" }),
          decision("d3", "Stripe only.", { until: "for now", at: "2020-01-01T00:00:00.000Z" }),
        ],
        "team",
        today,
      ) ?? "";
    expect(block).toContain("- Freeze deploys. Until: Dec 24. (Sam)");
    expect(block).toContain("- Stripe only. Until: for now. (Sam)");
    expect(block).toContain('These are past their "until", so they no longer hold.');
    expect(block).toContain("- Node 20 for builds. (until 2026-01-01, Sam)");
    expect(block.indexOf("Node 20")).toBeGreaterThan(block.indexOf("no longer hold"));
    const file = withBlock("# Api\n", block) ?? "";
    expect(await format(file, { parser: "markdown" })).toBe(file);
  });

  it("marks both of a pair that disagree, by ID or the thread finding a copy came from", async () => {
    const block =
      renderBlock(
        [
          decision("d1", "Three retries.", { who: "Priya", ref: "t-finding-1" }),
          decision("d2", "Five retries.", { against: "t-finding-1" }),
          decision("d3", "Use Stripe.", { against: "gone-id" }),
        ],
        "team",
        today,
      ) ?? "";
    expect(block).toContain(
      '- Three retries. Disagrees with "Five retries." (Sam): neither holds until a person picks, so ask which holds. (Priya)',
    );
    expect(block).toContain(
      '- Five retries. Disagrees with "Three retries." (Priya): neither holds until a person picks, so ask which holds. (Sam)',
    );
    expect(block).toContain("- Use Stripe. (Sam)");
    const file = withBlock("# Api\n", block) ?? "";
    expect(await format(file, { parser: "markdown" })).toBe(file);
  });
});

describe("a rule for how the agent works (2026-12-11)", () => {
  const rule = decision("w-1", "pnpm check runs before every report.", { concerns: "work" });
  const price = decision("s-1", "Price is ₹749 a month.", { concerns: "subject" });

  it("is never in a block the team reads", () => {
    for (const kind of ["team", "local", "edges"] as const) {
      const block = renderBlock([rule, price], kind) ?? "";
      expect(block).toContain("Price is ₹749 a month.");
      expect(block).not.toContain("pnpm check");
    }
    expect(renderBlock([rule], "team")).toBeNull();
  });

  it("is listed in the person's own block, under its own markers, and everywhere's", () => {
    const own = renderBlock([rule], "personal") ?? "";
    expect(own.startsWith(PERSONAL_BEGIN)).toBe(true);
    expect(own.endsWith(PERSONAL_END)).toBe(true);
    expect(own).toContain("## Kept on this Mac");
    expect(own).toContain("- pnpm check runs before every report. (Sam)");
    expect(renderBlock([rule], "everywhere")).toContain("pnpm check");
    // Beside the not-yet-merged block in CLAUDE.local.md, each replaced without the other.
    const local = withBlock(null, renderBlock([price], "local"), "local");
    const both = withBlock(local, own, "personal") ?? "";
    expect(both).toContain("Price is ₹749");
    expect(withBlock(both, null, "personal")).toBe(local);
  });
});

describe("the team's block in CLAUDE.md and AGENTS.md, so every agent reads it once (2026-12-10)", () => {
  const block = renderBlock([decision("d-0000001", "Three retries, not infinite.")]) ?? "";
  const mine = "# Api\n\nRun the tests first.\n";
  const theirs = "# Agents\n\nUse pnpm.\n";
  const both = (claude: string | null, agents: string | null) =>
    teamFiles({ claude, agents }, block);
  const count = (t: string | null) => (t ?? "").split(BLOCK_BEGIN).length - 1;

  it("only CLAUDE.md: stays there, and no AGENTS.md is made, so OpenCode keeps reading CLAUDE.md", () => {
    const out = both(mine, null);
    expect(out.agents).toBeNull();
    expect(out.claude).toBe(withBlock(mine, block));
  });

  it("only AGENTS.md: goes there, and CLAUDE.md is made to import it, as Claude Code would read it", () => {
    const out = both(null, theirs);
    expect(out.agents).toBe(withBlock(theirs, block));
    expect(out.claude).toBe(`${AGENTS_POINTER}\n`);
    expect(out.claude).not.toContain("Three retries");
  });

  it("both, the person's CLAUDE.md not importing AGENTS.md: the same block in each, byte for byte", () => {
    const out = both(mine, theirs);
    expect(out.claude).toBe(withBlock(mine, block));
    expect(out.agents).toBe(withBlock(theirs, block));
    expect(out.claude?.slice(out.claude.indexOf(BLOCK_BEGIN))).toBe(
      out.agents?.slice(out.agents.indexOf(BLOCK_BEGIN)),
    );
  });

  it("CLAUDE.md already imports AGENTS.md: only AGENTS.md has it, so Claude reads it once", () => {
    for (const claude of ["@AGENTS.md\n", `${mine}\n@./AGENTS.md\n`]) {
      expect(importsAgentsMd(claude)).toBe(true);
      const out = both(claude, theirs);
      expect(out.claude).toBe(claude);
      expect(count(out.agents)).toBe(1);
    }
    // An old copy in the importing CLAUDE.md is taken out.
    const out = both(withBlock("@AGENTS.md\n", block), theirs);
    expect(out.claude).toBe("@AGENTS.md\n");
    // A mention in a code fence isn't an import.
    expect(importsAgentsMd("```\n@AGENTS.md\n```\n")).toBe(false);
  });

  it("neither: AGENTS.md holds the block and CLAUDE.md imports it", () => {
    const out = both(null, null);
    expect(out.agents).toBe(`${block}\n`);
    expect(out.claude).toBe(`${AGENTS_POINTER}\n`);
  });

  it("an AGENTS.md of Anur's alone is imported even beside the person's own CLAUDE.md", () => {
    const first = both(null, null);
    const later = both(`${mine}\n${first.claude ?? ""}`, first.agents);
    expect(later.claude).toContain("@AGENTS.md");
    expect(later.claude).not.toContain("Three retries");
  });

  it("an older repo whose CLAUDE.md was Anur's block alone moves it to AGENTS.md on the next refresh", () => {
    const out = both(`${block}\n`, null);
    expect(out.agents).toBe(`${block}\n`);
    expect(out.claude).toBe(`${AGENTS_POINTER}\n`);
  });

  it("never changes the person's own lines, and is the same when run again", () => {
    for (const [claude, agents] of [
      [mine, null],
      [null, theirs],
      [mine, theirs],
      ["@AGENTS.md\n", theirs],
      [null, null],
    ] as const) {
      const once = both(claude, agents);
      expect(both(once.claude, once.agents)).toEqual(once);
      if (claude) expect(once.claude?.startsWith(claude)).toBe(true);
      if (agents) expect(once.agents?.startsWith(agents)).toBe(true);
    }
  });

  it("with the last decision gone, comes out of both, and a file that held only Anur's goes", () => {
    for (const [claude, agents] of [
      [mine, null],
      [null, theirs],
      [mine, theirs],
      ["@AGENTS.md\n", theirs],
      [null, null],
    ] as const) {
      const once = both(claude, agents);
      expect(teamFiles({ claude: once.claude, agents: once.agents }, null)).toEqual({
        claude,
        agents,
      });
    }
  });
});

describe("a rule for how the agent works never reaches AGENTS.md either (2026-12-11)", () => {
  it("is in neither file, whichever holds the team's block", () => {
    const rule = decision("w-1", "pnpm check runs before every report.", { concerns: "work" });
    const price = decision("s-1", "Price is ₹749 a month.");
    const block = renderBlock([rule, price], "team");
    for (const [claude, agents] of [
      ["# Api\n", null],
      [null, "# Agents\n"],
      ["# Api\n", "# Agents\n"],
      [null, null],
    ] as const) {
      const out = teamFiles({ claude, agents }, block);
      expect(`${out.claude ?? ""}${out.agents ?? ""}`).toContain("Price is ₹749");
      expect(`${out.claude ?? ""}${out.agents ?? ""}`).not.toContain("pnpm check");
    }
  });
});
