import { mkdtemp, readFile, rm } from "node:fs/promises";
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

async function make(
  committed: boolean,
  person: string | null = "harshit",
  at?: { folder: string; device: string },
) {
  const folder = at?.folder ?? (await mkdtemp(path.join(tmpdir(), "anur-reach-")));
  const device = at?.device ?? "dev1";
  const versions = new SectionVersions(folder, device);
  const sent: ToHost[] = [];
  const hub = {
    commands: () => null,
    onCommands: () => undefined,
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
  const store = new CommittedDecisions(folder, device, () => Promise.resolve(person));
  open = new Threads({
    folder,
    device,
    // Each Mac has its own app data, where private chats live.
    appSupport: path.join(folder, "..", `${path.basename(folder)}-${device}-support`),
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
  return { t: open, sent, folder, store };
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

describe("a rule for how the agent works (2026-12-11)", () => {
  it("stays on its person's Mac, uncommitted, and reaches their chats but not a teammate's", async () => {
    const quote = "Run pnpm check before you report back to me.";
    const rule = "pnpm check runs before every report.";
    const sam = await make(true, "sam");
    const a = await sam.t.start("plan.md", DOC, risks, quote);
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      sam.t as unknown as {
        tool: (th: string, n: string, args: unknown) => Promise<{ text?: string }>;
      }
    ).tool.bind(sam.t);
    const noted = await tool(a.thread.id, "anur_note_decision", {
      quote,
      decision: rule,
      concerns: "work",
      confidence: 0.95,
    });
    expect(noted.text).toMatch(/Recorded/);
    // Kept in the person's own file, which git never takes; nothing in the team's.
    const anur = path.join(sam.folder, ".anur");
    expect(await readFile(path.join(anur, "personal/sam.jsonl"), "utf8")).toContain(rule);
    expect(await readFile(path.join(anur, "decisions/sam.jsonl"), "utf8").catch(() => "")).toBe("");
    expect(await readFile(path.join(anur, ".gitignore"), "utf8")).toContain("personal/");
    // A chat card says whose rule it is, not "Decided".
    const card = (await sam.t.list("plan.md", DOC))
      .find((v) => v.id === a.thread.id)
      ?.items.find((i) => i.kind === "finding");
    expect(card).toMatchObject({ claim: rule, personal: true });
    // Sam's next chat on another section follows it.
    const b = await sam.t.start("plan.md", DOC, budget, "What's left?");
    if (b.kind !== "started") throw new Error(b.reason);
    const own = sam.sent.filter((m) => m.type === "prompt").at(-1);
    const ownText = own?.type === "prompt" ? own.text : "";
    expect(ownText).toContain("## How you work here");
    expect(ownText).toContain(rule);
    await sam.t.close();
    open = null;
    // Priya, on her own Mac with the same folder (the chat and all), never gets it.
    const priya = await make(true, "priya", { folder: sam.folder, device: "dev2" });
    const c = await priya.t.start("plan.md", DOC, budget, "What's left?");
    if (c.kind !== "started") throw new Error(c.reason);
    const theirs = priya.sent.filter((m) => m.type === "prompt").at(-1);
    const theirText = theirs?.type === "prompt" ? theirs.text : "";
    expect(theirText).not.toContain(rule);
    expect(theirText).not.toContain("## How you work here");
    const listed = await priya.t.listFindings("plan.md", DOC, budget.index, budget.path);
    expect(listed.map((f) => f.claim)).not.toContain(rule);
  });
});

describe("a decision kept in a private chat (2026-12-11)", () => {
  it("is never committed, whatever it's about: it reaches its person's chats, never a teammate's", async () => {
    const quote = "No, the price is ₹749 a month, not ₹999.";
    const price = "Price is ₹749 a month.";
    const sam = await make(true, "sam");
    const a = await sam.t.start(
      "plan.md",
      DOC,
      risks,
      quote,
      undefined,
      [],
      undefined,
      undefined,
      [],
      undefined,
      false,
      false,
      [],
      false,
      true,
    );
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      sam.t as unknown as {
        tool: (th: string, n: string, args: unknown) => Promise<{ text?: string }>;
      }
    ).tool.bind(sam.t);
    const noted = await tool(a.thread.id, "anur_note_decision", {
      quote,
      decision: price,
      instead: "₹999 a month",
      confidence: 0.95,
    });
    expect(noted.text).toMatch(/Recorded/);
    // A decision about the product, not the agent: still the person's own, as its chat is.
    const anur = path.join(sam.folder, ".anur");
    expect(await readFile(path.join(anur, "personal/sam.jsonl"), "utf8")).toContain(price);
    expect(await readFile(path.join(anur, "personal/sam.jsonl"), "utf8")).not.toContain(
      '"private"',
    );
    expect(await readFile(path.join(anur, "decisions/sam.jsonl"), "utf8").catch(() => "")).toBe("");
    // Sam's next chat, a public one, follows it.
    const b = await sam.t.start("plan.md", DOC, budget, "What's our price?");
    if (b.kind !== "started") throw new Error(b.reason);
    const own = sam.sent.filter((m) => m.type === "prompt").at(-1);
    expect(own?.type === "prompt" ? own.text : "").toContain(price);
    await sam.t.close();
    open = null;
    // Priya, in the same folder, never gets it.
    const priya = await make(true, "priya", { folder: sam.folder, device: "dev2" });
    const c = await priya.t.start("plan.md", DOC, budget, "What's our price?");
    if (c.kind !== "started") throw new Error(c.reason);
    const theirs = priya.sent.filter((m) => m.type === "prompt").at(-1);
    expect(theirs?.type === "prompt" ? theirs.text : "").not.toContain(price);
  });

  it("shows its lock to its person, read from where it's kept, and a team decision none", async () => {
    const team = "Ship on Fridays.";
    const price = "Price is ₹749 a month.";
    const sam = await make(true, "sam");
    const tool = (
      sam.t as unknown as {
        tool: (th: string, n: string, args: unknown) => Promise<{ text?: string }>;
      }
    ).tool.bind(sam.t);
    const pub = await sam.t.start("plan.md", DOC, risks, "We ship on Fridays.");
    if (pub.kind !== "started") throw new Error(pub.reason);
    await tool(pub.thread.id, "anur_note_decision", {
      quote: "We ship on Fridays.",
      decision: team,
      confidence: 0.95,
    });
    const priv = await sam.t.start(
      "plan.md",
      DOC,
      risks,
      "The price is ₹749 a month.",
      undefined,
      [],
      undefined,
      undefined,
      [],
      undefined,
      false,
      false,
      [],
      false,
      true,
    );
    if (priv.kind !== "started") throw new Error(priv.reason);
    await tool(priv.thread.id, "anur_note_decision", {
      quote: "The price is ₹749 a month.",
      decision: price,
      confidence: 0.95,
    });
    const marks = async (t: Threads) =>
      Object.fromEntries(
        (await t.listFindings("plan.md", DOC, risks.index, risks.path))
          .filter((f) => f.claim === team || f.claim === price)
          .map((f) => [f.claim, f.private === true]),
      );
    // From the chat it was said in: the private one's card and its row carry the lock.
    expect(await marks(sam.t)).toEqual({ [team]: false, [price]: true });
    const card = (await sam.t.list("plan.md", DOC))
      .find((v) => v.id === priv.thread.id)
      ?.items.find((i) => i.kind === "finding");
    expect(card).toMatchObject({ claim: price, private: true });
    const teamCard = (await sam.t.list("plan.md", DOC))
      .find((v) => v.id === pub.thread.id)
      ?.items.find((i) => i.kind === "finding");
    expect(teamCard).not.toHaveProperty("private");
    await sam.t.close();
    open = null;
    // With the private chat gone, it's read from `.anur/personal/` alone, and still locked.
    await rm(path.join(sam.folder, "..", `${path.basename(sam.folder)}-dev1-support`), {
      recursive: true,
      force: true,
    });
    const again = await make(true, "sam", { folder: sam.folder, device: "dev1" });
    expect(await marks(again.t)).toEqual({ [team]: false, [price]: true });
    await again.t.close();
    open = null;
    // Priya sees the team's, unlocked, and never Sam's private one.
    const priya = await make(true, "priya", { folder: sam.folder, device: "dev2" });
    expect(await marks(priya.t)).toEqual({ [team]: false });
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
