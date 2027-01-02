import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EventPayload } from "../../shared/ipc-contract.ts";
import type { ToHost, ToMain } from "../../agent/protocol.ts";
import { SectionVersions } from "../folder/versions.ts";
import { HomeVersions } from "../folder/home-versions.ts";
import { anurHomeOf } from "../folder/carry-doc.ts";
import { tidyGone } from "../folder/orphans.ts";
import { notePerson, peopleIn } from "../folder/people.ts";
import { execFileSync } from "node:child_process";
import type { AgentHub } from "./hub.ts";
import { markDisputes } from "./findings.ts";
import { appliesTo, reachOf } from "./scope.ts";
import { isNewMap, Threads } from "./threads.ts";
import { landingNote, linksIn } from "./turn-notes.ts";
import { FOLDER_DOC_ID, SYSTEM_DOC_ID, folderLocated, systemLocated } from "./system-doc.ts";
import { shape as sysShape, boxes as sysBoxes } from "./system-doc.fixture.ts";
import {
  FOLDER_DOC,
  SYSTEM_DOC,
  buildSectionTree,
  folderDocText,
  systemDocText,
  systemIndexOf,
  next,
  type AgentCommand,
} from "@anur/core";

/** Waits for edits made after a turn to reach the doc: the watch and its debounce run late under load. */
const eventually = (check: () => Promise<void>) =>
  vi.waitFor(check, { timeout: 8000, interval: 100 });

const DOC = `# Plan

Ship in March.

## Risks

The host is untested.

## Budget

Two people.
`;

/** A stand-in for the agent host: records what it is sent; the test plays the agent. */
function fakeHub(commands: AgentCommand[] | null = null) {
  const sent: ToHost[] = [];
  const routes = new Map<string, (m: ToMain) => void>();
  const hub = {
    commands: () => commands,
    status: () => ({
      id: "claude-code",
      connected: true,
      reason: null,
      agent: { agent: "2.1.326", adapter: "0.107.3" },
    }),
    route: (t: string, fn: (m: ToMain) => void) => routes.set(t, fn),
    drop: () => undefined,
    connect: () => Promise.resolve(),
    send: (m: ToHost) => sent.push(m),
  };
  const reply = async (thread: string, text: string, session = "s-1") => {
    const prompt = sent.filter((m) => m.type === "prompt").at(-1);
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    const fn = routes.get(thread);
    fn?.({
      type: "session",
      thread,
      session,
      agent: prompt.spec.agent,
      event: prompt.spec.resume ? "resumed" : "started",
    });
    fn?.({ type: "text", thread, turn: prompt.turn, text });
    fn?.({ type: "turn-end", thread, turn: prompt.turn, stopReason: "end_turn", usage: null });
    await threads?.settled();
  };
  const tell = async (thread: string, m: ToMain) => {
    routes.get(thread)?.(m);
    await threads?.settled();
  };
  return { hub: hub as unknown as AgentHub, sent, reply, tell };
}

let threads: Threads | null = null;
afterEach(async () => {
  await threads?.close();
  threads = null;
});

async function setup(
  extra: Partial<ConstructorParameters<typeof Threads>[0]> = {},
  commands: AgentCommand[] | null = null,
) {
  const folder = await mkdtemp(path.join(tmpdir(), "anur-threads-"));
  const versions = new SectionVersions(folder, "dev1");
  const { hub, sent, reply, tell } = fakeHub(commands);
  const events: EventPayload<"thread:event">[] = [];
  threads = new Threads({
    folder,
    device: "dev1",
    appSupport: path.join(folder, "..", `${path.basename(folder)}-support`),
    hub,
    hookScript: "/x/hook.js",
    node: "/x/node",
    locate: (rel, text) => versions.locate(rel, text),
    emit: (e) => events.push(e),
    previewsChanged: () => undefined,
    defaultAgent: () => "claude-code",
    ...extra,
  });
  const support = path.join(folder, "..", `${path.basename(folder)}-support`);
  return { folder, support, threads, sent, reply, tell, events };
}

const risks = { index: 1, path: ["Plan", "Risks"] };

describe("the agent's own commands and skills in a chat", () => {
  const offer = (name: string, more: Partial<AgentCommand> = {}): AgentCommand => ({
    name,
    invoke: `/${name}`,
    description: null,
    hint: null,
    kind: null,
    from: null,
    ...more,
  });
  const offers = [offer("compact"), offer("plan"), offer("pdf", { invoke: "$pdf", kind: "skill" })];
  const last = (sent: ToHost[]) => {
    const p = sent.filter((m) => m.type === "prompt").at(-1);
    if (p?.type !== "prompt") throw new Error("nothing was asked");
    return p;
  };

  it("run in a new chat after what Anur tells the agent, in a part of their own", async () => {
    const { threads: t, sent } = await setup({}, offers);
    const r = await t.start("plan.md", DOC, risks, "/pdf report.pdf\nfor Ana");
    if (r.kind !== "started") throw new Error(r.reason);
    const p = last(sent);
    expect(p.command).toEqual({ invoke: "$pdf", input: "report.pdf\nfor Ana" });
    expect(p.text).toContain("## This section: Plan > Risks");
    expect(p.text).not.toContain("report.pdf");
    // The chat shows what the person typed.
    expect(r.thread.items.find((i) => i.kind === "message")).toMatchObject({
      text: "/pdf report.pdf\nfor Ana",
    });
  });

  it("are told only what changed in a chat that goes on, and nothing when nothing did", async () => {
    const { threads: t, sent, reply } = await setup({}, offers);
    const r = await t.start("plan.md", DOC, risks, "First?");
    if (r.kind !== "started") throw new Error(r.reason);
    await reply(r.thread.id, "One.");
    await t.send(r.thread.id, "plan.md", DOC, "/pdf a.pdf");
    expect(last(sent)).toMatchObject({ text: "", command: { invoke: "$pdf", input: "a.pdf" } });
    await reply(r.thread.id, "Two.");
    await t.send(r.thread.id, "plan.md", DOC.replace("untested", "tested"), "/pdf b.pdf");
    expect(last(sent).text).toContain("The host is tested.");
    expect(last(sent).command).toEqual({ invoke: "$pdf", input: "b.pdf" });
  });

  it("give way to Anur's of the same name, unless picked as the agent's", async () => {
    const { threads: t, sent, reply } = await setup({}, offers);
    const r = await t.start("plan.md", DOC, risks, "First?");
    if (r.kind !== "started") throw new Error(r.reason);
    await reply(r.thread.id, "One.");
    await t.send(r.thread.id, "plan.md", DOC, "/plan it");
    expect(last(sent).command).toBeUndefined();
    await reply(r.thread.id, "Two.");
    await t.send(r.thread.id, "plan.md", DOC, "/plan it", undefined, undefined, undefined, "/plan");
    expect(last(sent).command).toEqual({ invoke: "/plan", input: "it" });
  });

  it("leave a slash that isn't one as words, and so does one Anur wrote", async () => {
    const { threads: t, sent } = await setup({}, offers);
    const r = await t.start("plan.md", DOC, risks, "/Users/ana/notes.md is missing");
    if (r.kind !== "started") throw new Error(r.reason);
    expect(last(sent).command).toBeUndefined();
    expect(last(sent).text).toMatch(/---\n\n\/Users\/ana\/notes\.md is missing$/);
  });

  it("run again in the session that takes the place of a lost one", async () => {
    const { threads: t, sent, reply, tell } = await setup({}, offers);
    const r = await t.start("plan.md", DOC, risks, "First?");
    if (r.kind !== "started") throw new Error(r.reason);
    await reply(r.thread.id, "HERON.");
    await t.send(r.thread.id, "plan.md", DOC, "/pdf a.pdf");
    await tell(r.thread.id, {
      type: "error",
      thread: r.thread.id,
      turn: last(sent).turn,
      message: "resume-failed",
    });
    const again = last(sent);
    expect(again.spec.resume).toBeNull();
    expect(again.command).toEqual({ invoke: "$pdf", input: "a.pdf" });
    expect(again.text).toContain("You: HERON.");
  });
});

describe("Threads", () => {
  it("tells a one-off question's asker when it starts writing, and what it took in tokens", async () => {
    const { threads: t, sent, tell } = await setup();
    let heard: number | null = null;
    const working: boolean[] = [];
    const answer = t.askOnce("Say hi.", 5_000, true, null, {
      tokens: (n) => {
        heard = n;
      },
      working: (w) => working.push(w.writing),
    });
    await eventually(async () => {
      expect(sent.some((m) => m.type === "prompt")).toBe(true);
      await Promise.resolve();
    });
    const prompt = sent.find((m) => m.type === "prompt");
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    const thread = prompt.spec.thread;
    await tell(thread, { type: "text", thread, turn: prompt.turn, text: "Hi." });
    await tell(thread, {
      type: "turn-end",
      thread,
      turn: prompt.turn,
      stopReason: "end_turn",
      usage: { input: 2, output: 11_174, cacheRead: 0, cacheWrite: 14_250 },
    });
    expect(await answer).toBe("Hi.");
    expect(heard).toBe(25_426);
    // Asked, then writing once the answer started coming: once each, not per chunk.
    expect(working).toEqual([false, true]);
  });

  it("starts a thread on a section, sending its bundle with the first message", async () => {
    const { threads: t, sent } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Is the host a real risk?");
    expect(r.kind).toBe("started");
    const prompt = sent.find((m) => m.type === "prompt");
    expect(prompt?.type === "prompt" && prompt.text).toContain("## This section: Plan > Risks");
    expect(prompt?.type === "prompt" && prompt.text).toContain("## Budget\n\nTwo people.");
    expect(prompt?.type === "prompt" && prompt.text).toMatch(/---\n\nIs the host a real risk\?$/);
    expect(prompt?.type === "prompt" && prompt.spec.resume).toBeNull();
  });

  it("names the folder's other notes, those beside the doc first, so it knows they exist", async () => {
    const { threads: t, sent } = await setup({
      folderState: () => ({
        name: "f",
        path: "/f",
        mode: "writable",
        reason: null,
        docs: ["other/old.md", "plan.md", "2026-10.md", "2026-09.md"],
        folders: [],
        files: [],
        times: { "2026-10.md": [9, 0], "2026-09.md": [8, 0], "other/old.md": [99, 0] },
        truncated: false,
        cloud: null,
        gitInCloud: false,
        offloaded: [],
        conflicts: [],
      }),
    });
    await t.start("plan.md", DOC, risks, "How many?");
    const prompt = sent.find((m) => m.type === "prompt");
    expect(prompt?.type === "prompt" && prompt.text).toContain(
      "## Other notes in this folder\n\n- 2026-10.md\n- 2026-09.md\n- other/old.md",
    );
  });

  it("asks /deeper from the map: shown as asked, answered as parts to keep (31.5)", async () => {
    const { threads: t, sent } = await setup();
    const r = await t.start(
      "plan.md",
      DOC,
      risks,
      "Which risk bites first?",
      undefined,
      [],
      undefined,
      undefined,
      [],
      undefined,
      true,
    );
    if (r.kind !== "started") throw new Error(r.reason);
    const prompt = sent.find((m) => m.type === "prompt");
    expect(prompt?.type === "prompt" && prompt.text).toContain(
      "anur_offer_options with no heading",
    );
    expect(r.thread.title).toBe("Which risk bites first?");
    const first = r.thread.items.find((i) => i.kind === "message");
    expect(first?.kind === "message" && first.text).toBe("Which risk bites first?");
  });

  it("plans from the map: tasks offered as options, none run, the chat marked as a plan (31.7)", async () => {
    const { threads: t, sent } = await setup();
    const r = await t.start(
      "plan.md",
      DOC,
      risks,
      "/plan",
      undefined,
      [],
      undefined,
      undefined,
      [],
      undefined,
      false,
      true,
    );
    if (r.kind !== "started") throw new Error(r.reason);
    const prompt = sent.find((m) => m.type === "prompt");
    const text = prompt?.type === "prompt" ? prompt.text : "";
    expect(text).toContain("anur_offer_options with no heading");
    expect(text).toContain("Don't do any of them");
    expect(r.thread.title).toBe("/plan");
    expect(r.thread.plans).toBe(true);
  });

  it("asks a chat, never an Execute run, to move a task's status as it works (2026-12-11)", async () => {
    const { threads: t, sent } = await setup();
    const chat = await t.start("plan.md", DOC, risks, "Help me with the host.");
    if (chat.kind !== "started") throw new Error(chat.reason);
    const said = sent.filter((m) => m.type === "prompt").at(-1);
    expect(said?.type === "prompt" && said.text).toContain(
      "on a task whose work you do in this chat",
    );
    const run = await t.start("plan.md", DOC, risks, "Execute", undefined, [], "build");
    if (run.kind !== "started") throw new Error(run.reason);
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    expect(asked?.type === "prompt" && asked.text).not.toContain("on a task whose work you do");
  });

  it("lands a /plan's tasks at once, once: kept or taken back, they never land again (2026-12-11)", async () => {
    const { threads: t, reply } = await setup();
    const r = await t.start(
      "plan.md",
      DOC,
      risks,
      "/plan",
      undefined,
      [],
      undefined,
      undefined,
      [],
      undefined,
      false,
      true,
    );
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const said = (await tool(r.thread.id, "anur_offer_options", {
      options: [
        { title: "Test the host", text: "A load test in staging." },
        { title: "Get a second host quote", text: "Two quotes." },
      ],
    })) as { text?: string };
    expect(said.text).toContain("On the map as 2 tasks, added at once");
    await reply(r.thread.id, "Planned.");
    const setOf = async (text = DOC) => {
      const v = (await t.list("plan.md", text)).find((x) => x.id === r.thread.id);
      const item = v?.items.find((i) => i.kind === "options");
      if (item?.kind !== "options") throw new Error("no set");
      return item;
    };
    const set = await setOf();
    expect(set.lands).toBe(true);
    // The page keeps each, as Keep would: then the set no longer lands.
    const [a, b] = set.options;
    if (!a || !b) throw new Error("two tasks");
    await t.useOption("plan.md", DOC, r.thread.id, a.id, "subsection");
    await t.useOption("plan.md", DOC, r.thread.id, b.id, "subsection");
    expect((await setOf()).lands).toBeUndefined();
    // ⌘Z takes both back: they show as not added, and still don't land again.
    await t.unuseOption("plan.md", DOC, r.thread.id, a.id);
    await t.unuseOption("plan.md", DOC, r.thread.id, b.id);
    const after = await setOf();
    expect(after.added).toEqual([]);
    expect(after.lands).toBeUndefined();
  });

  it("lands every task at once, asked for or not, and ⌘Z takes one off for good (2026-12-12)", async () => {
    const { threads: t } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Give me the tasks for the host.");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const asked = (await tool(r.thread.id, "anur_propose_action", {
      title: "Book a load test",
      what: "Run a load test in staging.",
      asked: true,
    })) as { text?: string };
    expect(asked.text).toContain("added at once; the person takes it back with Undo");
    const offered = (await tool(r.thread.id, "anur_propose_action", {
      title: "Write a status email",
      what: "Tell the team.",
    })) as { text?: string };
    expect(offered.text).toContain("added at once");
    const sets = async () =>
      ((await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id)?.items ?? []).flatMap(
        (i) => (i.kind === "options" ? [i] : []),
      );
    expect((await sets()).map((x) => [x.options[0]?.title, x.lands ?? false])).toEqual([
      ["Book a load test", true],
      ["Write a status email", true],
    ]);
    // The page lands it, then ⌘Z takes it back: it's gone, not faint again, and never lands again.
    const id = (await sets())[1]?.options[0]?.id ?? "";
    const kept = DOC.replace(
      "The host is untested.",
      "The host is untested.\n\n### Write a status email ◌\n\nTell the team.",
    );
    await t.useOption("plan.md", kept, r.thread.id, id, "subsection");
    await t.unuseOption("plan.md", DOC, r.thread.id, id);
    const back = (await sets())[1];
    expect(back?.skipped).toEqual([id]);
    expect(back?.added).toEqual([]);
    expect(back?.lands).toBeUndefined();
  });

  it("follows its doc's new name between turns, never mid-turn", async () => {
    const { threads: t, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Is the host a real risk?");
    if (r.kind !== "started") throw new Error(r.reason);
    const relNow = () =>
      (t as unknown as { live: Map<string, { rel: string }> }).live.get(r.thread.id)?.rel;
    // Mid-turn its working copy is under the old name.
    t.moved([{ from: "plan.md", to: "Launch.md" }]);
    expect(relNow()).toBe("plan.md");
    await reply(r.thread.id, "Yes, until it is tested.");
    t.moved([{ from: "other.md", to: "Else.md" }]);
    expect(relNow()).toBe("plan.md");
    t.moved([{ from: "plan.md", to: "Launch.md" }]);
    expect(relNow()).toBe("Launch.md");
  });

  it("keeps every message in .anur/, and shows the thread on its section", async () => {
    const { folder, threads: t, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Is the host a real risk?");
    if (r.kind !== "started") throw new Error(r.reason);
    await reply(r.thread.id, "Yes, until it is tested.");
    const [listed] = await t.list("plan.md", DOC);
    expect(listed?.path).toEqual(["Plan", "Risks"]);
    expect(listed?.busy).toBe(false);
    expect(listed?.reads.map((x) => x.label)).toEqual(["Plan", "Risks", "The rest of the doc"]);
    expect(listed?.items.flatMap((i) => (i.kind === "message" ? [i.text] : []))).toEqual([
      "Is the host a real risk?",
      "Yes, until it is tested.",
    ]);
    const docs = await readdir(path.join(folder, ".anur", "docs"));
    const file = path.join(
      folder,
      ".anur",
      "docs",
      docs[0] ?? "",
      "threads",
      r.thread.id,
      "dev1.jsonl",
    );
    const kinds = (await readFile(file, "utf8"))
      .trim()
      .split("\n")
      .map((l) => (JSON.parse(l) as { kind: string }).kind);
    expect(kinds).toEqual(["thread", "turn", "message", "session", "message", "turn"]);
  });

  it("notes edits the page took back as taken back, only on the sections it names", async () => {
    const { threads: t, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Tighten both.");
    if (r.kind !== "started") throw new Error(r.reason);
    await reply(r.thread.id, "Done.");
    await t.noteAutoUsed("plan.md", DOC, r.thread.id, ["Plan", "Risks"]);
    await t.noteAutoUsed("plan.md", DOC, r.thread.id, ["Plan", "Budget"]);
    await t.noteTakenBack(r.thread.id, "plan.md", [["Plan", "Risks"]]);
    const notes = (await t.list("plan.md", DOC))
      .find((x) => x.id === r.thread.id)
      ?.items.flatMap((i) => (i.kind === "auto-used" ? [[i.sections[0]?.at(-1), i.undone]] : []));
    expect(notes).toEqual([
      ["Risks", true],
      ["Budget", false],
    ]);
  });

  it("resumes the thread's own session, and sends only the message when nothing changed", async () => {
    const { threads: t, sent, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "First?");
    if (r.kind !== "started") throw new Error(r.reason);
    await reply(r.thread.id, "One.");
    await t.send(r.thread.id, "plan.md", DOC, "Second?");
    const second = sent.filter((m) => m.type === "prompt").at(-1);
    expect(second?.type === "prompt" && second.spec.resume).toBe("s-1");
    expect(second?.type === "prompt" && second.text).toBe("Second?");
  });

  it("writes a task into its doc's file while no window shows the doc (2026-12-17)", async () => {
    const { threads: t, folder } = await setup({ isOpen: () => false });
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "Plan the budget work.");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(r.thread.id, "anur_propose_action", {
      title: "Get a quote for the host",
      what: "Ask two hosts for a monthly quote.",
      section: "Budget",
    });
    const now = await readFile(path.join(folder, "plan.md"), "utf8");
    expect(now).toBe(
      DOC.replace(
        "Two people.\n",
        "Two people.\n\n### Get a quote for the host ◌\n\nAsk two hosts for a monthly quote.\n",
      ),
    );
    // Noted as kept, so the page never lands it again and no chat waits on it.
    const set = (await t.list("plan.md", now))
      .find((v) => v.id === r.thread.id)
      ?.items.find((i) => i.kind === "options");
    expect(set?.kind === "options" && set.added).toHaveLength(1);
    expect(set?.kind === "options" && set.lands).toBeFalsy();
  });

  it("leaves an open doc's tasks to its page, marked to land (2026-12-17)", async () => {
    const { threads: t, folder } = await setup({ isOpen: () => true });
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "Plan the budget work.");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(r.thread.id, "anur_propose_action", {
      title: "Get a quote for the host",
      what: "Ask two hosts for a monthly quote.",
      section: "Budget",
    });
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toBe(DOC);
    const set = (await t.list("plan.md", DOC))
      .find((v) => v.id === r.thread.id)
      ?.items.find((i) => i.kind === "options");
    expect(set?.kind === "options" && set.lands).toBe(true);
  });

  it("never lands ideas: they wait for the person to keep (2026-12-17)", async () => {
    const { threads: t, folder } = await setup({ isOpen: () => false });
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "Ways to cut the risk?");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(r.thread.id, "anur_offer_options", {
      options: [
        { title: "Load test first", text: "Run a load test." },
        { title: "Keep a backup host", text: "Pay for a second host." },
      ],
    });
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toBe(DOC);
    const set = (await t.list("plan.md", DOC))
      .find((v) => v.id === r.thread.id)
      ?.items.find((i) => i.kind === "options");
    expect(set?.kind === "options" && set.lands).toBeFalsy();
    expect(set?.kind === "options" && set.added).toEqual([]);
  });

  it("keeps a task proposed for its own box, or a box no one section is named, on the chat's box (2026-12-12)", async () => {
    const { threads: t } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Plan the risk work.");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<{ text?: string }> }
    ).tool.bind(t);
    const own = await tool(r.thread.id, "anur_propose_action", {
      title: "Test the host",
      what: "Run a load test.",
      section: "Risks",
    });
    expect(own.text).toContain("under this chat's box");
    const none = await tool(r.thread.id, "anur_propose_action", {
      title: "Hire a writer",
      what: "Find one.",
      section: "Hiring",
    });
    expect(none.text).toContain('no one section is named "Hiring"');
    const views = await t.list("plan.md", DOC);
    expect(views).toHaveLength(1);
    const sets = views[0]?.items.flatMap((i) => (i.kind === "options" ? [i.box] : [])) ?? [];
    expect(sets).toEqual([undefined, undefined]);
  });

  it("writes a status on a box the agent's own edit adds into that edit, so Keep can't clash (2026-12-11)", async () => {
    const { threads: t, support, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "LinkedIn is done: add it and mark it done.");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const copy = path.join(support, "agent", "copies", r.thread.id, "plan.md");
    const mine = DOC.replace(
      "The host is untested.",
      "The host is untested.\n\n### Schedule the LinkedIn draft\n\nRuns Tuesdays and Thursdays.",
    );
    await writeFile(copy, mine);
    const said = (await tool(r.thread.id, "anur_set_mark", {
      marks: [{ section: "Schedule the LinkedIn draft", status: "done" }],
    })) as { text?: string; error?: string };
    expect(said.text).toContain("the marks are written into your edit, and land with it");
    expect(await readFile(copy, "utf8")).toContain("### Schedule the LinkedIn draft ✅\n");
    // Nothing held for later: the doc itself isn't touched while the edit waits.
    await reply(r.thread.id, "Added and marked.");
    const views = await t.list("plan.md", DOC);
    expect(views.length).toBeGreaterThan(0);
  });

  it("still holds an owner on a box the edit adds, until the box lands", async () => {
    const { threads: t, support } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Add a task for Priyanka.");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await writeFile(
      path.join(support, "agent", "copies", r.thread.id, "plan.md"),
      DOC.replace("Two people.", "Two people.\n\n### Get a quote\n\nTwo hosts."),
    );
    const said = (await tool(r.thread.id, "anur_set_mark", {
      marks: [{ section: "Get a quote", owner: "Priyanka" }],
    })) as { text?: string };
    expect(said.text).toContain("marks are set when the edit lands in the doc");
  });

  it("doesn't propose a task the doc already has, but a heading that isn't a task never blocks one", async () => {
    const withTasks = DOC.replace(
      "Two people.",
      "Two people.\n\n### Make sample LinkedIn posts ✅\n\n### Hosting\n\nTBD.",
    );
    const { threads: t } = await setup();
    const r = await t.start("plan.md", withTasks, risks, "Plan more.");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const again = (await tool(r.thread.id, "anur_propose_action", {
      title: "Make sample LinkedIn posts",
      what: "Two sample posts.",
    })) as { text?: string };
    expect(again.text).toContain('"Make sample LinkedIn posts" is already a task in the doc');
    const fine = (await tool(r.thread.id, "anur_propose_action", {
      title: "Compare hosting prices",
      what: "Two quotes.",
    })) as { text?: string };
    expect(fine.text ?? "").not.toContain("Nothing was added");
  });

  it("sends only the section that changed, not the whole bundle again (2026-12-11)", async () => {
    const { threads: t, sent, reply, tell } = await setup();
    const r = await t.start("plan.md", DOC, risks, "First?");
    if (r.kind !== "started") throw new Error(r.reason);
    const p = sent.filter((m) => m.type === "prompt").at(-1);
    await tell(r.thread.id, {
      type: "context",
      thread: r.thread.id,
      turn: p?.type === "prompt" ? p.turn : "",
      used: 40_000,
      size: 1_000_000,
    });
    await reply(r.thread.id, "One.");
    const edited = DOC.replace("The host is untested.", "The host passed its tests.");
    await t.send(r.thread.id, "plan.md", edited, "And now?");
    const next = sent.filter((m) => m.type === "prompt").at(-1);
    const text = next?.type === "prompt" ? next.text : "";
    expect(text).toContain("Only what changed is below");
    expect(text).toContain("The host passed its tests.");
    // Not the instructions, nor the rest of the doc, again.
    expect(text).not.toContain("Answer in your reply");
    expect(text).not.toContain("Two people.");
    expect(text.endsWith("And now?")).toBe(true);
  });

  describe("what a later turn is told, against what the agent knows (2026-12-11)", () => {
    /** The agent says how full its context is, as Claude Code does each turn. */
    const reports = async (
      tell: (thread: string, m: ToMain) => Promise<void>,
      sent: ToHost[],
      thread: string,
      used = 40_000,
    ) => {
      const p = sent.filter((m) => m.type === "prompt").at(-1);
      await tell(thread, {
        type: "context",
        thread,
        turn: p?.type === "prompt" ? p.turn : "",
        used,
        size: 1_000_000,
      });
    };
    const promptAt = (sent: ToHost[], i = -1) => {
      const p = sent.filter((m) => m.type === "prompt").at(i);
      return p?.type === "prompt" ? p.text : "";
    };

    it("tells nothing when only a plugin's time moved on", async () => {
      let when = "just now";
      const plugins = {
        ids: () => ["git"],
        context: () => Promise.resolve([{ label: "Git", lines: [`Git: Synced ${when}.`] }]),
      };
      const { threads: t, sent, reply } = await setup({ plugins });
      const r = await t.start("plan.md", DOC, risks, "First?");
      if (r.kind !== "started") throw new Error(r.reason);
      expect(promptAt(sent)).toContain("Git: Synced just now.");
      await reply(r.thread.id, "One.");
      when = "1m ago";
      await t.send(r.thread.id, "plan.md", DOC, "Second?");
      expect(promptAt(sent)).toBe("Second?");
    });

    it("doesn't send back the agent's own edit once it's in the doc as it wrote it", async () => {
      const { threads: t, sent, reply, support } = await setup();
      const r = await t.start("plan.md", DOC, risks, "Add a mitigation.");
      if (r.kind !== "started") throw new Error(r.reason);
      // The agent edits its working copy during its turn.
      const mine = DOC.replace(
        "The host is untested.",
        "The host is untested.\n\nMitigation: a staging run.",
      );
      await writeFile(path.join(support, "agent", "copies", r.thread.id, "plan.md"), mine);
      await reply(r.thread.id, "Added.");
      // The person used it as written: the doc now reads as the agent's copy.
      await t.send(r.thread.id, "plan.md", mine, "Thanks. Next?");
      expect(promptAt(sent)).not.toContain("Only what changed");
      expect(promptAt(sent)).toContain("Thanks. Next?");
    });

    it("sends the agent's edit as it now reads when the person changed it on the way in", async () => {
      const { threads: t, sent, reply, support, tell } = await setup();
      const r = await t.start("plan.md", DOC, risks, "Add a mitigation.");
      if (r.kind !== "started") throw new Error(r.reason);
      await reports(tell, sent, r.thread.id);
      const mine = DOC.replace(
        "The host is untested.",
        "The host is untested.\n\nMitigation: a staging run.",
      );
      await writeFile(path.join(support, "agent", "copies", r.thread.id, "plan.md"), mine);
      await reply(r.thread.id, "Added.");
      const theirs = mine.replace("a staging run", "a load test in staging");
      await t.send(r.thread.id, "plan.md", theirs, "Next?");
      const text = promptAt(sent);
      expect(text).toContain("Only what changed is below");
      expect(text).toContain("Mitigation: a load test in staging.");
      expect(text).not.toContain("Two people.");
    });

    it("sends nothing again after a restart when nothing changed, and only the change when it did", async () => {
      const first = await setup();
      const r = await first.threads.start("plan.md", DOC, risks, "First?");
      if (r.kind !== "started") throw new Error(r.reason);
      await first.reply(r.thread.id, "One.");
      await first.threads.close();
      // The same folder and Mac, Anur opened again: the session resumes.
      const again = (await import("./threads.ts")).Threads;
      const versions = new SectionVersions(first.folder, "dev1");
      const hub2 = fakeHub();
      threads = new again({
        folder: first.folder,
        device: "dev1",
        appSupport: first.support,
        hub: hub2.hub,
        hookScript: "/x/hook.js",
        node: "/x/node",
        locate: (rel, text) => versions.locate(rel, text),
        emit: () => undefined,
        previewsChanged: () => undefined,
        defaultAgent: () => "claude-code",
      });
      await threads.send(r.thread.id, "plan.md", DOC, "Still there?");
      await reports(hub2.tell, hub2.sent, r.thread.id);
      // No bundle again: only how edits land in the person's mode, told to a resumed chat as before.
      expect(promptAt(hub2.sent)).not.toContain("They now read:");
      expect(promptAt(hub2.sent)).not.toContain("Only what changed");
      expect(promptAt(hub2.sent).length).toBeLessThan(400);
      await hub2.reply(r.thread.id, "Yes.");
      const edited = DOC.replace("Two people.", "Three people.");
      await threads.send(r.thread.id, "plan.md", edited, "And now?");
      expect(promptAt(hub2.sent)).toContain("Three people.");
      expect(promptAt(hub2.sent)).not.toContain("Answer in your reply");
    });

    it("sends the whole bundle the turn after the agent says it compacted, however little it shrank", async () => {
      const { threads: t, sent, reply, tell } = await setup();
      const r = await t.start("plan.md", DOC, risks, "First?");
      if (r.kind !== "started") throw new Error(r.reason);
      await reports(tell, sent, r.thread.id, 43_000);
      await reply(r.thread.id, "One.");
      await t.send(r.thread.id, "plan.md", DOC, "/compact");
      // As in the real run (2026-12-11): 43,041 tokens to 42,016, far from half.
      expect(promptAt(sent)).toBe("/compact");
      const p = sent.filter((m) => m.type === "prompt").at(-1);
      await tell(r.thread.id, {
        type: "compacted",
        thread: r.thread.id,
        turn: p?.type === "prompt" ? p.turn : "",
      });
      await reports(tell, sent, r.thread.id, 42_000);
      await reply(r.thread.id, "");
      await t.send(r.thread.id, "plan.md", DOC, "Quote the Budget.");
      expect(promptAt(sent)).toContain("They now read:");
      expect(promptAt(sent)).toContain("Two people.");
      // And once sent, the turn after is back to only what changed.
      await reply(r.thread.id, "Two people.");
      await t.send(r.thread.id, "plan.md", DOC, "Thanks.");
      expect(promptAt(sent)).toBe("Thanks.");
    });

    it("sends a command for the agent alone, and what was due with the next turn", async () => {
      const { threads: t, sent, reply, tell } = await setup();
      const r = await t.start("plan.md", DOC, risks, "First?");
      if (r.kind !== "started") throw new Error(r.reason);
      await reports(tell, sent, r.thread.id);
      await reply(r.thread.id, "One.");
      // A change is due when the person types a command: in front of it, it wouldn't run.
      const edited = DOC.replace("Two people.", "Three people.");
      await t.send(r.thread.id, "plan.md", edited, "/review");
      expect(promptAt(sent)).toBe("/review");
      await reply(r.thread.id, "Reviewed.");
      await t.send(r.thread.id, "plan.md", edited, "And now?");
      expect(promptAt(sent)).toContain("Three people.");
      expect(promptAt(sent)).toContain("Only what changed is below");
    });

    it("sends the bundle whole after /compact or /clear, even with no report from the agent", async () => {
      for (const command of ["/compact", "/clear"]) {
        const { threads: t, sent, reply, tell } = await setup();
        const r = await t.start("plan.md", DOC, risks, "First?");
        if (r.kind !== "started") throw new Error(r.reason);
        await reports(tell, sent, r.thread.id);
        await reply(r.thread.id, "One.");
        await t.send(r.thread.id, "plan.md", DOC, command);
        expect(promptAt(sent)).toBe(command);
        await reply(r.thread.id, "");
        await t.send(r.thread.id, "plan.md", DOC, "Quote the Budget.");
        expect(promptAt(sent)).toContain("They now read:");
        await t.close();
      }
    });

    it("sends the whole bundle when it changed to an agent that never said how full it is", async () => {
      const { threads: t, sent, reply } = await setup();
      const r = await t.start("plan.md", DOC, risks, "First?");
      if (r.kind !== "started") throw new Error(r.reason);
      await reply(r.thread.id, "One.");
      // Nothing changed: still only the message, as before.
      await t.send(r.thread.id, "plan.md", DOC, "Second?");
      expect(promptAt(sent)).toBe("Second?");
      await reply(r.thread.id, "Two.");
      // A change: the whole bundle, since a compaction it didn't report can't be heard.
      const edited = DOC.replace("Two people.", "Three people.");
      await t.send(r.thread.id, "plan.md", edited, "And now?");
      expect(promptAt(sent)).toContain("They now read:");
      expect(promptAt(sent)).toContain("Three people.");
    });

    it("sends the whole bundle again after the agent compacted its context", async () => {
      const { threads: t, sent, reply, tell } = await setup();
      const r = await t.start("plan.md", DOC, risks, "First?");
      if (r.kind !== "started") throw new Error(r.reason);
      const turnOf = () => {
        const p = sent.filter((m) => m.type === "prompt").at(-1);
        return p?.type === "prompt" ? p.turn : "";
      };
      await tell(r.thread.id, {
        type: "context",
        thread: r.thread.id,
        turn: turnOf(),
        used: 400_000,
        size: 1_000_000,
      });
      await reply(r.thread.id, "One.");
      await t.send(r.thread.id, "plan.md", DOC, "Second?");
      expect(promptAt(sent)).toBe("Second?");
      await tell(r.thread.id, {
        type: "context",
        thread: r.thread.id,
        turn: turnOf(),
        used: 90_000,
        size: 1_000_000,
      });
      await reply(r.thread.id, "Two.");
      await t.send(r.thread.id, "plan.md", DOC, "Third?");
      expect(promptAt(sent)).toContain("They now read:");
      expect(promptAt(sent)).toContain("Answer in your reply");
    });
  });

  it("sends a second message once the running reply ends, instead of refusing it", async () => {
    const { threads: t, sent, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "First?");
    if (r.kind !== "started") throw new Error(r.reason);
    const second = t.send(r.thread.id, "plan.md", DOC, "Again?");
    await new Promise((done) => setTimeout(done, 20));
    expect(sent.filter((m) => m.type === "prompt")).toHaveLength(1);
    await reply(r.thread.id, "One.");
    expect(await second).toEqual({ kind: "sent" });
    const last = sent.filter((m) => m.type === "prompt").at(-1);
    expect(last?.type === "prompt" && last.text).toBe("Again?");
  });

  it("rebuilds a thread whose session can't be resumed, from its bundle and chat", async () => {
    const { threads: t, sent, reply, tell } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Remember HERON.");
    if (r.kind !== "started") throw new Error(r.reason);
    const first = sent.filter((m) => m.type === "prompt").at(-1);
    if (first?.type !== "prompt") throw new Error("not asked");
    await tell(r.thread.id, {
      type: "tool",
      thread: r.thread.id,
      turn: first.turn,
      toolUse: "tu-1",
      title: "grep -ri heron notes/",
      kind: "search",
      status: "completed",
      input: { command: "grep -ri heron notes/" },
      name: "Bash",
    });
    await reply(r.thread.id, "OK.");
    await t.send(r.thread.id, "plan.md", DOC, "Which word?");
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    if (asked?.type !== "prompt") throw new Error("not asked");
    expect(asked.spec.resume).toBe("s-1");
    // The saved session is gone, as after Claude Code removes old transcripts.
    await tell(r.thread.id, {
      type: "error",
      thread: r.thread.id,
      turn: asked.turn,
      message: "resume-failed",
    });
    const rebuilt = sent.filter((m) => m.type === "prompt").at(-1);
    if (rebuilt?.type !== "prompt") throw new Error("not rebuilt");
    expect(rebuilt.spec.resume).toBeNull();
    expect(rebuilt.turn).toBe(asked.turn);
    expect(rebuilt.text).toContain("## This section: Plan > Risks");
    expect(rebuilt.text).toContain("The person: Remember HERON.\n\nYou: OK.");
    // What it used then, by name only (results may be stale).
    expect(rebuilt.text).toContain("What you used in this thread then");
    expect(rebuilt.text).toContain("- grep -ri heron notes/");
    expect(rebuilt.text).not.toContain("The person: Which word?");
    expect(rebuilt.text).toMatch(/Which word\?$/);
  });

  it("records an agent that couldn't answer as an error on the thread", async () => {
    const { threads: t, sent, tell } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Hello?");
    if (r.kind !== "started") throw new Error(r.reason);
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    if (asked?.type !== "prompt") throw new Error("not asked");
    await tell(r.thread.id, {
      type: "error",
      thread: r.thread.id,
      turn: asked.turn,
      message: "Claude Code isn't installed.",
    });
    const [listed] = await t.list("plan.md", DOC);
    expect(listed?.busy).toBe(false);
    expect(listed?.items.at(-1)).toEqual({
      kind: "error",
      turn: asked.turn,
      text: "Claude Code isn't installed.",
    });
  });

  it("gives each turn a working copy, named in the bundle, and turns its edits into a preview", async () => {
    const { support, threads: t, sent, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Tighten the risk.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copy = path.join(support, "agent", "copies", r.thread.id, "plan.md");
    const asked = sent.find((m) => m.type === "prompt");
    expect(asked?.type === "prompt" && asked.text).toContain(`is at \`${copy}\``);
    expect(await readFile(copy, "utf8")).toBe(DOC);
    // The agent edits its copy, then the turn ends.
    await writeFile(copy, DOC.replace("The host is untested.", "The host has no tests yet."));
    await reply(r.thread.id, "Done.");
    const [preview] = await t.listPreviews("plan.md", DOC);
    expect(preview?.title).toBe("Tighten the risk.");
    expect(preview?.parts.map((p) => [p.path, p.base, p.proposed])).toEqual([
      [
        ["Plan", "Risks"],
        "## Risks\n\nThe host is untested.\n\n",
        "## Risks\n\nThe host has no tests yet.\n\n",
      ],
    ]);
  });

  it("offers no edit, nor counts one, to a section gone from the doc; renamed, it follows (Use did nothing)", async () => {
    const { support, threads: t, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Tighten the risk.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copy = path.join(support, "agent", "copies", r.thread.id, "plan.md");
    await writeFile(copy, DOC.replace("The host is untested.", "The host has no tests yet."));
    await reply(r.thread.id, "Done.");
    const renamed = DOC.replace("## Risks", "## Dangers");
    const [moved] = await t.listPreviews("plan.md", renamed);
    expect(moved?.parts.map((p) => p.path)).toEqual([["Plan", "Dangers"]]);
    const gone = DOC.replace("## Risks\n\nThe host is untested.\n\n", "");
    expect(await t.listPreviews("plan.md", gone)).toEqual([]);
    expect(await t.changeSetOf(r.thread.id, "plan.md", gone)).toEqual([]);
  });

  it("shows each saved edit to its own doc while the turn runs; a read of it doesn't", async () => {
    const { support, threads: t, sent, tell, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Tighten the risk.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copy = path.join(support, "agent", "copies", r.thread.id, "plan.md");
    const prompt = sent.filter((m) => m.type === "prompt").at(-1);
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    const step = (toolUse: string, name: string) =>
      tell(r.thread.id, {
        type: "tool",
        thread: r.thread.id,
        turn: prompt.turn,
        toolUse,
        title: name,
        kind: "edit",
        status: "completed",
        input: { file_path: copy },
        name,
      });
    await writeFile(copy, DOC.replace("The host is untested.", "The host has no tests yet."));
    // Written to disk but only read back: nothing shows yet.
    await step("u1", "Read");
    expect(await t.listPreviews("plan.md", DOC)).toEqual([]);
    await step("u2", "Write");
    const [mid] = await t.listPreviews("plan.md", DOC);
    expect(mid?.parts.map((p) => p.proposed)).toEqual([
      "## Risks\n\nThe host has no tests yet.\n\n",
    ]);
    // A second edit in the same turn replaces it; the turn's end leaves it as is.
    await writeFile(copy, DOC.replace("The host is untested.", "The host has no tests, no CI."));
    await step("u3", "Edit");
    await reply(r.thread.id, "Done.");
    const previews = await t.listPreviews("plan.md", DOC);
    expect(previews).toHaveLength(1);
    expect(previews[0]?.parts.map((p) => p.proposed)).toEqual([
      "## Risks\n\nThe host has no tests, no CI.\n\n",
    ]);
  });

  it("shows a shell write to its own doc while the turn runs, as a Write's", async () => {
    const { support, threads: t, sent, tell } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Tighten the risk.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copy = path.join(support, "agent", "copies", r.thread.id, "plan.md");
    const prompt = sent.filter((m) => m.type === "prompt").at(-1);
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    const bash = (toolUse: string, command: string) =>
      tell(r.thread.id, {
        type: "tool",
        thread: r.thread.id,
        turn: prompt.turn,
        toolUse,
        title: command,
        kind: "execute",
        status: "completed",
        input: { command },
        name: "Bash",
      });
    // A command that changes nothing shows nothing.
    await bash("u1", "ls");
    expect(await t.listPreviews("plan.md", DOC)).toEqual([]);
    await writeFile(copy, DOC.replace("The host is untested.", "The host has no tests yet."));
    await bash("u2", `cat > "${copy}" <<'EOF'`);
    const [mid] = await t.listPreviews("plan.md", DOC);
    expect(mid?.parts.map((p) => p.proposed)).toEqual([
      "## Risks\n\nThe host has no tests yet.\n\n",
    ]);
  });

  it("keeps a second edit to lines its first edit wrote, once the first has landed on the page", async () => {
    const { support, threads: t, sent, tell, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Tighten the risk.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copy = path.join(support, "agent", "copies", r.thread.id, "plan.md");
    const prompt = sent.filter((m) => m.type === "prompt").at(-1);
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    const step = (toolUse: string) =>
      tell(r.thread.id, {
        type: "tool",
        thread: r.thread.id,
        turn: prompt.turn,
        toolUse,
        title: "Edit",
        kind: "edit",
        status: "completed",
        input: { file_path: copy },
        name: "Edit",
      });
    const first = DOC.replace("The host is untested.", "The host has no tests yet.");
    await writeFile(copy, first);
    await step("u1");
    // The page uses the edit as it lands, and says the doc's text now.
    await t.list("plan.md", first);
    const second = first.replace("no tests yet.", "no tests yet.\n\nNor any CI.");
    await writeFile(copy, second);
    await step("u2");
    await reply(r.thread.id, "Done.");
    const previews = await t.listPreviews("plan.md", first);
    expect(previews[0]?.parts.map((p) => p.proposed)).toEqual([
      "## Risks\n\nThe host has no tests yet.\n\nNor any CI.\n\n",
    ]);
  });

  it("starts the next turn's copy from the doc with the preview made, and merges onto newer typing", async () => {
    const { support, threads: t, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Tighten the risk.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copy = path.join(support, "agent", "copies", r.thread.id, "plan.md");
    const once = DOC.replace("The host is untested.", "The host has no tests yet.");
    await writeFile(copy, once);
    await reply(r.thread.id, "Done.");
    // The person typed in Budget meanwhile; the next turn's copy has both.
    const typed = DOC.replace("Two people.", "Two people, part time.");
    await t.send(r.thread.id, "plan.md", typed, "And the budget line?");
    expect(await readFile(copy, "utf8")).toBe(
      once.replace("Two people.", "Two people, part time."),
    );
    await writeFile(
      copy,
      (await readFile(copy, "utf8")).replace("part time.", "part time, from May."),
    );
    await reply(r.thread.id, "Done.");
    const [preview] = await t.listPreviews("plan.md", typed);
    expect(preview?.parts.map((p) => p.path.at(-1))).toEqual(["Risks", "Budget"]);
    expect(preview?.parts[1]?.proposed).toBe("## Budget\n\nTwo people, part time, from May.\n");
  });

  it("keeps a page the agent made in attachments beside the doc instead (30.41)", async () => {
    const { folder, support, threads: t, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Draft a metrics page.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copies = path.join(support, "agent", "copies", r.thread.id);
    await mkdir(path.join(copies, "attachments", "Notes"), { recursive: true });
    await writeFile(path.join(copies, "attachments", "Notes", "Metrics.md"), "# Metrics\n");
    await reply(r.thread.id, "Made it.");
    expect(await readFile(path.join(folder, "Metrics.md"), "utf8")).toContain("# Metrics");
    await expect(
      readFile(path.join(folder, "attachments", "Notes", "Metrics.md"), "utf8"),
    ).rejects.toThrow();
  });

  describe("a folder's standard plugins (Git)", () => {
    const git = {
      id: "git",
      name: "Git",
      what: "Put this folder on GitHub and keep it in sync.",
      status: "Synced 3m ago",
      actions: [
        { id: "createRepo", label: "Create private repo on GitHub" },
        { id: "syncNow", label: "Sync now" },
      ],
    };
    const withGit = (on: boolean) => {
      const ran: string[] = [];
      return {
        ran,
        plugins: {
          ids: () => [],
          context: () => Promise.resolve([]),
          standard: () => Promise.resolve(on ? [git] : []),
          act: (id: string, action: string) => {
            ran.push(`${id}:${action}`);
            return Promise.resolve("Synced with GitHub.");
          },
        },
      };
    };
    const pushTurn = async (
      t: Threads,
      tell: (th: string, m: ToMain) => Promise<void>,
      reply: (th: string, text: string) => Promise<void>,
      sent: ToHost[],
      command: string,
    ) => {
      const r = await t.start("plan.md", DOC, risks, "Push this to my GitHub.");
      if (r.kind !== "started") throw new Error(r.reason);
      const prompt = sent.filter((m) => m.type === "prompt").at(-1);
      if (prompt?.type !== "prompt") throw new Error("nothing was asked");
      await tell(r.thread.id, {
        type: "tool",
        thread: r.thread.id,
        turn: prompt.turn,
        toolUse: "u1",
        title: command,
        kind: "execute",
        status: "completed",
        input: { command },
        name: "Bash",
      });
      await reply(r.thread.id, "Pushed.");
      await new Promise((ok) => setTimeout(ok, 30));
      return { r, prompt };
    };

    it("tells the agent the plugin is on, its status and the actions it may run", async () => {
      const { plugins } = withGit(true);
      const { threads: t, sent } = await setup({ plugins });
      await t.start("plan.md", DOC, risks, "Push this to my GitHub.");
      const prompt = sent.filter((m) => m.type === "prompt").at(-1);
      const text = prompt?.type === "prompt" ? prompt.text : "";
      expect(text).toContain("Plugins on in this folder");
      expect(text).toContain("syncNow (Sync now)");
      expect(text).toContain(".anur/ included");
    });

    it("runs a plugin's action for the agent, and refuses one it doesn't offer", async () => {
      const { plugins, ran } = withGit(true);
      const { threads: t } = await setup({ plugins });
      const tool = (
        t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
      ).tool.bind(t);
      const r = await t.start("plan.md", DOC, risks, "Sync it.");
      if (r.kind !== "started") throw new Error(r.reason);
      expect(
        await tool(r.thread.id, "anur_plugin_action", { plugin: "git", action: "syncNow" }),
      ).toEqual({
        text: "Git: Sync now. Synced with GitHub.",
      });
      expect(
        await tool(r.thread.id, "anur_plugin_action", {
          plugin: "git",
          action: "continueInICloud",
        }),
      ).toHaveProperty("error");
      expect(ran).toEqual(["git:syncNow"]);
    });

    it("syncs through Git when a turn pushed by hand, so .anur/ follows", async () => {
      const { plugins, ran } = withGit(true);
      const { threads: t, tell, reply, sent } = await setup({ plugins });
      await pushTurn(
        t,
        tell,
        reply,
        sent,
        "git add -A && git commit -m x && git push -u origin main",
      );
      expect(ran).toEqual(["git:syncNow"]);
    });

    it("doesn't sync after a turn that didn't push, or with Git off", async () => {
      const on = withGit(true);
      const a = await setup({ plugins: on.plugins });
      await pushTurn(a.threads, a.tell, a.reply, a.sent, "git status");
      expect(on.ran).toEqual([]);
      await a.threads.close();
      const off = withGit(false);
      const b = await setup({ plugins: off.plugins });
      await pushTurn(b.threads, b.tell, b.reply, b.sent, "git push");
      expect(off.ran).toEqual([]);
      expect(b.sent.filter((m) => m.type === "prompt").at(-1)).toBeDefined();
    });
  });

  it("is busy while a thread works, so a quiet restart waits, and not once it's done", async () => {
    const { threads: t, reply } = await setup();
    expect(t.busy()).toBe(false);
    const r = await t.start("plan.md", DOC, risks, "Is the host a real risk?");
    if (r.kind !== "started") throw new Error(r.reason);
    expect(t.busy()).toBe(true);
    await reply(r.thread.id, "It is.");
    expect(t.busy()).toBe(false);
  });

  it("removes a page to the Trash and brings it back from the thread (30.43)", async () => {
    const { folder, threads: t } = await setup();
    await writeFile(path.join(folder, "Old plan.md"), "# Old plan\n");
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const r = await t.start("plan.md", DOC, risks, "Split it.");
    if (r.kind !== "started") throw new Error(r.reason);
    await tool(r.thread.id, "anur_remove_doc", { path: "Old plan.md" });
    await expect(readFile(path.join(folder, "Old plan.md"), "utf8")).rejects.toThrow();
    const own = (await tool(r.thread.id, "anur_remove_doc", { path: "plan.md" })) as {
      error?: string;
    };
    expect(own.error).toMatch(/own doc/);
    const gone = (await t.list("plan.md", DOC))
      .find((v) => v.id === r.thread.id)
      ?.items.find((i) => i.kind === "page-gone");
    if (gone?.kind !== "page-gone") throw new Error("no note");
    expect(gone).toMatchObject({ doc: "Old plan.md", why: "removed", back: false });
    expect(await t.pageBack(r.thread.id, gone.id)).toEqual({ kind: "back" });
    expect(await readFile(path.join(folder, "Old plan.md"), "utf8")).toBe("# Old plan\n");
  });

  it("skips a page made for a section removed while the thread ran (30.43)", async () => {
    const { folder, support, threads: t, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "One note per section.");
    if (r.kind !== "started") throw new Error(r.reason);
    // Meanwhile the person removes Budget from the doc.
    const without = DOC.replace(/## Budget[\s\S]*$/, "");
    await t.list("plan.md", without);
    const copies = path.join(support, "agent", "copies", r.thread.id);
    await writeFile(path.join(copies, "plan - Budget.md"), "# Budget\n\nBack to [[plan#Budget]]\n");
    await writeFile(path.join(copies, "plan - Risks.md"), "# Risks\n\nBack to [[plan#Risks]]\n");
    await reply(r.thread.id, "Made the notes.");
    await expect(readFile(path.join(folder, "plan - Budget.md"), "utf8")).rejects.toThrow();
    expect(await readFile(path.join(folder, "plan - Risks.md"), "utf8")).toContain("# Risks");
    const skipped = (await t.list("plan.md", without))
      .find((v) => v.id === r.thread.id)
      ?.items.find((i) => i.kind === "page-gone");
    expect(skipped).toMatchObject({ doc: "plan - Budget.md", why: "skipped" });
  });

  it("sets owners from a thread: on its doc at once, on a doc it makes as that lands", async () => {
    const changed: [string, boolean | undefined][] = [];
    const {
      folder,
      support,
      threads: t,
      reply,
    } = await setup({
      marksChanged: (rel, people) => changed.push([rel, people]),
    });
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    // Marks are written at the end of their headings, in the file on disk.
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "Red is me, green is Priyanka.");
    if (r.kind !== "started") throw new Error(r.reason);
    const now = (await tool(r.thread.id, "anur_set_mark", {
      doc: "plan",
      marks: [{ section: "Risks", owner: "Priyanka" }],
    })) as { text?: string };
    expect(now.text).toContain('Marked "Plan > Risks" in plan.md.');
    expect(changed).toEqual([["plan.md", true]]);
    const read = (await tool(r.thread.id, "anur_outline", {})) as { text?: string };
    expect(read.text).toMatch(/Risks \[[^\]]*owner: Priyanka/);
    const onDisk = await readFile(path.join(folder, "plan.md"), "utf8");
    expect(onDisk).toContain("## Risks @Priyanka\n");
    expect(await t.outlineOf("plan.md", onDisk)).toMatch(/Risks \[[^\]]*owner: Priyanka/);
    // A doc the agent makes this turn is only in its working copy until the turn ends.
    const sprint = "# Sprint\n\n## Customers\n\nFive calls a day.\n";
    const copies = path.join(support, "agent", "copies", r.thread.id);
    await writeFile(path.join(copies, "Sprint.md"), sprint);
    const later = (await tool(r.thread.id, "anur_set_mark", {
      doc: path.join(copies, "Sprint.md"),
      marks: [{ section: "Customers", owner: "Duy", status: "in_progress" }],
    })) as { text?: string };
    expect(later.text).toMatch(/Sprint\.md is new.*as this reply ends/);
    const notYet = (await tool(r.thread.id, "anur_outline", { doc: "Sprint" })) as {
      error?: string;
    };
    expect(notYet.error).toMatch(/isn't in the folder yet/);
    await reply(r.thread.id, "Made the map.");
    const landed = await readFile(path.join(folder, "Sprint.md"), "utf8");
    expect(await t.outlineOf("Sprint.md", landed)).toMatch(
      /Customers \[[^\]]*in_progress, owner: Duy/,
    );
    expect(changed.at(-1)).toEqual(["Sprint.md", true]);
    const missing = (await tool(r.thread.id, "anur_set_mark", {
      doc: "Nowhere",
      marks: [{ section: "X", owner: "Duy" }],
    })) as { error?: string };
    expect(missing.error).toBe("There's no doc Nowhere.md in this folder.");
  });

  it("sets owners on boxes a thread's edit adds once the edit lands", async () => {
    const changed: [string, boolean | undefined][] = [];
    const {
      folder,
      support,
      threads: t,
    } = await setup({
      marksChanged: (rel, people) => changed.push([rel, people]),
    });
    const file = path.join(folder, "plan.md");
    await writeFile(file, DOC);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const r = await t.start("plan.md", DOC, risks, "Add hiring; it's Priyanka's.");
    if (r.kind !== "started") throw new Error(r.reason);
    const withHiring = `${DOC}\n## Hiring\n\nOne designer.\n`;
    await writeFile(path.join(support, "agent", "copies", r.thread.id, "plan.md"), withHiring);
    const said = (await tool(r.thread.id, "anur_set_mark", {
      marks: [
        { section: "Plan > Hiring", owner: "Priyanka" },
        { section: "Risks", status: "done" },
        { section: "Nowhere", owner: "Duy" },
      ],
    })) as { text?: string };
    expect(said.text).toContain('Marked "Plan > Risks" in plan.md.');
    expect(said.text).toContain('"Plan > Hiring" is a box your edit adds');
    expect(said.text).toContain('There\'s no section "Nowhere"');
    expect(await readFile(file, "utf8")).not.toContain("Priyanka");
    // The page uses the edit and saves it: its text now has the box.
    const saved = `${await readFile(file, "utf8")}\n## Hiring\n\nOne designer.\n`;
    await writeFile(file, saved);
    await t.list("plan.md", saved);
    await eventually(async () => {
      expect(await t.outlineOf("plan.md", await readFile(file, "utf8"))).toMatch(
        /Hiring \[[^\]]*owner: Priyanka/,
      );
    });
    expect(changed.at(-1)).toEqual(["plan.md", true]);
  });

  it("takes an owner's first name as the one teammate who has it", async () => {
    const { folder, threads: t } = await setup();
    await notePerson(folder, "dev1", "Duy Tran", "itduyduc");
    await notePerson(folder, "dev2", "Harshit Khandelwal", "harshit-pi");
    const file = path.join(folder, "plan.md");
    await writeFile(file, DOC);
    await t.marksOf("plan.md", DOC, [
      { section: "Risks", owner: "Duy" },
      { section: "Budget", owner: "harshit" },
    ]);
    // As anur_outline prints a person, "Name (handle)".
    await t.marksOf("plan.md", await readFile(file, "utf8"), [
      { section: "Budget", owner: "Harshit Khandelwal (harshit-pi)" },
    ]);
    const outline = await t.outlineOf("plan.md", await readFile(file, "utf8"));
    expect(outline).toMatch(/Risks \[[^\]]*owner: Duy Tran \(itduyduc\)/);
    expect(outline).toMatch(/Budget \[[^\]]*owner: Harshit Khandelwal \(harshit-pi\)/);
    expect((await peopleIn(folder)).map((p) => p.name)).toEqual(["Duy Tran", "Harshit Khandelwal"]);
  });

  it("moves a thread to another agent: a new session there, rebuilt from its bundle and chat", async () => {
    const { threads: t, sent, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Remember HERON.");
    if (r.kind !== "started") throw new Error(r.reason);
    expect(r.thread.agent).toBe("claude-code");
    await reply(r.thread.id, "OK.");
    t.setAgent(r.thread.id, "codex");
    await t.send(r.thread.id, "plan.md", DOC, "Which word?");
    const moved = sent.filter((m) => m.type === "prompt").at(-1);
    if (moved?.type !== "prompt") throw new Error("not asked");
    expect(moved.spec.agent).toBe("codex");
    expect(moved.spec.resume).toBeNull();
    expect(moved.text).toContain("## This section: Plan > Risks");
    expect(moved.text).toContain("The person: Remember HERON.\n\nYou: OK.");
    await reply(r.thread.id, "HERON.", "codex-1");
    const [listed] = await t.list("plan.md", DOC);
    expect(listed?.agent).toBe("codex");
    // Back on Claude Code, its old session can't hold what Codex said: rebuilt again.
    t.setAgent(r.thread.id, "claude-code");
    await t.send(r.thread.id, "plan.md", DOC, "And now?");
    const back = sent.filter((m) => m.type === "prompt").at(-1);
    expect(back?.type === "prompt" && back.spec.resume).toBeNull();
    expect(back?.type === "prompt" && back.text).toContain("You: HERON.");
  });

  it("merges an edit that background work makes to the copy after the turn ended", async () => {
    const { support, threads: t, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Tighten the risk.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copy = path.join(support, "agent", "copies", r.thread.id, "plan.md");
    await writeFile(copy, DOC.replace("The host is untested.", "The host has no tests yet."));
    await reply(r.thread.id, "Done; a background check is still running.");
    // The background work edits the copy again, after the turn.
    await writeFile(
      copy,
      DOC.replace("The host is untested.", "The host has no tests yet; CI is red."),
    );
    await eventually(async () => {
      const [preview] = await t.listPreviews("plan.md", DOC);
      expect(preview?.parts[0]?.proposed).toContain("The host has no tests yet; CI is red.");
    });
  }, 15_000);

  it("opens a session ahead, and the next thread takes it", async () => {
    const { threads: t, sent } = await setup();
    await t.list("plan.md", DOC);
    await new Promise((r) => setTimeout(r, 50));
    const warm = sent.find((m) => m.type === "warm");
    if (warm?.type !== "warm") throw new Error("no spare session was opened");
    const r = await t.start("plan.md", DOC, risks, "Tighten the risk.");
    if (r.kind !== "started") throw new Error(r.reason);
    expect(r.thread.id).toBe(warm.spec.thread);
    // A new spare for the thread after this one.
    await new Promise((res) => setTimeout(res, 50));
    const spares = sent.filter((m) => m.type === "warm");
    expect(spares).toHaveLength(2);
    expect(spares[1]?.type === "warm" && spares[1].spec.thread).not.toBe(r.thread.id);
  });

  it("opens a session ahead as soon as a box to ask in is up, its copies folder made first", async () => {
    const { support, threads: t, sent } = await setup();
    t.warm();
    let copiesThere = false;
    await eventually(() => {
      const warm = sent.find((m) => m.type === "warm");
      if (warm?.type !== "warm") throw new Error("no spare session was opened");
      copiesThere = existsSync(path.join(support, "agent", "copies", warm.spec.thread));
      return Promise.resolve();
    });
    expect(copiesThere).toBe(true);
  });

  it("opens the spare on the agent the box shows, and keeps it there", async () => {
    const { threads: t, sent } = await setup();
    t.warm("kiro");
    await eventually(() => {
      const warm = sent.find((m) => m.type === "warm");
      if (warm?.type !== "warm" || warm.spec.agent !== "kiro") throw new Error("no spare on Kiro");
      return Promise.resolve();
    });
    await t.list("Plan.md", "# Plan\n");
    expect(sent.filter((m) => m.type === "warm")).toHaveLength(1);
  });

  it("reopens the spare when its agent's models change, and leaves another agent's alone", async () => {
    const { threads: t, sent } = await setup();
    const warms = () => sent.flatMap((m) => (m.type === "warm" ? [m.spec.thread] : []));
    t.warm();
    await eventually(() => {
      if (warms().length !== 1) throw new Error("no spare session was opened");
      return Promise.resolve();
    });
    t.renewSpare("kiro");
    expect(sent.some((m) => m.type === "close")).toBe(false);
    t.renewSpare("claude-code");
    await eventually(() => {
      if (warms().length !== 2) throw new Error("the spare wasn't reopened");
      return Promise.resolve();
    });
    expect(sent.find((m) => m.type === "close")).toMatchObject({ thread: warms()[0] });
  });

  it("says in the thread when its edit lands in another doc", async () => {
    const { folder, support, threads: t, reply } = await setup();
    const other = "# Pricing\n\n## Plans\n\nPaid: £4.\n";
    await writeFile(path.join(folder, "pricing.md"), other);
    const r = await t.start("plan.md", DOC, risks, "Fix the price in pricing.md.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copies = path.join(support, "agent", "copies", r.thread.id);
    await writeFile(path.join(copies, "pricing.md"), other.replace("£4", "£3"));
    await reply(r.thread.id, "Proposed.");
    // The turn's merge runs after it ends; wait for it rather than a fixed time.
    const proposed = async () =>
      (await t.list("plan.md", DOC))
        .find((x) => x.id === r.thread.id)
        ?.items.find((i) => i.kind === "proposed");
    for (let n = 0; n < 50 && !(await proposed()); n++)
      await new Promise((res) => setTimeout(res, 100));
    expect(await proposed()).toEqual({
      kind: "proposed",
      doc: "pricing.md",
      sections: [["Pricing", "Plans"]],
    });
    expect(await readFile(path.join(folder, "pricing.md"), "utf8")).toBe(other);
  });

  describe("an edit to another doc, where edits land", () => {
    const other = "# Pricing\n\n## Plans\n\nPaid: £4.\n";
    const landing = (open: boolean) =>
      setup({
        knownOptions: () =>
          [
            {
              id: "mode",
              name: "Mode",
              current: "acceptEdits",
              choices: [{ value: "default" }, { value: "acceptEdits" }, { value: "plan" }],
            },
          ] as never,
        isOpen: (rel) => open && rel === "pricing.md",
      });
    const changes = async (t: Threads, thread: string) =>
      (await t.list("plan.md", DOC))
        .find((x) => x.id === thread)
        ?.items.flatMap((i) =>
          i.kind === "proposed" || i.kind === "auto-used" ? [[i.kind, i.doc, i.sections]] : [],
        ) ?? [];

    it("lists a closed doc's edit once, as used, never as waiting", async () => {
      const { folder, support, threads: t, reply } = await landing(false);
      await writeFile(path.join(folder, "pricing.md"), other);
      const r = await t.start("plan.md", DOC, risks, "Fix the price in pricing.md.");
      if (r.kind !== "started") throw new Error(r.reason);
      await writeFile(
        path.join(support, "agent", "copies", r.thread.id, "pricing.md"),
        other.replace("£4", "£3"),
      );
      await reply(r.thread.id, "Done.");
      await eventually(async () => {
        if (!(await changes(t, r.thread.id)).some(([kind]) => kind === "auto-used"))
          throw new Error("not landed yet");
      });
      expect(await readFile(path.join(folder, "pricing.md"), "utf8")).toContain("£3");
      expect(await changes(t, r.thread.id)).toEqual([
        ["auto-used", "pricing.md", [["Pricing", "Plans"]]],
      ]);
    });

    it("lists an open doc's edit once its page lands it, in the thread's own chat", async () => {
      const { folder, support, threads: t, reply } = await landing(true);
      await writeFile(path.join(folder, "pricing.md"), other);
      const r = await t.start("plan.md", DOC, risks, "Fix the price in pricing.md.");
      if (r.kind !== "started") throw new Error(r.reason);
      await writeFile(
        path.join(support, "agent", "copies", r.thread.id, "pricing.md"),
        other.replace("£4", "£3"),
      );
      await reply(r.thread.id, "Done.");
      await eventually(async () => {
        if ((await changes(t, r.thread.id)).length === 0) throw new Error("not merged yet");
      });
      // Until the page uses it, it waits; the page then lands it and says so.
      expect(await changes(t, r.thread.id)).toEqual([
        ["proposed", "pricing.md", [["Pricing", "Plans"]]],
      ]);
      const landed = other.replace("£4", "£3");
      await t.noteAutoUsed("pricing.md", landed, r.thread.id, ["Pricing", "Plans"]);
      expect(await changes(t, r.thread.id)).toEqual([
        ["auto-used", "pricing.md", [["Pricing", "Plans"]]],
      ]);
      // Nothing of the thread's is written under the other doc.
      const at = await new SectionVersions(folder, "dev1").locate("pricing.md", landed);
      const pricingThreads = path.join(folder, ".anur", "docs", at?.doc ?? "", "threads");
      expect(existsSync(pricingThreads)).toBe(false);
    });

    /** As the hook does on the agent's first read of a doc: its copy, and the text it was made from. */
    const hookCopies = async (support: string, thread: string, rel: string, text: string) => {
      for (const kind of ["copies", "starts"]) {
        const file = path.join(support, "agent", kind, thread, rel);
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, text);
      }
    };

    it("keeps what its shell wrote to a doc it had read: the copy it left alone undoes nothing", async () => {
      const { folder, support, threads: t, sent, tell, reply } = await landing(false);
      await writeFile(path.join(folder, "pricing.md"), other);
      const r = await t.start("plan.md", DOC, risks, "Fix the price in pricing.md.");
      if (r.kind !== "started") throw new Error(r.reason);
      await hookCopies(support, r.thread.id, "pricing.md", other);
      const prompt = sent.filter((m) => m.type === "prompt").at(-1);
      if (prompt?.type !== "prompt") throw new Error("nothing was asked");
      const command = "sed -i '' 's/£4/£3/' pricing.md";
      await tell(r.thread.id, {
        type: "tool",
        thread: r.thread.id,
        turn: prompt.turn,
        toolUse: "u1",
        title: command,
        kind: "execute",
        status: "completed",
        input: { command },
        name: "Bash",
      });
      await writeFile(path.join(folder, "pricing.md"), other.replace("£4", "£3"));
      const once = [["auto-used", "pricing.md", [["Pricing", "Plans"]]]];
      await eventually(async () => {
        expect(await changes(t, r.thread.id)).toEqual(once);
      });
      await reply(r.thread.id, "Done.");
      // The turn's merge runs as it ends: the copy, still the old text, proposes nothing.
      await new Promise((res) => setTimeout(res, 500));
      expect(await readFile(path.join(folder, "pricing.md"), "utf8")).toContain("£3");
      expect(await changes(t, r.thread.id)).toEqual(once);
      expect(await t.listPreviews("pricing.md", other.replace("£4", "£3"))).toEqual([]);
      // Its copy follows what it wrote, so its next read of the doc isn't the old text.
      expect(
        await readFile(path.join(support, "agent", "copies", r.thread.id, "pricing.md"), "utf8"),
      ).toContain("£3");
    }, 15_000);

    it("merges a copy onto a doc changed since it was made, keeping the change", async () => {
      const { folder, support, threads: t, reply } = await landing(false);
      const two = `${other}\n## Trial\n\nSeven days.\n`;
      await writeFile(path.join(folder, "pricing.md"), two);
      const r = await t.start("plan.md", DOC, risks, "Fix the price in pricing.md.");
      if (r.kind !== "started") throw new Error(r.reason);
      await hookCopies(support, r.thread.id, "pricing.md", two);
      // The person's typing since, saved; then the agent's edit, on its older copy.
      await writeFile(path.join(folder, "pricing.md"), two.replace("Seven", "Fourteen"));
      await writeFile(
        path.join(support, "agent", "copies", r.thread.id, "pricing.md"),
        two.replace("£4", "£3"),
      );
      await reply(r.thread.id, "Done.");
      await eventually(async () => {
        if (!(await changes(t, r.thread.id)).some(([kind]) => kind === "auto-used"))
          throw new Error("not landed yet");
      });
      expect(await readFile(path.join(folder, "pricing.md"), "utf8")).toBe(
        two.replace("£4", "£3").replace("Seven", "Fourteen"),
      );
      expect(await changes(t, r.thread.id)).toEqual([
        ["auto-used", "pricing.md", [["Pricing", "Plans"]]],
      ]);
    });
  });

  it("sets an Execute's box by how its agent reports the run: waiting on the person is ⛔ (31.6, 31.16)", async () => {
    const { folder, threads: t, reply } = await setup();
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "-", undefined, [], "build");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const said = (await tool(r.thread.id, "anur_report_run", {
      outcome: "needs_you",
      note: "The invite is drafted.",
      send: "the Gmail draft to Arjun",
    })) as { text?: string };
    expect(said.text).toContain("the Gmail draft to Arjun");
    await reply(r.thread.id, "Drafted it.");
    const heading = async () =>
      /## Risks.*$/m.exec(await readFile(path.join(folder, "plan.md"), "utf8"))?.[0];
    for (let n = 0; n < 50 && (await heading()) !== "## Risks ⛔"; n++)
      await new Promise((res) => setTimeout(res, 100));
    expect(await heading()).toBe("## Risks ⛔");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id);
    expect(view?.action).toMatchObject({
      state: "needs",
      outcome: { kind: "needs_you", send: "the Gmail draft to Arjun" },
    });
  });

  it("writes the box's result line from what its run made, in place of the last one (38.13)", async () => {
    const { folder, threads: t, reply } = await setup();
    await writeFile(path.join(folder, "plan.md"), DOC);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const file = () => readFile(path.join(folder, "plan.md"), "utf8");
    const day =
      /^Done (\d{1,2} [A-Z][a-z]{2}):/.exec(
        next.result({ kind: "done", note: "x", send: null }, new Date()) ?? "",
      )?.[1] ?? "";
    for (const made of [["Risks review.md"], ["https://linear.app/x/WEB-12"]]) {
      const text = await file();
      const r = await t.start("plan.md", text, risks, "-", undefined, [], "build");
      if (r.kind !== "started") throw new Error(r.reason);
      await tool(r.thread.id, "anur_report_run", { outcome: "done", note: "Done.", made });
      await reply(r.thread.id, "Done.");
      const want = made[0]?.endsWith(".md") ? "[[Risks review]]" : `<${made[0] ?? ""}>`;
      for (let n = 0; n < 50 && !(await file()).includes(want); n++)
        await new Promise((res) => setTimeout(res, 100));
      expect(await file()).toContain(`Done ${day}: ${want}`);
    }
    // One line, the second run's: the first was replaced, not added to.
    expect((await file()).match(/^Done \d/gm)).toHaveLength(1);
  });

  it("names a new chat from its first message beside the reply, with a bare ask", async () => {
    const { folder, threads: t, sent, tell } = await setup({ namesChats: true });
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "Is the host a real risk for launch?");
    if (r.kind !== "started") throw new Error(r.reason);
    const asked = async () => {
      for (let n = 0; n < 50; n++) {
        const m = sent.find((x) => x.type === "prompt" && x.spec.thread.startsWith("ask-"));
        if (m?.type === "prompt") return m;
        await new Promise((res) => setTimeout(res, 20));
      }
      throw new Error("no name was asked for");
    };
    const ask = await asked();
    expect(ask.text).toContain("Is the host a real risk for launch?");
    expect(ask.spec.tools).toEqual([]);
    expect(ask.spec.mcp).toBeNull();
    // Not awaited: tell waits for background work, the naming among it, until the turn ends.
    void tell(ask.spec.thread, {
      type: "text",
      thread: ask.spec.thread,
      turn: ask.turn,
      text: '"Host risk at launch."',
    });
    await tell(ask.spec.thread, {
      type: "turn-end",
      thread: ask.spec.thread,
      turn: ask.turn,
      stopReason: "end_turn",
      usage: null,
    });
    for (let n = 0; n < 50; n++) {
      const view = (await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id);
      if (view?.title === "Host risk at launch") return;
      await new Promise((res) => setTimeout(res, 20));
    }
    expect((await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id)?.title).toBe(
      "Host risk at launch",
    );
  });

  // "Don't rename this chat" moved from the prompts into code (33.3).
  it("keeps an Execute's and a /plan chat's names, as they read on the map", async () => {
    const { folder, threads: t } = await setup();
    await writeFile(path.join(folder, "plan.md"), DOC);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const run = await t.start("plan.md", DOC, risks, "-", undefined, [], "build");
    const plan = await t.start(
      "plan.md",
      DOC,
      risks,
      "/plan",
      undefined,
      [],
      undefined,
      undefined,
      [],
      undefined,
      false,
      true,
    );
    const chat = await t.start("plan.md", DOC, risks, "What could go wrong?");
    for (const r of [run, plan, chat]) if (r.kind !== "started") throw new Error(r.reason);
    const named = async (r: typeof run) =>
      r.kind === "started"
        ? ((await tool(r.thread.id, "anur_name_thread", { title: "Launch risks" })) as {
            text?: string;
          })
        : {};
    expect((await named(run)).text).toMatch(/keeps its name/);
    expect((await named(plan)).text).toMatch(/keeps its name/);
    expect((await named(chat)).text).toBe('Named "Launch risks".');
  });

  it("hands a run's status to the window that has the doc open, never writing the file under it (31.6)", async () => {
    const given: [string, string[], string | null][] = [];
    const {
      folder,
      threads: t,
      reply,
    } = await setup({
      statusToPage: (rel, section, status) => {
        given.push([rel, section, status]);
        return true;
      },
    });
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "-", undefined, [], "build");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(r.thread.id, "anur_report_run", { outcome: "done", note: "Done." });
    await reply(r.thread.id, "Done.");
    for (let n = 0; n < 50 && given.length < 2; n++)
      await new Promise((res) => setTimeout(res, 100));
    expect(given).toEqual([
      ["plan.md", ["Plan", "Risks"], "in_progress"],
      ["plan.md", ["Plan", "Risks"], "done"],
    ]);
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toBe(DOC);
  });

  it("reopens a closed task from My tasks: Pending, written to the file when no page has it", async () => {
    const { folder, threads: t } = await setup();
    const done = DOC.replace("## Risks", "## Risks ✅");
    await writeFile(path.join(folder, "plan.md"), done);
    expect(await t.reopen("plan.md", done, ["Plan", "Risks"])).toBe(true);
    const file = await readFile(path.join(folder, "plan.md"), "utf8");
    expect(file).toContain("## Risks ◌");
    expect(file).not.toContain("✅");
    expect(await t.reopen("plan.md", done, ["Plan", "Gone"])).toBe(false);
  });

  it("puts a box's status back when its Execute is stopped", async () => {
    const { folder, threads: t, sent, tell } = await setup();
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "-", undefined, [], "build");
    if (r.kind !== "started") throw new Error(r.reason);
    const file = () => readFile(path.join(folder, "plan.md"), "utf8");
    for (let n = 0; n < 50 && !(await file()).includes("## Risks ◐"); n++)
      await new Promise((res) => setTimeout(res, 100));
    expect(await file()).toContain("## Risks ◐");
    const prompt = sent.filter((m) => m.type === "prompt").at(-1);
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    await tell(r.thread.id, {
      type: "turn-end",
      thread: r.thread.id,
      turn: prompt.turn,
      stopReason: "cancelled",
      usage: null,
    });
    for (let n = 0; n < 50 && (await file()).includes("◐"); n++)
      await new Promise((res) => setTimeout(res, 100));
    expect(await file()).toBe(DOC);
  });

  it("marks a box ✅ when its Execute had nothing to do (31.16; one definition, 2026-12-19)", async () => {
    const { folder, threads: t, reply } = await setup();
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "-", undefined, [], "build");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(r.thread.id, "anur_report_run", { outcome: "nothing", note: "Nothing to build." });
    await reply(r.thread.id, "Nothing to do.");
    // It went ◐ as it started; nothing to do is through, so ✅.
    for (
      let n = 0;
      n < 50 && (await readFile(path.join(folder, "plan.md"), "utf8")).includes("◐");
      n++
    )
      await new Promise((res) => setTimeout(res, 100));
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toContain("## Risks ✅\n");
  });

  it("marks a check's spelling slips as wording, and anything unmarked as a fact (17.3)", async () => {
    const { threads: t, reply } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Check this section.");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(r.thread.id, "anur_report_check", {
      claims: [
        { claim: "The host costs £5.", verdict: "wrong", source: "invoice", note: "It's £40." },
        { claim: "teh host", verdict: "wrong", source: "-", note: "Spelling.", about: "wording" },
      ],
    });
    await reply(r.thread.id, "Checked.");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id);
    const check = view?.items.find((i) => i.kind === "check");
    if (check?.kind !== "check") throw new Error("no check");
    expect(check.claims.map((c) => c.about)).toEqual(["fact", "wording"]);
  });

  it("refuses a decision that's long or in someone's voice, and narrows a folder nobody named", async () => {
    const { threads: t, sent } = await setup();
    const a = await t.start(
      "plan.md",
      DOC,
      risks,
      "Don't deploy anything, for this launch or later.",
    );
    if (a.kind !== "started") throw new Error(a.reason);
    expect(sent.length).toBeGreaterThan(0);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const quote = "Don't deploy anything, for this launch or later.";
    const long = (await tool(a.thread.id, "anur_note_decision", {
      quote,
      decision: "We never deploy anything at all for this launch or any later one.",
      confidence: 0.9,
      concerns: "work",
    })) as { error?: string };
    expect(long.error).toMatch(/at most 7 words/);
    await tool(a.thread.id, "anur_note_decision", {
      quote,
      decision: "No deploys for this launch.",
      confidence: 0.9,
      concerns: "work",
      scope: "folder",
    });
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === a.thread.id);
    const d = (view?.items ?? []).find((i) => i.kind === "finding");
    expect(d).toMatchObject({ claim: "No deploys for this launch.", scope: "doc" });
  });

  it("adds a proposed task, an Execute's only under its own box, never one already on the map (30.39, 31.12, 38.20)", async () => {
    const { threads: t } = await setup();
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const plan = await t.start("plan.md", DOC, risks, "Plan the pages");
    if (plan.kind !== "started") throw new Error(plan.reason);
    await tool(plan.thread.id, "anur_propose_action", {
      title: "Draft the Roadmap page",
      what: "Write the roadmap.",
    });
    const twin = (await tool(plan.thread.id, "anur_propose_action", {
      title: "Draft the Roadmap and Milestones page",
      what: "Write it.",
    })) as { text?: string };
    expect(twin.text).toMatch(/already on the map/);
    const b = await t.start("plan.md", DOC, risks, "-", undefined, [], "build");
    if (b.kind !== "started") throw new Error(b.reason);
    // For each (38.20): an Execute adds a task per item under its own box, the plan runs them.
    const item = (await tool(b.thread.id, "anur_propose_action", {
      title: "Verify the price anchors",
      what: "Check the prices.",
    })) as { text?: string };
    expect(item.text).toMatch(/On the map as a task/);
    // Its own box named is its own box, not another.
    const own = (await tool(b.thread.id, "anur_propose_action", {
      title: "Verify the host",
      what: "Check the host.",
      section: "Risks",
    })) as { text?: string };
    expect(own.text).toMatch(/On the map as a task under this chat's box/);
    // Never under another box, nor from a Fact-check.
    const elsewhere = (await tool(b.thread.id, "anur_propose_action", {
      title: "Email the team",
      what: "Tell them.",
      section: "Budget",
    })) as { text?: string };
    expect(elsewhere.text).toMatch(/doesn't plan more work/);
    const c = await t.start("plan.md", DOC, risks, "-", undefined, [], "check");
    if (c.kind !== "started") throw new Error(c.reason);
    const checked = (await tool(c.thread.id, "anur_propose_action", {
      title: "Fix the prices",
      what: "Fix them.",
    })) as { text?: string };
    expect(checked.text).toMatch(/doesn't plan more work/);
    // A proposed piece of work is a faint task now, kept or dropped as /plan's are (31.12).
    const tasks = (await t.list("plan.md", DOC)).flatMap((v) =>
      v.items.flatMap((i) =>
        i.kind === "options" ? i.options.filter((o) => o.task).map((o) => o.title) : [],
      ),
    );
    expect(tasks.sort()).toEqual([
      "Draft the Roadmap page",
      "Verify the host",
      "Verify the price anchors",
    ]);
    expect(
      (await t.list("plan.md", DOC)).some((v) => v.items.some((i) => i.kind === "proposed-action")),
    ).toBe(false);
  });

  it("calls a build that ends on a choice done, not waiting on the person (30.33)", async () => {
    const { threads: t, reply } = await setup();
    const b = await t.start("plan.md", DOC, risks, "-", undefined, [], "build");
    if (b.kind !== "started") throw new Error(b.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(b.thread.id, "anur_offer_options", {
      heading: "Host",
      options: [
        { title: "Fly", text: "Run it on Fly." },
        { title: "Render", text: "Run it on Render." },
      ],
    });
    await reply(b.thread.id, "Built it; two hosts to pick from.");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === b.thread.id);
    expect(view?.action?.state).toBe("done");
  });

  it("explores a part as a part: narrower ways come back as parts", async () => {
    const { threads: t, reply, sent } = await setup();
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const a = await t.start("plan.md", DOC, risks, "What could we do about risks?");
    if (a.kind !== "started") throw new Error(a.reason);
    await tool(a.thread.id, "anur_offer_options", {
      several: true,
      options: [
        { title: "Load test", text: "Load test the host.", why: "Finds limits early" },
        { title: "Backups", text: "Nightly backups.", why: "Cheap safety net" },
      ],
    });
    await reply(a.thread.id, "Two parts.");
    const part = (await t.list("plan.md", DOC))
      .find((x) => x.id === a.thread.id)
      ?.items.flatMap((i) => (i.kind === "options" ? i.options : []))[0];
    if (!part) throw new Error("no parts");
    const e = await t.exploreOption("plan.md", DOC, a.thread.id, part.id);
    if (e.kind !== "started") throw new Error(e.reason);
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    const text = asked?.type === "prompt" ? asked.text : "";
    expect(text).toContain("may keep this one beside others");
    await tool(e.thread.id, "anur_offer_options", {
      several: true,
      options: [
        { title: "k6 script", text: "A k6 script.", why: "Repeatable" },
        { title: "Staging soak", text: "A day on staging.", why: "Real traffic shape" },
      ],
    });
    const narrower = (await t.list("plan.md", DOC))
      .find((x) => x.id === e.thread.id)
      ?.items.find((i) => i.kind === "options");
    expect(narrower?.kind === "options" && narrower.within).toBe(part.id);
  });

  describe("a new map shown as its chat writes it", () => {
    const NEW = "---\nowner: [a]\n---\n\n# New map\n";
    const modeIs = (current: string) => () =>
      [
        {
          id: "mode",
          name: "Mode",
          current,
          choices: [{ value: "default" }, { value: "auto" }, { value: "plan" }],
        },
      ] as never;
    const run = async (mode: string, doc: string) => {
      const drafts: (string | null)[] = [];
      const {
        support,
        threads: t,
        sent,
        tell,
      } = await setup({
        knownOptions: modeIs(mode),
        draftChanged: (_rel, _thread, text) => drafts.push(text),
      });
      const r = await t.start(
        "map.md",
        doc,
        { index: 0, path: [doc.includes("# Plan") ? "Plan" : "New map"] },
        "Map it.",
      );
      if (r.kind !== "started") throw new Error(r.reason);
      const copy = path.join(support, "agent", "copies", r.thread.id, "map.md");
      const prompt = sent.filter((m) => m.type === "prompt").at(-1);
      if (prompt?.type !== "prompt") throw new Error("nothing was asked");
      const draft = (text: string) =>
        tell(r.thread.id, {
          type: "draft",
          thread: r.thread.id,
          turn: prompt.turn,
          toolUse: "w1",
          path: copy,
          text,
          adds: false,
        });
      await draft(`${NEW}\n## Goal\n`);
      // Sent a few times a second at most: this one waits for the next.
      await draft(`${NEW}\n## Goal\n\nTwo hundred users.\n`);
      await new Promise((ok) => setTimeout(ok, 550));
      await draft(`${NEW}\n## Goal\n\nTwo hundred users.\n\n## Risks\n`);
      await tell(r.thread.id, {
        type: "tool",
        thread: r.thread.id,
        turn: prompt.turn,
        toolUse: "w1",
        title: "Write",
        kind: "edit",
        status: "failed",
        input: { file_path: copy },
        name: "Write",
      });
      return drafts;
    };

    it("sends the text so far in Auto, and ends it when the Write does, even a failed one", async () => {
      expect(await run("auto", NEW)).toEqual([
        `${NEW}\n## Goal\n`,
        `${NEW}\n## Goal\n\nTwo hundred users.\n\n## Risks\n`,
        null,
      ]);
    });

    it("lands the finished map, though the page said the draft's text while it showed", async () => {
      const {
        support,
        threads: t,
        sent,
        tell,
      } = await setup({
        knownOptions: modeIs("auto"),
        draftChanged: () => undefined,
      });
      const r = await t.start("map.md", NEW, { index: 0, path: ["New map"] }, "Map it.");
      if (r.kind !== "started") throw new Error(r.reason);
      const copy = path.join(support, "agent", "copies", r.thread.id, "map.md");
      const prompt = sent.filter((m) => m.type === "prompt").at(-1);
      if (prompt?.type !== "prompt") throw new Error("nothing was asked");
      const full = `${NEW}\n## Goal\n\nTwo hundred users.\n\n## Risks\n\nToo few.\n`;
      const shown = `${NEW}\n## Goal\n\nTwo hundred users.\n`;
      await tell(r.thread.id, {
        type: "draft",
        thread: r.thread.id,
        turn: prompt.turn,
        toolUse: "w1",
        path: copy,
        text: shown,
        adds: false,
      });
      // The page, showing the draft, lists the chats with that text.
      await t.list("map.md", shown);
      await writeFile(copy, full);
      await tell(r.thread.id, {
        type: "tool",
        thread: r.thread.id,
        turn: prompt.turn,
        toolUse: "w1",
        title: "Write",
        kind: "edit",
        status: "completed",
        input: { file_path: copy },
        name: "Write",
      });
      const [preview] = await t.listPreviews("map.md", NEW);
      expect(preview?.parts.map((p) => p.proposed).join("")).toContain("## Risks\n\nToo few.");
      expect(preview?.parts.map((p) => p.proposed).join("")).toContain("Two hundred users.");
    });

    it("sends nothing where edits wait to be used, or for a doc with text of its own", async () => {
      expect(await run("default", NEW)).toEqual([]);
      expect(await run("auto", DOC)).toEqual([]);
    });
  });

  it("knows a new map: properties and headings only", () => {
    expect(isNewMap("---\nowner: [a]\n---\n\n# New map\n")).toBe(true);
    expect(isNewMap("# Launch\n\n## Goal\n\n## Risks\n")).toBe(true);
    expect(isNewMap(DOC)).toBe(false);
  });

  it("lands an explored option's edits in Auto, as a plain thread's, as Claude Code would", async () => {
    const auto = [
      {
        id: "mode",
        name: "Mode",
        current: "auto",
        choices: [{ value: "default" }, { value: "auto" }, { value: "plan" }],
      },
    ];
    const {
      folder,
      support,
      threads: t,
      reply,
      sent,
    } = await setup({
      knownOptions: () => auto as never,
    });
    await writeFile(path.join(folder, "plan.md"), DOC);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const a = await t.start("plan.md", DOC, risks, "How do we host it?");
    if (a.kind !== "started") throw new Error(a.reason);
    await tool(a.thread.id, "anur_offer_options", {
      heading: "Host",
      options: [
        { title: "Fly", text: "Run it on Fly." },
        { title: "Render", text: "Run it on Render." },
      ],
    });
    await reply(a.thread.id, "Two hosts.");
    const fly = (await t.list("plan.md", DOC))
      .find((x) => x.id === a.thread.id)
      ?.items.flatMap((i) => (i.kind === "options" ? i.options : []))[0];
    if (!fly) throw new Error("no options");
    const e = await t.exploreOption("plan.md", DOC, a.thread.id, fly.id);
    if (e.kind !== "started") throw new Error(e.reason);
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    expect(asked?.type === "prompt" && asked.text).not.toContain(
      "Nothing you write reaches the doc",
    );
    // The explore thread writes its deep-dive into the section, as an agent may.
    const copy = path.join(support, "agent", "copies", e.thread.id, "plan.md");
    await writeFile(copy, DOC.replace("The host is untested.", "Working option: Fly."));
    await reply(e.thread.id, "Worked through.");
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toContain("Working option: Fly.");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === e.thread.id);
    expect(view?.explores).toEqual({ thread: a.thread.id, option: fly.id });
    expect(view?.items.some((i) => i.kind === "auto-used")).toBe(true);
    // A plain thread in the same mode still lands its edit.
    const b = await t.start("plan.md", DOC, risks, "Tighten the risk.");
    if (b.kind !== "started") throw new Error(b.reason);
    const copyB = path.join(support, "agent", "copies", b.thread.id, "plan.md");
    const now = await readFile(path.join(folder, "plan.md"), "utf8");
    await writeFile(copyB, now.replace("Ship in March.", "Ship in April."));
    await reply(b.thread.id, "Done.");
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toContain("Ship in April.");
  });

  it("shows options as they're written, and the landed call keeps a pick made early", async () => {
    const { threads: t, sent, tell } = await setup();
    const a = await t.start("plan.md", DOC, risks, "How do we host it?");
    if (a.kind !== "started") throw new Error(a.reason);
    const prompt = sent.filter((m) => m.type === "prompt").at(-1);
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    const fly = { title: "Fly", text: "Run it on Fly." };
    const render = { title: "Render", text: "Run it on Render." };
    const draft = (toolUse: string, options: unknown[]) =>
      tell(a.thread.id, {
        type: "draft-call",
        thread: a.thread.id,
        turn: prompt.turn,
        toolUse,
        tool: "anur_offer_options",
        args: { heading: "Host", options },
      });
    const sets = async () =>
      (await t.list("plan.md", DOC))
        .find((x) => x.id === a.thread.id)
        ?.items.flatMap((i) => (i.kind === "options" ? [i] : [])) ?? [];
    await draft("o1", [fly]);
    const [early] = await sets();
    expect(early?.options.map((o) => o.title)).toEqual(["Fly"]);
    expect(early?.heading).toBe("Host");
    expect(early?.drafting).toBe(true);
    const flyId = early?.options[0]?.id ?? "";
    await t.useOption("plan.md", DOC, a.thread.id, flyId, "subsection");
    await draft("o1", [fly, render]);
    expect((await sets())[0]?.options.map((o) => o.id)[0]).toBe(flyId);
    await tool(a.thread.id, "anur_offer_options", { heading: "Host", options: [fly, render] });
    const landed = await sets();
    expect(landed).toHaveLength(1);
    expect(landed[0]?.options.map((o) => o.title)).toEqual(["Fly", "Render"]);
    expect(landed[0]?.added).toEqual([flyId]);
    expect(landed[0]?.drafting).toBeUndefined();
    // A call that fails after it was shown: its cards go.
    await draft("o2", [{ title: "Own box", text: "Run it ourselves." }]);
    expect(await sets()).toHaveLength(2);
    await tell(a.thread.id, {
      type: "tool",
      thread: a.thread.id,
      turn: prompt.turn,
      toolUse: "o2",
      title: "Offer options",
      kind: "other",
      status: "failed",
      input: {},
      name: "mcp__anur__anur_offer_options",
    });
    expect(await sets()).toHaveLength(1);
  });

  it("offers options so the person keeps any number of them, the agent never choosing one", async () => {
    const { threads: t, reply } = await setup();
    const a = await t.start("plan.md", DOC, risks, "How do we host it?");
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    // Offered as a pick-one, as an agent might: it still comes as keep-any.
    const said = (await tool(a.thread.id, "anur_offer_options", {
      heading: "Host",
      options: [
        { title: "Fly", text: "Run it on Fly." },
        { title: "Render", text: "Run it on Render." },
        { title: "Own box", text: "Run it ourselves." },
      ],
    })) as { text?: string };
    expect(said.text).toContain("keep any of them");
    await reply(a.thread.id, "Three hosts.");
    const offer = async () =>
      (await t.list("plan.md", DOC))
        .find((x) => x.id === a.thread.id)
        ?.items.flatMap((i) => (i.kind === "options" ? [i] : []))[0];
    const [fly, render, own] = (await offer())?.options ?? [];
    if (!fly || !render || !own) throw new Error("no options");
    expect((await offer())?.several).toBe(true);
    expect((await offer())?.heading).toBe("Host");
    // Two kept, one skipped.
    await t.useOption("plan.md", DOC, a.thread.id, fly.id, "subsection");
    await t.useOption("plan.md", DOC, a.thread.id, render.id, "subsection");
    await t.skipOption("plan.md", DOC, a.thread.id, own.id, true);
    expect(await offer()).toMatchObject({ added: [fly.id, render.id], skipped: [own.id] });
    // ⌘Z took one back on the page: the thread shows it not kept, until it's used again.
    await t.unuseOption("plan.md", DOC, a.thread.id, render.id);
    expect((await offer())?.added).toEqual([fly.id]);
    await t.useOption("plan.md", DOC, a.thread.id, render.id, "subsection");
    expect((await offer())?.added).toEqual([fly.id, render.id]);
  });

  it("remembers a skipped part, and an Undo, without touching the doc", async () => {
    const { threads: t, reply } = await setup();
    const a = await t.start("plan.md", DOC, risks, "What else belongs here?");
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(a.thread.id, "anur_offer_options", {
      several: true,
      options: [
        { title: "Failure", text: "What counts as failure." },
        { title: "Exhausted", text: "After retries are exhausted." },
      ],
    });
    await reply(a.thread.id, "Two parts.");
    const offer = async () =>
      (await t.list("plan.md", DOC))
        .find((x) => x.id === a.thread.id)
        ?.items.flatMap((i) => (i.kind === "options" ? [i] : []))[0];
    const [failure] = (await offer())?.options ?? [];
    if (!failure) throw new Error("no options");
    expect(await t.skipOption("plan.md", DOC, a.thread.id, failure.id, true)).toBe(true);
    expect((await offer())?.skipped).toEqual([failure.id]);
    // Who dropped it and when, this person shown as null (31.2).
    expect((await offer())?.decided?.[failure.id]).toMatchObject({ by: null });
    await t.skipOption("plan.md", DOC, a.thread.id, failure.id, false);
    expect((await offer())?.skipped).toEqual([]);
    expect((await offer())?.decided?.[failure.id]).toBeUndefined();
  });

  // A finding cost the agent a turn of its own before it answered (found 2026-12-05).
  it("keeps the findings a reply ends with as findings, out of the reply's text", async () => {
    const { threads: t, reply } = await setup();
    const a = await t.start("plan.md", DOC, risks, "What does the host cost?");
    if (a.kind !== "started") throw new Error(a.reason);
    await reply(
      a.thread.id,
      "It costs £40 a month, in Frankfurt.\n\nFinding: The host costs £40 a month. (source: invoice.pdf)\nFinding: The host is in Frankfurt.",
    );
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === a.thread.id);
    const items = view?.items ?? [];
    expect(
      items.flatMap((i) => (i.kind === "finding" ? [[i.claim, i.source, i.status]] : [])),
    ).toEqual([
      ["The host costs £40 a month.", "invoice.pdf", "proposed"],
      ["The host is in Frankfurt.", null, "proposed"],
    ]);
    expect(items.findLast((i) => i.kind === "message")).toMatchObject({
      text: "It costs £40 a month, in Frankfurt.",
    });
  });

  it("tells no other chat a chat's options, and never writes them to the doc: they are for the person's eye", async () => {
    const { folder, threads: t, sent, reply } = await setup();
    await writeFile(path.join(folder, "plan.md"), DOC);
    const a = await t.start("plan.md", DOC, risks, "How could we cut the risk?");
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(a.thread.id, "anur_offer_options", {
      options: [
        { title: "Zebra crossing pilot", text: "Run a quokka-sized pilot first." },
        { title: "Heron fallback", text: "Keep the old flow as a fallback." },
      ],
    });
    await reply(a.thread.id, "Two ways.");
    const offered = (await t.list("plan.md", DOC))
      .find((x) => x.id === a.thread.id)
      ?.items.find((i) => i.kind === "options");
    expect(offered?.kind === "options" && offered.options.map((o) => o.title)).toEqual([
      "Zebra crossing pilot",
      "Heron fallback",
    ]);
    // Waiting on the map and the page, the doc on disk is as it was.
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toBe(DOC);
    // A new chat on the same section, and one on the whole doc: neither is told of them.
    const before = sent.length;
    const b = await t.start("plan.md", DOC, risks, "What else is risky?");
    const c = await t.start("plan.md", DOC, { index: 0, path: ["Plan"] }, "Sum this up.");
    if (b.kind !== "started" || c.kind !== "started") throw new Error("not started");
    const told = sent
      .slice(before)
      .flatMap((m) => (m.type === "prompt" ? [m.text] : []))
      .join("\n");
    expect(told).toContain("What else is risky?");
    for (const word of ["Zebra", "quokka", "Heron", "fallback"]) expect(told).not.toContain(word);
  });

  it("carries a kept finding to new threads on the section, and never an unkept one", async () => {
    const { threads: t, sent, reply } = await setup();
    const a = await t.start("plan.md", DOC, risks, "What does the host cost?");
    if (a.kind !== "started") throw new Error(a.reason);
    // The agent proposes two findings during its turn.
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(a.thread.id, "anur_propose_finding", {
      claim: "The host costs £40 a month.",
      source: "invoice.pdf",
    });
    await tool(a.thread.id, "anur_propose_finding", {
      claim: "The host is in Frankfurt.",
      source: "status page",
    });
    await reply(a.thread.id, "Two findings proposed.");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === a.thread.id);
    const proposed = (view?.items ?? []).flatMap((i) => (i.kind === "finding" ? [i] : []));
    expect(proposed.map((f) => f.status)).toEqual(["proposed", "proposed"]);
    const first = proposed[0];
    if (!first) throw new Error("no finding");
    await t.decideFinding(a.thread.id, { id: first.id, status: "kept", claim: null });
    const b = await t.start("plan.md", DOC, risks, "Plan the hosting budget.");
    if (b.kind !== "started") throw new Error(b.reason);
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    const text = asked?.type === "prompt" ? asked.text : "";
    expect(text).toContain("- The host costs £40 a month. (source: invoice.pdf)");
    expect(text).not.toContain("Frankfurt");
    // Dropped, it stops carrying.
    await t.decideFinding(a.thread.id, { id: first.id, status: "dropped", claim: null });
    expect(await t.listFindings("plan.md", DOC, risks.index, risks.path)).toEqual([]);
  });

  it("turns back a finding that says again what the chat already decided or found", async () => {
    const { threads: t, reply } = await setup();
    const said = "I could get this on Slack preferably, in a private channel just for me.";
    const a = await t.start("plan.md", DOC, risks, said);
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(a.thread.id, "anur_note_decision", {
      quote: said,
      decision: "X drafts arrive in private Slack channel.",
      confidence: 0.9,
    });
    // The decision said again, with a channel ID: turned back, naming what it repeats.
    const again = (await tool(a.thread.id, "anur_propose_finding", {
      claim:
        "X drafts go to #self-distribution, a private channel in the Anur Slack, ID C0CRPC769PD.",
      source: "Slack channel search",
    })) as { error?: string };
    expect(again.error).toContain('"X drafts arrive in private Slack channel."');
    // Something new is shown; then saying that again is turned back too.
    const fresh = (await tool(a.thread.id, "anur_propose_finding", {
      claim: "Slack file uploads from cloud tasks need files.slack.com allowed.",
      source: "the cloud task's run",
    })) as { error?: string; text?: string };
    expect(fresh.error).toBeUndefined();
    const twice = (await tool(a.thread.id, "anur_propose_finding", {
      claim: "Cloud tasks need files.slack.com allowed for Slack file uploads.",
      source: "the cloud task's run",
    })) as { error?: string };
    expect(twice.error).toContain("already holds");
    await reply(a.thread.id, "Done.");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === a.thread.id);
    expect(
      (view?.items ?? []).flatMap((i) => (i.kind === "finding" && !i.by ? [i.claim] : [])),
    ).toEqual(["Slack file uploads from cloud tasks need files.slack.com allowed."]);
  });

  it("lets a finding through again once the one it repeated was dropped", async () => {
    const { threads: t, reply } = await setup();
    const a = await t.start("plan.md", DOC, risks, "What does the host cost?");
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(a.thread.id, "anur_propose_finding", {
      claim: "The host costs £40 a month in Frankfurt.",
      source: "invoice.pdf",
    });
    await reply(a.thread.id, "Proposed.");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === a.thread.id);
    const f = (view?.items ?? []).find((i) => i.kind === "finding");
    if (f?.kind !== "finding") throw new Error("no finding");
    await t.decideFinding(a.thread.id, { id: f.id, status: "dropped", claim: null });
    await t.send(a.thread.id, "plan.md", DOC, "Check the invoice again.");
    const back = (await tool(a.thread.id, "anur_propose_finding", {
      claim: "The Frankfurt host costs £40 a month.",
      source: "invoice.pdf, page 2",
    })) as { error?: string };
    expect(back.error).toBeUndefined();
  });

  it("tells the window a finding was kept though the thread isn't running, so it isn't asked again", async () => {
    const {
      folder,
      threads: t,
      reply,
      events,
    } = await setup({ relOf: () => Promise.resolve("plan.md") });
    await writeFile(path.join(folder, "plan.md"), DOC);
    const a = await t.start("plan.md", DOC, risks, "What does the host cost?");
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(a.thread.id, "anur_propose_finding", { claim: "It costs £40.", source: "bill.pdf" });
    await reply(a.thread.id, "Proposed.");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === a.thread.id);
    const f = (view?.items ?? []).find((i) => i.kind === "finding");
    if (f?.kind !== "finding") throw new Error("no finding");
    // As after a restart: the thread is on disk, not running.
    (t as unknown as { live: Map<string, unknown> }).live.delete(a.thread.id);
    events.length = 0;
    await t.decideFinding(a.thread.id, { id: f.id, status: "kept", claim: null });
    const shown = events.findLast((e) => e.kind === "thread");
    const item =
      shown?.kind === "thread" ? shown.thread.items.find((i) => i.kind === "finding") : null;
    expect(item?.kind === "finding" ? item.status : null).toBe("kept");
  });

  it("tidies headings gone outside Anur: threads move to the doc, history alone goes", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "anur-threads-gone-"));
    await writeFile(path.join(folder, "plan.md"), DOC);
    const versions = new SectionVersions(folder, "dev1");
    await versions.opened("plan.md", DOC);
    const { hub, reply } = fakeHub();
    threads = new Threads({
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
    });
    const r = await threads.start("plan.md", DOC, risks, "Is the host tested?");
    if (r.kind !== "started") throw new Error(r.reason);
    await reply(r.thread.id, "No.");
    // A pull drops Risks (with its thread) and Budget (its history only).
    const after = "# Plan\n\nShip in March.\n\n## Launch\n\nLaunch in spring.\n";
    await writeFile(path.join(folder, "plan.md"), after);
    await versions.outside("plan.md", after);
    const before = await versions.orphansOf("plan.md");
    expect(before.map((o) => o.path.at(-1)).sort()).toEqual(["Budget", "Risks"]);
    expect(await tidyGone(versions, threads, "plan.md", after)).toBe(true);
    const [moved] = await threads.list("plan.md", after);
    expect(moved?.path).toEqual(["Plan"]);
    // Nothing is left to show: Budget's history is gone, Risks is part of the doc now.
    const left = await versions.orphansOf("plan.md");
    expect(left.filter((o) => o.history)).toEqual([]);
    expect(left.map((o) => o.path.at(-1))).not.toContain("Risks");
    // Tidied again, nothing more to do.
    expect(await tidyGone(versions, threads, "plan.md", after)).toBe(false);
  });

  it("brings a doc's threads along when it's copied into another Anur folder", async () => {
    const { folder: a, threads: t, reply } = await setup();
    await writeFile(path.join(a, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "Remember HERON.");
    if (r.kind !== "started") throw new Error(r.reason);
    await reply(r.thread.id, "OK.");
    await t.close();
    threads = null;
    // Folder B, with the doc copied in twice: the second copy needs an ID of its own.
    const b = await mkdtemp(path.join(tmpdir(), "anur-threads-b-"));
    await mkdir(path.join(b, ".anur", "docs"), { recursive: true });
    // The same Mac, as when someone copies between their own windows.
    const versions = new SectionVersions(b, "dev1");
    const from = await anurHomeOf(path.join(a, "plan.md"));
    if (!from) throw new Error("no home");
    await writeFile(path.join(b, "plan.md"), DOC);
    await writeFile(path.join(b, "plan copy.md"), DOC);
    expect(await versions.adopt("plan.md", from)).toBe(1);
    expect(await versions.adopt("plan copy.md", from)).toBe(1);
    // Copied again on top of a doc it already has: nothing doubles.
    expect(await versions.adopt("plan.md", from)).toBe(0);
    const { hub, sent } = fakeHub();
    threads = new Threads({
      folder: b,
      device: "dev1",
      appSupport: path.join(b, "..", `${path.basename(b)}-support`),
      hub,
      hookScript: "/x/hook.js",
      node: "/x/node",
      locate: (rel, text) => versions.locate(rel, text),
      emit: () => undefined,
      previewsChanged: () => undefined,
      defaultAgent: () => "claude-code",
    });
    for (const rel of ["plan.md", "plan copy.md"]) {
      const [listed] = await threads.list(rel, DOC);
      const said = (listed?.items ?? []).flatMap((i) => (i.kind === "message" ? [i.text] : []));
      expect(said).toEqual(["Remember HERON.", "OK."]);
      // On the same section, as it was there.
      expect(listed?.path).toEqual(risks.path);
      // A thread of its own, not the original's ID.
      expect(listed?.id).not.toBe(r.thread.id);
    }
    // Its own agent session too: rebuilt from its chat, never resuming the original's.
    const [copied] = await threads.list("plan.md", DOC);
    if (!copied) throw new Error("no copy");
    await threads.send(copied.id, "plan.md", DOC, "Which word?");
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    if (asked?.type !== "prompt") throw new Error("not asked");
    expect(asked.spec.resume).toBeNull();
    expect(asked.text).toContain("The person: Remember HERON.");
  });

  it("carries a teammate's committed decision from above the section, as the folder collects it (18.14)", async () => {
    const teammate = {
      id: "d0000000-0000-4000-8000-000000000001",
      at: "2026-11-18T10:00:00.000Z",
      dev: "mac-b",
      seq: 0,
      kind: "decision" as const,
      scope: "section:plan.md#Plan",
      ref: null,
      decision: "Three retries, not infinite",
      quote: "three retries, not infinite",
      instead: "infinite",
      until: null,
      who: "Priya",
      person: "priya",
      home: "",
    };
    const elsewhere = {
      ...teammate,
      id: "d0000000-0000-4000-8000-000000000002",
      scope: "section:other.md#Plan",
      decision: "Use Stripe",
    };
    const { threads: t, sent } = await setup({
      committed: {
        keep: () => Promise.resolve(null),
        drop: () => Promise.resolve(true),
        collected: () => Promise.resolve([teammate, elsewhere]),
      },
    });
    const r = await t.start("plan.md", DOC, risks, "Plan the retries.");
    if (r.kind !== "started") throw new Error(r.reason);
    const asked = sent.find((m) => m.type === "prompt");
    const text = asked?.type === "prompt" ? asked.text : "";
    expect(text).toMatch(
      /- Decided by Priya \(\d+ \w+\): Three retries, not infinite Instead of: infinite\. \[on Plan\]/,
    );
    expect(text).not.toContain("Use Stripe");
    const listed = await t.listFindings("plan.md", DOC, risks.index, risks.path);
    expect(listed.map((f) => [f.claim, f.who])).toEqual([["Three retries, not infinite", "Priya"]]);
  });

  it("stops carrying one whose until passed or whose section is gone, shows why, and keeps it again on a click (18.2)", async () => {
    const base = {
      at: "2025-12-01T10:00:00.000Z",
      dev: "mac-b",
      seq: 0,
      kind: "decision" as const,
      ref: null,
      quote: "x",
      instead: null,
      who: "Priya",
      person: "priya",
      home: "",
    };
    const holds = {
      ...base,
      id: "d-holds-01",
      scope: "section:plan.md#Plan",
      decision: "Holds",
      until: "for now",
    };
    const passed = {
      ...base,
      id: "d-passed-01",
      scope: "section:plan.md#Plan",
      decision: "Passed",
      until: "2026-01-01",
    };
    const gone = {
      ...base,
      id: "d-gone-001",
      scope: "section:plan.md#Nowhere",
      decision: "Gone",
      until: null,
    };
    const revised: unknown[] = [];
    const { threads: t, sent } = await setup({
      committed: {
        keep: () => Promise.resolve(null),
        drop: () => Promise.resolve(true),
        collected: () => Promise.resolve([holds, passed, gone]),
        revise: (home: string, id: string, change: unknown) => {
          revised.push([home, id, change]);
          return Promise.resolve();
        },
      },
    });
    // Listed before any thread on the doc, too.
    expect((await t.listFindings("plan.md", DOC, risks.index, risks.path)).length).toBe(3);
    const r = await t.start("plan.md", DOC, risks, "Plan the retries.");
    if (r.kind !== "started") throw new Error(r.reason);
    const asked = sent.find((m) => m.type === "prompt");
    const text = asked?.type === "prompt" ? asked.text : "";
    expect(text).toContain("Holds");
    expect(text).not.toContain("Passed");
    expect(text).not.toContain("Gone");
    const listed = await t.listFindings("plan.md", DOC, risks.index, risks.path);
    expect(listed.map((f) => [f.claim, f.lapsed])).toEqual(
      expect.arrayContaining([
        ["Holds", null],
        ["Passed", "until"],
        ["Gone", "gone"],
      ]),
    );
    expect(listed.find((f) => f.claim === "Gone")?.section).toBe("Nowhere, which is gone");
    await t.reviseFinding({ home: "" }, "d-passed-01", "keep");
    await t.reviseFinding({ home: "" }, "d-gone-001", "doc");
    await t.reviseFinding({ home: "" }, "d-holds-01", "drop");
    expect(revised).toEqual([
      ["", "d-passed-01", { until: null }],
      ["", "d-gone-001", { scope: "section:plan.md#" }],
      ["", "d-holds-01", "drop"],
    ]);
  });

  it("never lets a later decision win: both show, flagged, until someone picks (18.4)", async () => {
    const teammate = {
      id: "d0000000-0000-4000-8000-0000000000aa",
      at: "2026-11-18T10:00:00.000Z",
      dev: "mac-b",
      seq: 0,
      kind: "decision" as const,
      scope: "section:plan.md#Plan",
      ref: null,
      decision: "Three retries, not infinite.",
      quote: "three retries",
      instead: null,
      until: null,
      who: "Priya",
      person: "priya",
      home: "",
    };
    const {
      threads: t,
      sent,
      reply,
    } = await setup({
      committed: {
        keep: () => Promise.resolve(null),
        drop: () => Promise.resolve(true),
        collected: () => Promise.resolve([teammate]),
      },
    });
    const a = await t.start("plan.md", DOC, risks, "No, five retries. Stripe allows it now.");
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as {
        tool: (th: string, n: string, args: unknown) => Promise<{ error?: string; text?: string }>;
      }
    ).tool.bind(t);
    const wrong = await tool(a.thread.id, "anur_note_decision", {
      quote: "No, five retries.",
      decision: "Five retries.",
      against: "Two retries",
      confidence: 0.9,
    });
    expect(wrong.error).toContain("No decision listed");
    const noted = await tool(a.thread.id, "anur_note_decision", {
      quote: "No, five retries.",
      decision: "Five retries.",
      against: "Three retries, not infinite",
      confidence: 0.9,
    });
    expect(noted.text).toContain("neither holds");
    await reply(a.thread.id, "Both stand until you pick.");
    const listed = await t.listFindings("plan.md", DOC, risks.index, risks.path);
    expect(listed.map((f) => [f.claim, f.disputed?.claim])).toEqual(
      expect.arrayContaining([
        ["Five retries.", "Three retries, not infinite."],
        ["Three retries, not infinite.", "Five retries."],
      ]),
    );
    const b = await t.start("plan.md", DOC, risks, "Plan the retries.");
    if (b.kind !== "started") throw new Error(b.reason);
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    const text = asked?.type === "prompt" ? asked.text : "";
    expect(text).toContain(
      `[Disagrees with Priya's "Three retries, not infinite.": neither holds yet.`,
    );
  });

  it("replaces the person's own decision when they change it, rather than disputing it", async () => {
    const { threads: t, sent, reply } = await setup();
    const tool = (
      t as unknown as {
        tool: (th: string, n: string, args: unknown) => Promise<{ error?: string; text?: string }>;
      }
    ).tool.bind(t);
    const a = await t.start("plan.md", DOC, risks, "Three retries, not infinite.");
    if (a.kind !== "started") throw new Error(a.reason);
    await tool(a.thread.id, "anur_note_decision", {
      quote: "Three retries, not infinite.",
      decision: "Three retries, not infinite.",
      confidence: 0.9,
    });
    await reply(a.thread.id, "Noted.");
    const b = await t.start("plan.md", DOC, risks, "We now retry 5 times, not 3.");
    if (b.kind !== "started") throw new Error(b.reason);
    const noted = await tool(b.thread.id, "anur_note_decision", {
      quote: "We now retry 5 times, not 3.",
      decision: "Five retries.",
      against: "Three retries, not infinite.",
      confidence: 0.9,
    });
    expect(noted.text).toContain("in place of the decision you named");
    await reply(b.thread.id, "Five it is.");
    const listed = await t.listFindings("plan.md", DOC, risks.index, risks.path);
    expect(listed.map((f) => [f.claim, f.disputed ?? null])).toEqual([["Five retries.", null]]);
    const c = await t.start("plan.md", DOC, risks, "Plan the retries.");
    if (c.kind !== "started") throw new Error(c.reason);
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    const text = asked?.type === "prompt" ? asked.text : "";
    expect(text).toContain("Five retries.");
    expect(text).not.toContain("Three retries, not infinite.");
    expect(text).not.toContain("neither holds");
  });

  it("marks a pair only while both are kept", () => {
    const f = (id: string, against: string | null) => ({
      id,
      thread: "",
      claim: id,
      source: null,
      section: "",
      at: "",
      by: "person" as const,
      quote: null,
      who: null,
      mine: false,
      instead: null,
      until: null,
      reach: 0,
      lapsed: null,
      against,
    });
    expect(markDisputes([f("a", null), f("b", "a")]).map((x) => x.disputed?.id)).toEqual([
      "b",
      "a",
    ]);
    expect(markDisputes([f("b", "a")]).map((x) => x.disputed ?? null)).toEqual([null]);
  });

  it("keeps a thread's own decision again with no end date once its until passed (18.2)", async () => {
    const { threads: t, reply } = await setup();
    const a = await t.start("plan.md", DOC, risks, "Use the old API until 2026-01-01.");
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(a.thread.id, "anur_note_decision", {
      quote: "Use the old API until 2026-01-01.",
      decision: "Use the old API.",
      until: "2026-01-01",
      confidence: 0.9,
    });
    await reply(a.thread.id, "Noted.");
    const [f] = await t.listFindings("plan.md", DOC, risks.index, risks.path);
    expect(f?.lapsed).toBe("until");
    await t.reviseFinding({ thread: a.thread.id }, f?.id ?? "", "keep");
    const [again] = await t.listFindings("plan.md", DOC, risks.index, risks.path);
    expect([again?.claim, again?.until, again?.lapsed]).toEqual(["Use the old API.", null, null]);
  });

  it("settles a confident decision in the person's own words, and carries it with their name", async () => {
    const { threads: t, sent, reply } = await setup();
    const a = await t.start(
      "plan.md",
      DOC,
      risks,
      "No, three retries, not infinite. Stripe rate-limits us. Shouldn't we log each one too?",
    );
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as {
        tool: (th: string, n: string, args: unknown) => Promise<{ error?: string }>;
      }
    ).tool.bind(t);
    // Theirs, and sure: settles with Undo.
    await tool(a.thread.id, "anur_note_decision", {
      quote: "three retries, not infinite",
      decision: "Three retries, not infinite.",
      instead: "retry until it succeeds",
      confidence: 0.9,
    });
    // A question: waits for a Keep, however sure.
    await tool(a.thread.id, "anur_note_decision", {
      quote: "Shouldn't we log each one too",
      decision: "Log each retry.",
      confidence: 0.95,
    });
    // Never typed: refused, nothing recorded.
    const refused = await tool(a.thread.id, "anur_note_decision", {
      quote: "five retries",
      decision: "Five retries.",
      confidence: 0.99,
    });
    expect(refused.error).toMatch(/isn't in anything the person typed/);
    await reply(a.thread.id, "Done.");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === a.thread.id);
    const decisions = (view?.items ?? []).flatMap((i) => (i.kind === "finding" ? [i] : []));
    expect(decisions.map((d) => [d.claim, d.status, d.auto])).toEqual([
      ["Three retries, not infinite.", "kept", true],
      ["Log each retry.", "proposed", false],
    ]);
    const b = await t.start("plan.md", DOC, risks, "Add the payment job.");
    if (b.kind !== "started") throw new Error(b.reason);
    const asked = sent.filter((m) => m.type === "prompt").at(-1);
    const text = asked?.type === "prompt" ? asked.text : "";
    expect(text).toContain("## Decided on this section");
    expect(text).toMatch(
      /- Decided by \S+ \(\d+ \w+\): Three retries, not infinite\. Instead of: retry until it succeeds\./,
    );
    expect(text).not.toContain("Log each retry");
  });

  it("uses a thread's edits across docs at once, and one Undo takes them back, keeping typing since", async () => {
    const { folder, support, threads: t, reply } = await setup();
    const other = "# Pricing\n\n## Plans\n\nPaid: £4.\n\n## Notes\n\nNone.\n";
    await writeFile(path.join(folder, "pricing.md"), other);
    const r = await t.start("plan.md", DOC, risks, "Fix both.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copies = path.join(support, "agent", "copies", r.thread.id);
    await writeFile(path.join(copies, "pricing.md"), other.replace("£4", "£3"));
    await writeFile(path.join(copies, "plan.md"), DOC.replace("untested", "tested"));
    await reply(r.thread.id, "Both proposed.");
    for (let n = 0; n < 50; n++) {
      const v = (await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id);
      if ((v?.changeSet ?? []).length === 2) break;
      await new Promise((res) => setTimeout(res, 100));
    }
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id);
    expect(view?.changeSet?.map((c) => c.doc)).toEqual(["plan.md", "pricing.md"]);
    // The page used plan.md's edit; main uses the rest.
    const after = DOC.replace("untested", "tested");
    const used = await t.useAll(r.thread.id, {
      path: "plan.md",
      before: DOC,
      after,
      sections: [["Plan", "Risks"]],
    });
    expect(used).toEqual({ used: 2, kept: [] });
    expect(await readFile(path.join(folder, "pricing.md"), "utf8")).toContain("£3");
    // Typing in pricing.md since, away from the edit, stays through Undo.
    const typed = other.replace("£4", "£3").replace("None.", "None yet.");
    await writeFile(path.join(folder, "pricing.md"), typed);
    const v2 = (await t.list("plan.md", after)).find((x) => x.id === r.thread.id);
    const note = v2?.items.find((i) => i.kind === "used-all");
    if (note?.kind !== "used-all") throw new Error("no used-all note");
    const undone = await t.undoAll(r.thread.id, note.id, { path: "plan.md", text: after });
    expect(undone).toEqual({ kind: "undone", left: [], page: { path: "plan.md", text: DOC } });
    expect(await readFile(path.join(folder, "pricing.md"), "utf8")).toBe(
      other.replace("None.", "None yet."),
    );
  });

  it("after a restart, Use all still uses every doc's edits and shows the thread again", async () => {
    const { folder, support, threads: t, reply, events } = await setup();
    const other = "# Pricing\n\n## Plans\n\nPaid: £4.\n";
    await writeFile(path.join(folder, "pricing.md"), other);
    const r = await t.start("plan.md", DOC, risks, "Fix both.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copies = path.join(support, "agent", "copies", r.thread.id);
    await writeFile(path.join(copies, "pricing.md"), other.replace("£4", "£3"));
    await writeFile(path.join(copies, "plan.md"), DOC.replace("untested", "tested"));
    await reply(r.thread.id, "Both proposed.");
    for (let n = 0; n < 50; n++) {
      const v = (await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id);
      if ((v?.changeSet ?? []).length === 2) break;
      await new Promise((res) => setTimeout(res, 100));
    }
    // A restart: nothing about the thread is held in memory.
    (t as unknown as { live: Map<string, unknown> }).live.clear();
    events.length = 0;
    const after = DOC.replace("untested", "tested");
    const used = await t.useAll(r.thread.id, {
      path: "plan.md",
      before: DOC,
      after,
      sections: [["Plan", "Risks"]],
    });
    expect(used).toEqual({ used: 2, kept: [] });
    expect(await readFile(path.join(folder, "pricing.md"), "utf8")).toContain("£3");
    // The thread is shown again without pricing.md's edit (the page clears the open doc's own).
    const shown = events.findLast((e) => e.kind === "thread");
    if (shown?.kind !== "thread") throw new Error("the thread wasn't shown again");
    expect(shown.thread.changeSet?.map((c) => c.doc)).not.toContain("pricing.md");
  });

  it("with no page in front, Use all uses every doc's edits in their files, after a restart too", async () => {
    const {
      folder,
      support,
      threads: t,
      reply,
    } = await setup({
      relOf: () => Promise.resolve("plan.md"),
    });
    await writeFile(path.join(folder, "plan.md"), DOC);
    const other = "# Pricing\n\n## Plans\n\nPaid: £4.\n";
    await writeFile(path.join(folder, "pricing.md"), other);
    const r = await t.start("plan.md", DOC, risks, "Fix both.");
    if (r.kind !== "started") throw new Error(r.reason);
    const copies = path.join(support, "agent", "copies", r.thread.id);
    await writeFile(path.join(copies, "pricing.md"), other.replace("£4", "£3"));
    await writeFile(path.join(copies, "plan.md"), DOC.replace("untested", "tested"));
    await reply(r.thread.id, "Both proposed.");
    for (let n = 0; n < 50; n++) {
      const v = (await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id);
      if ((v?.changeSet ?? []).length === 2) break;
      await new Promise((res) => setTimeout(res, 100));
    }
    // A restart, and the person on a web page: no page to ask, nothing held in memory.
    (t as unknown as { live: Map<string, unknown> }).live.clear();
    expect(await t.useAll(r.thread.id, null)).toEqual({ used: 2, kept: [] });
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toContain("tested");
    expect(await readFile(path.join(folder, "pricing.md"), "utf8")).toContain("£3");
  });

  it("keeps a new note its shell writes as made, with Undo and a link; leaves one it didn't name", async () => {
    const { folder, support, threads: t, sent, tell, reply } = await setup();
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "A brief per risk, linked from here.");
    if (r.kind !== "started") throw new Error(r.reason);
    const prompt = sent.filter((m) => m.type === "prompt").at(-1);
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    const command = `cat > "Risk brief.md" <<'EOF'\n# Risk brief\nEOF`;
    await tell(r.thread.id, {
      type: "tool",
      thread: r.thread.id,
      turn: prompt.turn,
      toolUse: "u1",
      title: command,
      kind: "execute",
      status: "completed",
      input: { command },
      name: "Bash",
    });
    await writeFile(path.join(folder, "Risk brief.md"), "# Risk brief\n");
    // The person's own new note meanwhile, named by no call of the chat's.
    await writeFile(path.join(folder, "Groceries.md"), "# Groceries\n");
    const made = async () =>
      (await t.list("plan.md", DOC))
        .find((x) => x.id === r.thread.id)
        ?.items.flatMap((i) => (i.kind === "created" ? [i] : [])) ?? [];
    await eventually(async () => {
      expect((await made()).map((i) => i.doc)).toEqual(["Risk brief.md"]);
    });
    await reply(r.thread.id, "Wrote the brief.");
    const copy = path.join(support, "agent", "copies", r.thread.id, "plan.md");
    const linked = [
      await readFile(path.join(folder, "plan.md"), "utf8"),
      await readFile(copy, "utf8"),
      ...(await t.listPreviews("plan.md", DOC)).flatMap((p) => p.parts.map((x) => x.proposed)),
    ].join("\n");
    expect(linked).toContain("[[Risk brief]]");
    expect(linked).not.toContain("[[Groceries]]");
    const [brief] = await made();
    if (!brief) throw new Error("no created note");
    expect((await t.undoCreated(r.thread.id, brief.id)).kind).toBe("undone");
    expect(await readdir(folder)).not.toContain("Risk brief.md");
    expect(await readdir(folder)).toContain("Groceries.md");
  }, 15_000);

  it("keeps a doc the agent makes, revises it in place, and takes it back on Undo", async () => {
    const { folder, support, threads: t, reply, sent } = await setup();
    const r = await t.start("plan.md", DOC, risks, "-", undefined, [], "build");
    if (r.kind !== "started") throw new Error(r.reason);
    expect(r.thread.title).toBe("Execute: Risks");
    expect(r.thread.purpose).toBe("build");
    // The person sees what they did; the agent gets Anur's whole instruction.
    expect(r.thread.items[0]).toMatchObject({ kind: "message", text: "Execute" });
    const asked = sent.find((m) => m.type === "prompt");
    // It sends when the box says to, as Claude Code would; the mode picked decides what asks first.
    expect(asked?.type === "prompt" && asked.text).toContain("as Claude Code would when asked");
    const copies = path.join(support, "agent", "copies", r.thread.id);
    await writeFile(path.join(copies, "FAQ.md"), "# FAQ\n");
    await reply(r.thread.id, "Made FAQ.md.");
    expect(await readFile(path.join(folder, "FAQ.md"), "utf8")).toBe("# FAQ\n");
    // Background work revises it after the turn: the made doc follows.
    await writeFile(path.join(copies, "FAQ.md"), "# FAQ\n\nOne question.\n");
    await eventually(async () => {
      expect(await readFile(path.join(folder, "FAQ.md"), "utf8")).toBe("# FAQ\n\nOne question.\n");
    });
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === r.thread.id);
    const made = view?.items.find((i) => i.kind === "created");
    if (made?.kind !== "created") throw new Error("no created note");
    expect(made.doc).toBe("FAQ.md");
    expect(made.undoable).toBe(true);
    expect((await t.undoCreated(r.thread.id, made.id)).kind).toBe("undone");
    expect(await readdir(folder)).not.toContain("FAQ.md");
  }, 15_000);

  it("gives a doc the agent makes its owner and day, kept through the agent's later edits", async () => {
    const {
      folder,
      support,
      threads: t,
      reply,
    } = await setup({
      createdBy: () => Promise.resolve({ owner: "harshit-pi", created: "2026-11-19" }),
    });
    const r = await t.start("plan.md", DOC, risks, "-", undefined, [], "build");
    if (r.kind !== "started") throw new Error(r.reason);
    const copies = path.join(support, "agent", "copies", r.thread.id);
    await writeFile(path.join(copies, "FAQ.md"), "# FAQ\n");
    await reply(r.thread.id, "Made FAQ.md.");
    const made = "---\nowner: [harshit-pi]\ncreated: 2026-11-19\n---\n\n# FAQ\n";
    expect(await readFile(path.join(folder, "FAQ.md"), "utf8")).toBe(made);
    // Its copy has them too, so the agent's next edit keeps them.
    expect(await readFile(path.join(copies, "FAQ.md"), "utf8")).toBe(made);
    await writeFile(path.join(copies, "FAQ.md"), `${made}\nOne question.\n`);
    await eventually(async () => {
      expect(await readFile(path.join(folder, "FAQ.md"), "utf8")).toBe(`${made}\nOne question.\n`);
    });
  }, 15_000);

  it("shows a turn as stopped when Anur closed during it, not while it runs", async () => {
    const { folder, support, threads: t } = await setup();
    const r = await t.start("plan.md", DOC, risks, "Is the host a real risk?");
    if (r.kind !== "started") throw new Error(r.reason);
    const errors = (v: Awaited<ReturnType<Threads["list"]>>) =>
      v[0]?.items.filter((i) => i.kind === "error") ?? [];
    expect(errors(await t.list("plan.md", DOC))).toEqual([]);
    // Anur quits mid-turn; the next start finds the turn with no end.
    const reopened = (device: string) => {
      const versions = new SectionVersions(folder, device);
      return new Threads({
        folder,
        device,
        appSupport: support,
        hub: fakeHub().hub,
        hookScript: "/x/hook.js",
        node: "/x/node",
        locate: (rel, text) => versions.locate(rel, text),
        emit: () => undefined,
        previewsChanged: () => undefined,
        defaultAgent: () => "claude-code",
      });
    };
    expect(errors(await reopened("dev1").list("plan.md", DOC))).toEqual([
      {
        kind: "error",
        turn: expect.any(String) as unknown,
        text: "Anur closed during this reply.",
      },
    ]);
    // Another Mac may still be running it: that one's turn isn't called stopped.
    expect(errors(await reopened("dev2").list("plan.md", DOC))).toEqual([]);
  });

  it("shows nothing for a doc changed outside Anur during the turn", async () => {
    const { folder, threads: t, reply } = await setup();
    await writeFile(path.join(folder, "plan.md"), DOC);
    const r = await t.start("plan.md", DOC, risks, "Thinking about risks.");
    if (r.kind !== "started") throw new Error(r.reason);
    // Something else, such as a git checkout, rewrites the doc mid-turn.
    await writeFile(path.join(folder, "plan.md"), DOC.replace("Two people.", "Three people."));
    await new Promise((res) => setTimeout(res, 800));
    await reply(r.thread.id, "OK.");
    const [listed] = await t.list("plan.md", DOC);
    expect(listed?.items.map((i) => i.kind)).toEqual(["message", "message"]);
    // And the write stands: nothing put it back.
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toContain("Three people.");
  });

  it('keeps clashing unsaved typing as a "your unsaved edit" preview on its section', async () => {
    const { threads: t } = await setup();
    const theirs = DOC.replace("The host is untested.", "The host passed its tests.");
    const mine = DOC.replace("The host is untested.", "The host is untested on Linux.");
    expect(await t.keepUnsaved("plan.md", theirs, mine)).toBe(true);
    const [preview] = await t.listPreviews("plan.md", theirs);
    expect(preview?.thread).toBe("unsaved");
    expect(preview?.title).toBe("Your unsaved edit");
    expect(preview?.parts.map((p) => [p.path.at(-1), p.proposed])).toEqual([
      ["Risks", "## Risks\n\nThe host is untested on Linux.\n\n"],
    ]);
  });

  it("refuses a section that moved away", async () => {
    const { threads: t } = await setup();
    expect(await t.start("plan.md", DOC, { index: 1, path: ["Plan", "Gone"] }, "Hm?")).toEqual({
      kind: "refused",
      reason: "That section changed; try again.",
    });
  });
});

describe("inputs a person adds, and Branch (group 10)", () => {
  const budget = { index: 2, path: ["Plan", "Budget"] };
  const title = { index: 0, path: ["Plan"] };

  it("adds files and links to a section: outside files copied in, folder files as pointers", async () => {
    const t = await setup();
    await writeFile(path.join(t.folder, "Plan.md"), DOC);
    await writeFile(path.join(t.folder, "notes.md"), "# Notes\n");
    const outside = await mkdtemp(path.join(tmpdir(), "anur-outside-"));
    await writeFile(path.join(outside, "mock.png"), "png-bytes");
    const r = await t.threads.addInputs(
      "Plan.md",
      DOC,
      title.index,
      title.path,
      null,
      [path.join(outside, "mock.png"), path.join(t.folder, "notes.md")],
      ["https://example.com/spec", "not a link"],
    );
    expect(r).toEqual({ added: 3 });
    expect(await readFile(path.join(t.folder, "attachments", "mock.png"), "utf8")).toBe(
      "png-bytes",
    );
    // On the title, so a thread on any section below receives them.
    const below = await t.threads.listInputs("Plan.md", DOC, budget.index, budget.path);
    expect(below.map((c) => [c.source, c.label, c.trust])).toEqual([
      ["attachment", "attachments/mock.png", "trusted"],
      ["file", "notes.md", "trusted"],
      ["link", "example.com/spec", "untrusted"],
    ]);
    // Removed: it no longer reaches new threads.
    const link = below.find((c) => c.source === "link");
    if (!link) throw new Error("no link");
    await t.threads.removeInput("Plan.md", DOC, link.thread, link.id);
    expect(
      (await t.threads.listInputs("Plan.md", DOC, budget.index, budget.path)).map((c) => c.source),
    ).toEqual(["attachment", "file"]);
  });

  it("reaches a thread on the section, named in its bundle, but not a sibling section", async () => {
    const t = await setup();
    await writeFile(path.join(t.folder, "Plan.md"), DOC);
    await writeFile(path.join(t.folder, "notes.md"), "# Notes\n");
    await t.threads.addInputs(
      "Plan.md",
      DOC,
      risks.index,
      risks.path,
      null,
      [path.join(t.folder, "notes.md")],
      [],
    );
    expect(await t.threads.listInputs("Plan.md", DOC, budget.index, budget.path)).toEqual([]);
    const s = await t.threads.start("Plan.md", DOC, risks, "What could go wrong?");
    if (s.kind !== "started") throw new Error(s.reason);
    const prompt = t.sent.filter((m) => m.type === "prompt").at(-1);
    expect(prompt?.type === "prompt" ? prompt.text : "").toContain("notes.md");
  });

  it("branches: the new thread's agent gets the chat up to the message, and nothing after", async () => {
    const t = await setup();
    await writeFile(path.join(t.folder, "Plan.md"), DOC);
    const a = await t.threads.start("Plan.md", DOC, risks, "Remember PELICAN.");
    if (a.kind !== "started") throw new Error(a.reason);
    await t.reply(a.thread.id, "OK, PELICAN.");
    const send = await t.threads.send(
      a.thread.id,
      "Plan.md",
      DOC,
      "Now forget it; the word is OTTER.",
    );
    expect(send.kind).toBe("sent");
    await t.reply(a.thread.id, "OK, OTTER.");
    const items = (await t.threads.list("Plan.md", DOC)).find((x) => x.id === a.thread.id)?.items;
    const upTo = items?.findIndex((i) => i.kind === "message" && i.text === "OK, PELICAN.") ?? -1;
    expect(upTo).toBeGreaterThan(0);
    const b = await t.threads.start(
      "Plan.md",
      DOC,
      risks,
      "Which word?",
      undefined,
      [],
      undefined,
      {
        thread: a.thread.id,
        upTo,
      },
    );
    if (b.kind !== "started") throw new Error(b.reason);
    const prompt = t.sent.filter((m) => m.type === "prompt").at(-1);
    const text = prompt?.type === "prompt" ? prompt.text : "";
    expect(text).toContain("The person: Remember PELICAN.");
    expect(text).toContain("You: OK, PELICAN.");
    expect(text).not.toContain("OTTER");
    expect(text.trim().endsWith("Which word?")).toBe(true);
    // The thread shows only what the person typed, and where it came from.
    expect(b.thread.items.find((i) => i.kind === "message")).toMatchObject({ text: "Which word?" });
    expect(b.thread.branchedFrom).toEqual({
      thread: a.thread.id,
      title: "Remember PELICAN.",
      upTo: 1,
    });
    // A new session: the old thread's isn't resumed.
    expect(prompt?.type === "prompt" ? prompt.spec.resume : "x").toBe(null);
  });

  it("takes a link written in a message as an input, with no attaching", async () => {
    expect(linksIn("See https://example.com/spec, and (https://x.io/a).")).toEqual([
      "https://example.com/spec",
      "https://x.io/a",
    ]);
    const t = await setup();
    await writeFile(path.join(t.folder, "Plan.md"), DOC);
    const s = await t.threads.start("Plan.md", DOC, risks, "Read https://example.com/spec first.");
    if (s.kind !== "started") throw new Error(s.reason);
    const inputs = await t.threads.listInputs("Plan.md", DOC, risks.index, risks.path);
    expect(inputs.map((c) => [c.source, c.label, c.trust])).toEqual([
      ["link", "example.com/spec", "untrusted"],
    ]);
    // Not a chip in the chat: the link is in the message itself.
    expect(s.thread.items.some((i) => i.kind === "attached")).toBe(false);
  });

  it("attaches files and folders sent with a message, shown above it", async () => {
    const t = await setup();
    await writeFile(path.join(t.folder, "Plan.md"), DOC);
    const outside = await mkdtemp(path.join(tmpdir(), "anur-attach-"));
    await writeFile(path.join(outside, "brief.txt"), "HERON");
    await mkdir(path.join(outside, "specs"));
    await writeFile(path.join(outside, "specs", "a.md"), "# A\n");
    const s = await t.threads.start(
      "Plan.md",
      DOC,
      risks,
      "Use these.",
      undefined,
      [],
      undefined,
      undefined,
      [path.join(outside, "brief.txt"), path.join(outside, "specs")],
    );
    if (s.kind !== "started") throw new Error(s.reason);
    expect(await readFile(path.join(t.folder, "attachments", "specs", "a.md"), "utf8")).toBe(
      "# A\n",
    );
    expect(s.thread.items.slice(0, 3)).toEqual([
      { kind: "attached", source: "attachment", label: "attachments/brief.txt" },
      { kind: "attached", source: "attachment", label: "attachments/specs" },
      expect.objectContaining({ kind: "message", role: "person", text: "Use these." }),
    ]);
    const prompt = t.sent.filter((m) => m.type === "prompt").at(-1);
    expect(prompt?.type === "prompt" ? prompt.text : "").toContain("attachments/specs");
    // A text file goes with the message itself, so "use these" is about it.
    const sentText = prompt?.type === "prompt" ? prompt.text : "";
    expect(sentText).toContain("The person attached these to this message");
    expect(sentText).toMatch(/### attachments\/brief\.txt\n```\nHERON\n```/);
  });

  it("keeps an attached past chat on this device: nothing in the folder, its text still sent", async () => {
    const chats = await mkdtemp(path.join(tmpdir(), "anur-chats-"));
    const t = await setup({ localChats: chats });
    await writeFile(path.join(t.folder, "Plan.md"), DOC);
    await writeFile(
      path.join(chats, "Gripper research.md"),
      "# Gripper research\n\n**You:** HERON",
    );
    const s = await t.threads.start(
      "Plan.md",
      DOC,
      risks,
      "Map this.",
      undefined,
      [],
      undefined,
      undefined,
      [path.join(chats, "Gripper research.md")],
    );
    if (s.kind !== "started") throw new Error(s.reason);
    expect(await readdir(t.folder)).not.toContain("attachments");
    const inputs = await t.threads.listInputs("Plan.md", DOC, risks.index, risks.path);
    expect(inputs.map((c) => [c.source, c.label, c.local])).toEqual([
      ["attachment", "Gripper research", true],
    ]);
    const prompt = t.sent.filter((m) => m.type === "prompt").at(-1);
    const sentText = prompt?.type === "prompt" ? prompt.text : "";
    expect(sentText).toMatch(
      /### Chat: Gripper research\n```\n# Gripper research\n\n\*\*You:\*\* HERON\n```/,
    );
    // Nothing of it in .anur/, which is shared: only the pointer and its hash.
    const anurFiles = await readdir(path.join(t.folder, ".anur"), { recursive: true });
    for (const f of anurFiles) {
      const full = path.join(t.folder, ".anur", f);
      if ((await stat(full)).isFile()) expect(await readFile(full, "utf8")).not.toContain("HERON");
    }
  });
});

describe("threads in each doc's home (18.15.2)", () => {
  const README = "# Api\n\nHow to run it.\n\n## Setup\n\nnpm install\n";

  /** A workspace with two repos, each with a README, and threads routed by home. */
  async function homes(ws?: string) {
    const folder = ws ?? (await mkdtemp(path.join(tmpdir(), "anur-thomes-")));
    if (!ws)
      for (const r of ["api", "web"]) {
        await mkdir(path.join(folder, r));
        execFileSync("git", ["-C", path.join(folder, r), "init", "-q"]);
        await writeFile(path.join(folder, r, "README.md"), README);
      }
    const versions = new HomeVersions(folder, "dev1");
    const { hub, sent, reply } = fakeHub();
    threads = new Threads({
      folder,
      device: "dev1",
      appSupport: path.join(folder, "..", `${path.basename(folder)}-support`),
      hub,
      hookScript: "/x/hook.js",
      node: "/x/node",
      locate: (rel, text) => versions.locate(rel, text),
      anurDirOf: (doc) => versions.anurDirOf(doc),
      anurDirs: () => versions.anurDirs(),
      emit: () => undefined,
      previewsChanged: () => undefined,
      defaultAgent: () => "claude-code",
    });
    return { folder, t: threads, sent, reply };
  }
  const setupSection = { index: 1, path: ["Api", "Setup"] };

  it("keeps a thread on a repo's doc in that repo's .anur/, not the workspace's", async () => {
    const { folder, t } = await homes();
    const r = await t.start("api/README.md", README, setupSection, "How do I run it?");
    if (r.kind !== "started") throw new Error(r.reason);
    const docs = await readdir(path.join(folder, "api", ".anur", "docs"));
    expect(docs).toHaveLength(1);
    expect(
      await readdir(path.join(folder, "api", ".anur", "docs", docs[0] ?? "", "threads")),
    ).toEqual([r.thread.id]);
    expect(await readdir(path.join(folder, ".anur")).catch(() => [])).not.toContain("docs");
    const [listed] = await t.list("api/README.md", README);
    expect(listed?.id).toBe(r.thread.id);
  });

  it("keeps two repos' READMEs' threads apart, though they share a path in their repos", async () => {
    const { t } = await homes();
    const a = await t.start("api/README.md", README, setupSection, "Api question");
    const b = await t.start("web/README.md", README, setupSection, "Web question");
    if (a.kind !== "started" || b.kind !== "started") throw new Error("not started");
    expect((await t.list("api/README.md", README)).map((x) => x.id)).toEqual([a.thread.id]);
    expect((await t.list("web/README.md", README)).map((x) => x.id)).toEqual([b.thread.id]);
  });

  it("finds a repo doc's thread again after a restart, by its id alone", async () => {
    const first = await homes();
    const r = await first.t.start("api/README.md", README, setupSection, "What does it cost?");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      first.t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(first.t);
    await tool(r.thread.id, "anur_propose_finding", { claim: "It costs £40.", source: "bill.pdf" });
    await first.reply(r.thread.id, "Proposed.");
    const view = (await first.t.list("api/README.md", README)).find((x) => x.id === r.thread.id);
    const finding = (view?.items ?? []).find((i) => i.kind === "finding");
    await first.t.close();
    threads = null;
    // A fresh start: nothing live, so the thread is found by looking in each home.
    const again = await homes(first.folder);
    if (finding?.kind !== "finding") throw new Error("no finding");
    const decided = await again.t.decideFinding(r.thread.id, {
      id: finding.id,
      status: "kept",
      claim: null,
    });
    expect(decided).toEqual({ kind: "ok" });
  });

  it("runs a repo doc's agent in that repo, naming the doc from there (18.15.6)", async () => {
    const { folder, t, sent, reply } = await homes();
    await writeFile(path.join(folder, "notes.md"), README);
    const r = await t.start("api/README.md", README, setupSection, "Run where?");
    if (r.kind !== "started") throw new Error(r.reason);
    const prompt = sent.filter((m) => m.type === "prompt").at(-1);
    if (prompt?.type !== "prompt") throw new Error("nothing asked");
    expect(prompt.spec.cwd).toBe(path.join(folder, "api"));
    expect(prompt.text).toContain("of the doc `README.md`");
    // A later turn runs there too: the thread remembers where it started.
    await reply(r.thread.id, "There.");
    const again = await t.send(r.thread.id, "api/README.md", README, "And now?");
    expect(again.kind).toBe("sent");
    const next = sent.filter((m) => m.type === "prompt").at(-1);
    expect(next?.type === "prompt" ? next.spec.cwd : null).toBe(path.join(folder, "api"));
    // A doc in the opened folder itself runs there, as before.
    const own = await t.start("notes.md", README, setupSection, "Here?");
    if (own.kind !== "started") throw new Error(own.reason);
    const mine = sent.filter((m) => m.type === "prompt").at(-1);
    expect(mine?.type === "prompt" ? mine.spec.cwd : null).toBe(folder);
  });

  it("closes every home's .anur/ to the agent, the folder's and each repo's", async () => {
    const { folder, t, sent } = await homes();
    const r = await t.start("api/README.md", README, setupSection, "Go");
    if (r.kind !== "started") throw new Error(r.reason);
    const prompt = sent.find((m) => m.type === "prompt");
    if (prompt?.type !== "prompt") throw new Error("nothing asked");
    const config = JSON.parse(await readFile(prompt.spec.guard.hook.args.at(-1) ?? "", "utf8")) as {
      anurDirs: string[];
    };
    expect(config.anurDirs).toEqual(["", "api", "web"].map((h) => path.join(folder, h, ".anur")));
    expect(prompt.spec.guard.anurDirs).toEqual(config.anurDirs);
  });
});

describe("where a committed decision reaches (23.4)", () => {
  it("a section's reaches it and below; a repo's or folder's reaches every doc inside", () => {
    expect(appliesTo("section:README.md#Api", "api", "api/README.md", ["Api", "Setup"])).toBe(
      "Api",
    );
    expect(
      appliesTo("section:README.md#Api › Other", "api", "api/README.md", ["Api", "Setup"]),
    ).toBeNull();
    expect(appliesTo("repo", "api", "api/docs/x.md", [])).toBe("all of api");
    expect(appliesTo("repo", "api", "web/README.md", [])).toBeNull();
    expect(appliesTo("repo", "api", "apix/README.md", [])).toBeNull();
    expect(appliesTo("repo", "", "notes/plan.md", [])).toBe("the whole folder");
    expect(appliesTo("folder:docs", "api", "api/docs/x.md", [])).toBe("all of api/docs");
    expect(appliesTo("folder:docs", "api", "api/src/x.md", [])).toBeNull();
    // A part's (23.1): docs inside the folder it covers, named by the part.
    const part = { on: "@acme/api", within: "src" };
    expect(appliesTo("part:p1", "api", "api/src/auth/x.md", [], part)).toBe("@acme/api");
    expect(appliesTo("part:p1", "api", "api/docs/x.md", [], part)).toBeNull();
    expect(appliesTo("part:p1", "api", "api/README.md", [], { on: "Api", within: "" })).toBe("Api");
    expect(
      appliesTo("part:p1", "api", "api/README.md", [], { on: "Api", within: null }),
    ).toBeNull();
    expect(appliesTo("edge:e1", "api", "api/README.md", [])).toBeNull();
    expect(reachOf("part:p1", [])).toBeGreaterThan(reachOf("section:a.md#", []));
    expect(reachOf("part:p1", [])).toBeLessThan(reachOf("repo", []));
    expect(appliesTo("part:abc", "api", "api/README.md", [])).toBeNull();
  });

  it("carries a decision made from a terminal for a whole repo into a thread on any doc in it", async () => {
    const repoWide = {
      id: "d0000000-0000-4000-8000-000000000009",
      at: "2026-11-18T10:00:00.000Z",
      dev: "mac-b",
      seq: 0,
      kind: "decision" as const,
      scope: "repo",
      ref: "term-1",
      decision: "Three retries, never infinite.",
      quote: "three retries",
      instead: null,
      until: null,
      who: "Priya",
      person: "priya",
      home: "",
    };
    const { threads: t, sent } = await setup({
      committed: {
        keep: () => Promise.resolve(null),
        drop: () => Promise.resolve(true),
        collected: () => Promise.resolve([repoWide]),
      },
    });
    const r = await t.start("plan.md", DOC, risks, "Plan the retries.");
    if (r.kind !== "started") throw new Error(r.reason);
    const asked = sent.find((m) => m.type === "prompt");
    expect(asked?.type === "prompt" ? asked.text : "").toMatch(
      /Decided by Priya .*Three retries, never infinite\. \[on the whole folder\]/,
    );
  });
});

describe("carried nearest first (18.3)", () => {
  it("ranks a section's own, then above, the doc, the repo, and everywhere", () => {
    expect(reachOf("section:plan.md#Plan › Risks", ["Plan", "Risks"])).toBe(0);
    expect(reachOf("section:plan.md#Plan", ["Plan", "Risks"])).toBe(1);
    expect(reachOf("section:plan.md#", ["Plan", "Risks"])).toBe(2);
    expect(reachOf("repo", ["Plan", "Risks"])).toBe(3);
    expect(reachOf("folder:docs", ["Plan", "Risks"])).toBe(3);
    expect(reachOf("everywhere", ["Plan", "Risks"])).toBe(4);
    expect(appliesTo("everywhere", "~", "anything/at/all.md", [])).toBe("everywhere");
  });

  it("puts a section's own decision before its doc's, its repo's and everywhere's in a new thread", async () => {
    const base = {
      at: "2026-11-18T10:00:00.000Z",
      dev: "mac-b",
      seq: 0,
      kind: "decision" as const,
      ref: null,
      quote: "q",
      instead: null,
      until: null,
      who: "Priya",
      person: "priya",
      home: "",
    };
    const entries = [
      {
        ...base,
        id: "e0000000-0000-4000-8000-000000000001",
        scope: "everywhere",
        decision: "Everywhere rule",
        home: "~",
      },
      { ...base, id: "e0000000-0000-4000-8000-000000000002", scope: "repo", decision: "Repo rule" },
      {
        ...base,
        id: "e0000000-0000-4000-8000-000000000003",
        scope: "section:plan.md#",
        decision: "Doc rule",
      },
      {
        ...base,
        id: "e0000000-0000-4000-8000-000000000004",
        scope: "section:plan.md#Plan › Risks",
        decision: "Section rule",
      },
    ];
    const { threads: t, sent } = await setup({
      committed: {
        keep: () => Promise.resolve(null),
        drop: () => Promise.resolve(true),
        collected: () => Promise.resolve(entries),
      },
    });
    const r = await t.start("plan.md", DOC, risks, "Go.");
    if (r.kind !== "started") throw new Error(r.reason);
    const asked = sent.find((m) => m.type === "prompt");
    const text = asked?.type === "prompt" ? asked.text : "";
    const order = ["Section rule", "Doc rule", "Repo rule", "Everywhere rule"].map((x) =>
      text.indexOf(x),
    );
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("passes the scope a person picks on to the committed copy", async () => {
    const kept: string[] = [];
    const { threads: t, reply } = await setup({
      committed: {
        keep: (_rel, _section, _ref, _entry, scope) => {
          kept.push(scope ?? "section");
          return Promise.resolve(null);
        },
        drop: () => Promise.resolve(true),
      },
    });
    const a = await t.start("plan.md", DOC, risks, "What does the host cost?");
    if (a.kind !== "started") throw new Error(a.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(a.thread.id, "anur_propose_finding", { claim: "£40 a month.", source: "bill.pdf" });
    await reply(a.thread.id, "Proposed.");
    const view = (await t.list("plan.md", DOC)).find((x) => x.id === a.thread.id);
    const f = (view?.items ?? []).find((i) => i.kind === "finding");
    if (f?.kind !== "finding") throw new Error("no finding");
    await t.decideFinding(a.thread.id, { id: f.id, status: "kept", claim: null, scope: "doc" });
    expect(kept).toEqual(["doc"]);
    const again = (await t.list("plan.md", DOC)).find((x) => x.id === a.thread.id);
    const shown = (again?.items ?? []).find((i) => i.kind === "finding");
    expect(shown?.kind === "finding" && shown.scope).toBe("doc");
  });
});

describe("a thread that isn't open still reaches the committed copy", () => {
  it("passes a scope change and an Undo through after a restart", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "anur-closed-"));
    await writeFile(path.join(folder, "plan.md"), DOC);
    const calls: string[] = [];
    const committed = {
      keep: (rel: string, _s: string, _r: string, _e: unknown, scope?: string) => {
        calls.push(`keep ${rel} ${scope ?? "section"}`);
        return Promise.resolve(null);
      },
      drop: (rel: string) => {
        calls.push(`drop ${rel}`);
        return Promise.resolve(true);
      },
    };
    const versions = new HomeVersions(folder, "dev1");
    const make = () => {
      const { hub, reply } = fakeHub();
      threads = new Threads({
        folder,
        device: "dev1",
        appSupport: path.join(folder, "..", `${path.basename(folder)}-support`),
        hub,
        hookScript: "/x/hook.js",
        node: "/x/node",
        locate: (rel, text) => versions.locate(rel, text),
        relOf: (doc) => versions.relOf(doc),
        anurDirOf: (doc) => versions.anurDirOf(doc),
        anurDirs: () => versions.anurDirs(),
        emit: () => undefined,
        previewsChanged: () => undefined,
        defaultAgent: () => "claude-code",
        committed,
      });
      return { t: threads, reply };
    };
    const first = make();
    const r = await first.t.start("plan.md", DOC, risks, "What does the host cost?");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      first.t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(first.t);
    await tool(r.thread.id, "anur_propose_finding", { claim: "£40 a month.", source: "bill.pdf" });
    await first.reply(r.thread.id, "Proposed.");
    const view = (await first.t.list("plan.md", DOC)).find((x) => x.id === r.thread.id);
    const f = (view?.items ?? []).find((i) => i.kind === "finding");
    if (f?.kind !== "finding") throw new Error("no finding");
    await first.t.decideFinding(r.thread.id, { id: f.id, status: "kept", claim: null });
    await first.t.close();
    // Restarted: nothing live.
    const again = make();
    await again.t.decideFinding(r.thread.id, {
      id: f.id,
      status: "kept",
      claim: null,
      scope: "doc",
    });
    await again.t.decideFinding(r.thread.id, { id: f.id, status: "dropped", claim: null });
    expect(calls).toEqual(["keep plan.md section", "keep plan.md doc", "drop plan.md"]);
  });
});

describe("a thread on a box of the system map (29.1)", () => {
  it("starts a thread on a box, carrying what was decided there, and keeps a decision on the box's part", async () => {
    const kept: unknown[] = [];
    const {
      threads: t,
      sent,
      reply,
    } = await setup({
      locate: (rel, text) => Promise.resolve(rel === SYSTEM_DOC ? systemLocated(text) : null),
      relOf: (doc) => Promise.resolve(doc === SYSTEM_DOC_ID ? SYSTEM_DOC : null),
      systemShape: () => sysShape,
      committed: {
        keep: () => Promise.resolve(null),
        drop: () => Promise.resolve(true),
        keepFor: (dir, ref, entry, about) => {
          kept.push({ dir, ref, kind: entry.kind, about });
          return Promise.resolve("id");
        },
        collected: () =>
          Promise.resolve([
            {
              id: "d-1",
              at: "2026-11-18T10:00:00.000Z",
              dev: "m",
              seq: 0,
              kind: "decision" as const,
              scope: "edge:web/|api/|http|/v1/checkout",
              ref: null,
              on: "web → Checkout: /v1/checkout",
              decision: "The API computes the total.",
              quote: "x",
              instead: null,
              until: null,
              who: "Priya",
              person: "priya",
              home: "web",
            },
          ]),
      },
    });
    const text = systemDocText(sysBoxes);
    const tree = buildSectionTree(text, { fileName: "System" });
    const index = systemIndexOf(tree, text, "part:chk");
    const section = { index, path: tree.sections[index]?.path ?? [] };
    const r = await t.start(SYSTEM_DOC, text, section, "No, three retries, not infinite.");
    if (r.kind !== "started") throw new Error(r.reason);
    const prompt = sent.find((m) => m.type === "prompt");
    const sentText = prompt?.type === "prompt" ? prompt.text : "";
    expect(sentText).toContain("Checkout");
    expect(sentText).toContain("The API computes the total.");
    // Never a working copy of a doc that isn't a file.
    expect(sentText).not.toContain("Your working copy");
    const tool = (
      t as unknown as {
        tool: (th: string, n: string, args: unknown) => Promise<{ error?: string }>;
      }
    ).tool.bind(t);
    await tool(r.thread.id, "anur_note_decision", {
      quote: "No, three retries, not infinite.",
      decision: "Three retries, not infinite.",
      confidence: 0.9,
    });
    await reply(r.thread.id, "Noted.");
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({
      dir: "api",
      kind: "decision",
      about: { kind: "part", scope: "part:chk", on: "Checkout", repo: "api", dir: "api/bin" },
    });
  });
});

describe("a thread on the whole folder, and every thread newest first", () => {
  /** A folder with plan.md, where the whole folder's virtual doc is found as the app finds it. */
  async function folderSetup(extra: Partial<ConstructorParameters<typeof Threads>[0]> = {}) {
    const folder = await mkdtemp(path.join(tmpdir(), "anur-whole-"));
    await writeFile(path.join(folder, "plan.md"), DOC);
    const versions = new HomeVersions(folder, "dev1");
    const { hub, sent, reply } = fakeHub();
    threads = new Threads({
      folder,
      device: "dev1",
      appSupport: path.join(folder, "..", `${path.basename(folder)}-support`),
      hub,
      hookScript: "/x/hook.js",
      node: "/x/node",
      anurDirOf: (doc) => versions.anurDirOf(doc),
      anurDirs: () => versions.anurDirs(),
      locate: (rel, text) =>
        rel === FOLDER_DOC ? Promise.resolve(folderLocated(text)) : versions.locate(rel, text),
      relOf: (doc) => (doc === FOLDER_DOC_ID ? Promise.resolve(FOLDER_DOC) : versions.relOf(doc)),
      emit: () => undefined,
      previewsChanged: () => undefined,
      defaultAgent: () => "claude-code",
      ...extra,
    });
    return { folder, t: threads, sent, reply };
  }
  const WHOLE = folderDocText("notes", ["plan.md", "ideas/later.md"]);
  /** `start`'s arguments between the message and `about`, left as a plain chat has them. */
  const NO_EXTRAS = [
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
    false,
  ] as [
    undefined,
    { id: string; value: string }[],
    undefined,
    undefined,
    string[],
    undefined,
    boolean,
    boolean,
    [],
    false,
    false,
  ];
  const top = { index: 0, path: ["notes"] };

  it("runs in the folder, told its docs, with no working copy of a doc that isn't one", async () => {
    const { folder, t, sent } = await folderSetup();
    const r = await t.start(FOLDER_DOC, WHOLE, top, "What's in here?");
    if (r.kind !== "started") throw new Error(r.reason);
    const p = sent.filter((m) => m.type === "prompt").at(-1);
    if (p?.type !== "prompt") throw new Error("nothing asked");
    expect(p.spec.cwd).toBe(folder);
    expect(p.text).toContain("- ideas/later.md");
    expect(p.text).not.toContain("Your working copy of");
  });

  it("leaves a chat that only held another chat's tasks out of the list once all are decided (2026-12-12)", async () => {
    const { t } = await folderSetup();
    // As #744 made them: on Budget, opened by Anur's line, holding a task another chat proposed.
    const inner = t as unknown as {
      d: { locate: (rel: string, text: string) => Promise<{ doc: string; ids: string[] } | null> };
      append: (doc: string, thread: string, line: Record<string, unknown>) => Promise<void>;
    };
    const at = await inner.d.locate("plan.md", DOC);
    const section = at?.ids[2];
    if (!at || !section) throw new Error("no doc");
    const holder = "th_holder00001";
    await inner.append(at.doc, holder, {
      kind: "thread",
      thread: holder,
      doc: at.doc,
      section,
      title: "From Plan the budget work.",
      start: "new",
      branchedFrom: null,
    });
    await inner.append(at.doc, holder, {
      kind: "message",
      turn: "u_holder",
      role: "agent",
      text: 'Proposed in the chat "Plan the budget work.", for this box.',
    });
    await inner.append(at.doc, holder, {
      kind: "options",
      turn: "u_holder",
      options: [{ id: "o_quote", title: "Get a quote", text: "Ask two hosts.", task: true }],
      within: null,
      heading: null,
      several: true,
    });
    // While its task waits, it's listed.
    expect((await t.recent()).map((x) => x.id)).toContain(holder);
    await t.useOption("plan.md", DOC, holder, "o_quote", "subsection");
    // Decided: Recent and Chats leave it out; its box still has it.
    expect((await t.recent(Number.POSITIVE_INFINITY)).map((x) => x.id)).not.toContain(holder);
    expect((await t.list("plan.md", DOC)).map((v) => v.id)).toContain(holder);
  });

  it("lists every thread in the folder newest first, saying where each lives, closed ones left out", async () => {
    const { t, reply } = await folderSetup();
    const a = await t.start("plan.md", DOC, { index: 1, path: ["Plan", "Risks"] }, "Risky?");
    if (a.kind !== "started") throw new Error(a.reason);
    await reply(a.thread.id, "Somewhat.");
    const b = await t.start(FOLDER_DOC, WHOLE, top, "What's in here?");
    if (b.kind !== "started") throw new Error(b.reason);
    await reply(b.thread.id, "Two docs.");
    const c = await t.start("plan.md", DOC, { index: 2, path: ["Plan", "Budget"] }, "Enough?");
    if (c.kind !== "started") throw new Error(c.reason);
    await reply(c.thread.id, "No.");
    await t.setClosed("plan.md", DOC, c.thread.id, true);
    const recent = await t.recent();
    expect(recent.map((x) => x.id)).toEqual([b.thread.id, a.thread.id]);
    expect(recent[0]).toMatchObject({
      path: FOLDER_DOC,
      where: { kind: "folder" },
      last: "Two docs.",
      // For its row: nobody else started it, and it has the question and the reply.
      by: null,
      messages: 2,
    });
    expect(recent[0]?.agent).toBe(recent[1]?.agent);
    expect(recent[1]).toMatchObject({
      path: "plan.md",
      title: "Risky?",
      where: { kind: "section", path: ["Plan", "Risks"] },
    });
    // One's own chats: no owner named, so their menu has Rename and Delete.
    expect(recent.map((x) => x.owner)).toEqual([null, null]);
  });

  it("gives every chat with what was said in it, for searching all chats, only when asked", async () => {
    const { t, reply } = await folderSetup();
    const ids: string[] = [];
    for (let n = 0; n < 3; n++) {
      const r = await t.start(
        "plan.md",
        DOC,
        { index: 1, path: ["Plan", "Risks"] },
        `Ask ${String(n)}`,
      );
      if (r.kind !== "started") throw new Error(r.reason);
      await reply(r.thread.id, `Answer ${String(n)}\n  with   space.`);
      ids.push(r.thread.id);
    }
    expect((await t.recent(2)).map((x) => x.said)).toEqual([undefined, undefined]);
    const all = await t.recent(Number.POSITIVE_INFINITY, true);
    expect(all).toHaveLength(3);
    expect(all.find((x) => x.id === ids[0])?.said).toBe("Ask 0\nAnswer 0 with space.");
  });

  it("renames, makes private and deletes a chat from Recent, without its page's text", async () => {
    const { t, reply } = await folderSetup();
    const a = await t.start("plan.md", DOC, { index: 1, path: ["Plan", "Risks"] }, "Risky?");
    if (a.kind !== "started") throw new Error(a.reason);
    await reply(a.thread.id, "Somewhat.");
    const id = a.thread.id;
    expect(await t.rename("plan.md", undefined, id, "Risks, again")).toBe(true);
    expect((await t.recent())[0]?.title).toBe("Risks, again");
    // Its own box, opened later, says the same.
    expect((await t.list("plan.md", DOC)).find((v) => v.id === id)?.title).toBe("Risks, again");
    expect((await t.setPrivate("plan.md", undefined, id, true)).kind).toBe("ok");
    expect((await t.recent())[0]?.private).toBe(true);
    expect(await t.deleteThread(id)).toEqual({ kind: "ok" });
    expect(await t.recent()).toEqual([]);
    expect(await t.list("plan.md", DOC)).toEqual([]);
  });

  it("records the file with no map a folder chat was started about, for its list and Recent", async () => {
    const { t } = await folderSetup();
    const about = "design/flow.excalidraw.md";
    const told = folderDocText("notes", ["plan.md"], about);
    const a = await t.start(FOLDER_DOC, told, top, "What does it show?", ...NO_EXTRAS, about);
    if (a.kind !== "started") throw new Error(a.reason);
    expect(a.thread.about).toBe(about);
    const b = await t.start(FOLDER_DOC, WHOLE, top, "What's in here?");
    if (b.kind !== "started") throw new Error(b.reason);
    expect(b.thread.about).toBeUndefined();
    // Read back, as a chat started before files were kept reads: the file only on its own.
    const listed = await t.list(FOLDER_DOC, WHOLE);
    expect(listed.find((v) => v.id === a.thread.id)?.about).toBe(about);
    expect(listed.find((v) => v.id === b.thread.id)?.about).toBeUndefined();
    const recent = await t.recent();
    expect(recent.find((r) => r.id === a.thread.id)).toMatchObject({ path: FOLDER_DOC, about });
    expect(recent.find((r) => r.id === b.thread.id)?.about).toBeUndefined();
  });

  it("records no file on a doc's chat", async () => {
    const { t } = await folderSetup();
    const r = await t.start(
      "plan.md",
      DOC,
      { index: 1, path: ["Plan", "Risks"] },
      "Risky?",
      ...NO_EXTRAS,
      "design/flow.excalidraw.md",
    );
    if (r.kind !== "started") throw new Error(r.reason);
    expect(r.thread.about).toBeUndefined();
  });

  it("keeps a decision made in a folder thread for the whole folder", async () => {
    const kept: string[] = [];
    const { t, reply } = await folderSetup({
      committed: {
        keep: () => {
          kept.push("section");
          return Promise.resolve(null);
        },
        keepFor: (dir: string) => {
          kept.push(`folder:${dir}`);
          return Promise.resolve(null);
        },
        drop: () => Promise.resolve(true),
      },
    });
    const r = await t.start(FOLDER_DOC, WHOLE, top, "Use British spelling everywhere.");
    if (r.kind !== "started") throw new Error(r.reason);
    const tool = (
      t as unknown as { tool: (th: string, n: string, args: unknown) => Promise<unknown> }
    ).tool.bind(t);
    await tool(r.thread.id, "anur_propose_finding", {
      claim: "Docs use British spelling.",
      source: "style.md",
    });
    await reply(r.thread.id, "Proposed.");
    const view = (await t.list(FOLDER_DOC, WHOLE)).find((x) => x.id === r.thread.id);
    const f = (view?.items ?? []).find((i) => i.kind === "finding");
    if (f?.kind !== "finding") throw new Error("no finding");
    await t.decideFinding(r.thread.id, { id: f.id, status: "kept", claim: null });
    await t.settled();
    expect(kept).toEqual(["folder:"]);
  });
});

describe("landingNote (30.38)", () => {
  it("says an edit landed when it did, and waits when it waits", () => {
    expect(landingNote(true)).toMatch(/land in the doc as you make them/);
    expect(landingNote(true)).toMatch(/never that an edit is ready/);
    expect(landingNote(false)).toMatch(/wait as proposals/);
  });
});

describe("marks an agent sets from the person's terminal", () => {
  const text = "# Plan\n\n## Risks\n\nx\n\n## Pricing\n\ny\n";

  it("sets many sections' status, owner and priority together, at the end of their headings", async () => {
    const { threads: t, folder } = await setup();
    await writeFile(path.join(folder, "plan.md"), text);
    const at = await t.marksOf("plan.md", text, [
      { section: "Risks", status: "in_progress", owner: "Sam", priority: "high" },
      { section: "Plan > Pricing", owner: "sam", priority: "one-thing" },
      { section: "Nowhere", status: "done" },
      // The title has no marks.
      { section: "Plan", status: "done" },
    ]);
    expect(at).toEqual([["Plan", "Risks"], ["Plan", "Pricing"], null, null]);
    const now = await readFile(path.join(folder, "plan.md"), "utf8");
    // Sam, added by the first row, is the same person in the second.
    expect(now).toBe("# Plan\n\n## Risks ◐ @Sam ⏫\n\nx\n\n## Pricing @Sam 🔺\n\ny\n");
    const outline = await t.outlineOf("plan.md", now);
    expect(outline).toContain("- Risks [");
    expect(outline).toContain("in_progress, owner: Sam, priority: high]");
    expect(outline).toContain("owner: Sam, priority: one-thing]");
  });

  it("rolls a parent task up when an agent marks the tasks under it (38.16)", async () => {
    const { threads: t, folder } = await setup();
    const doc = "# Plan\n\n## Hire ◌\n\n### Post ◌\n\n### Ask Sam ◌\n";
    const file = path.join(folder, "plan.md");
    await writeFile(file, doc);
    await t.marksOf("plan.md", doc, [{ section: "Post", status: "done" }]);
    expect(await readFile(file, "utf8")).toContain("## Hire ◐");
    await t.marksOf("plan.md", await readFile(file, "utf8"), [
      { section: "Ask Sam", status: "done" },
    ]);
    expect(await readFile(file, "utf8")).toBe(
      "# Plan\n\n## Hire ✅\n\n### Post ✅\n\n### Ask Sam ✅\n",
    );
  });

  it("leaves a mark that's left out, and clears one given as null", async () => {
    const { threads: t, folder } = await setup();
    const file = path.join(folder, "plan.md");
    await writeFile(file, text);
    await t.marksOf("plan.md", text, [{ section: "Risks", status: "done", priority: "low" }]);
    await t.marksOf("plan.md", await readFile(file, "utf8"), [
      { section: "Risks", priority: null },
    ]);
    const outline = await t.outlineOf("plan.md", await readFile(file, "utf8"));
    expect(outline).toContain(", done]");
    expect(outline).not.toContain("priority");
  });
});

describe("an agent links a task to an issue with its marks", () => {
  const text = "# Plan\n\n## Risks ◌\n\nx\n\n## Pricing\n\ny\n";
  const made = "https://linear.app/w/issue/PIC-9/risks";

  it("makes a new issue from a task and links it, and its tracker hears soon", async () => {
    const asked: string[][] = [];
    const written: string[] = [];
    const { threads: t, folder } = await setup({
      newIssue: (_rel, _text, at) => {
        asked.push([...at]);
        return Promise.resolve(made);
      },
      marksWritten: (rel) => written.push(rel),
    });
    await writeFile(path.join(folder, "plan.md"), text);
    const why: (string | null)[] = [];
    const at = await t.marksOf("plan.md", text, [{ section: "Risks", issue: "new" }], why);
    expect(at).toEqual([["Plan", "Risks"]]);
    expect(why[0]).toBe("its new issue is PIC-9");
    expect(asked).toEqual([["Plan", "Risks"]]);
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toContain(
      `## Risks ◌ [PIC-9](${made})`,
    );
    expect(written).toEqual(["plan.md"]);
  });

  it("says why when a box isn't a task, or no tracker can make the issue", async () => {
    const { threads: t, folder } = await setup({
      newIssue: () => Promise.reject(new Error("no task tracker is on in this space.")),
    });
    await writeFile(path.join(folder, "plan.md"), text);
    const why: (string | null)[] = [];
    const at = await t.marksOf(
      "plan.md",
      text,
      [
        { section: "Pricing", issue: "new" },
        { section: "Risks", issue: "new" },
      ],
      why,
    );
    expect(at).toEqual([null, null]);
    expect(why[0]).toContain("only on a task");
    expect(why[1]).toContain("no task tracker is on");
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toBe(text);
  });
});

describe("Owned and private chats", () => {
  const startPrivate = (t: Threads) =>
    t.start(
      "plan.md",
      DOC,
      risks,
      "Just for me",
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

  it("keeps a private chat out of the folder, and puts it back when made public", async () => {
    const { folder, threads: t, reply } = await setup();
    const r = await startPrivate(t);
    if (r.kind !== "started") throw new Error(r.reason);
    expect((await t.setPrivate("plan.md", DOC, r.thread.id, false)).kind).toBe("refused");
    await reply(r.thread.id, "Noted.");
    const inFolder = async () =>
      (await readdir(path.join(folder, ".anur"), { recursive: true })).some((f) =>
        f.includes(r.thread.id),
      );
    expect(r.thread.private).toBe(true);
    expect(await inFolder()).toBe(false);
    expect((await t.list("plan.md", DOC)).map((v) => v.id)).toContain(r.thread.id);
    expect((await t.setPrivate("plan.md", DOC, r.thread.id, false)).kind).toBe("ok");
    expect(await inFolder()).toBe(true);
    const [shown] = await t.list("plan.md", DOC);
    expect(shown?.private).toBeUndefined();
    expect(shown?.items.some((i) => i.kind === "message" && i.text === "Just for me")).toBe(true);
  });

  it("lets only the person who started a chat delete, rename or hide it", async () => {
    const { folder, support, threads: mine } = await setup();
    const r = await mine.start("plan.md", DOC, risks, "Harshit's question");
    if (r.kind !== "started") throw new Error(r.reason);
    await mine.close();
    const versions = new SectionVersions(folder, "dev2");
    threads = new Threads({
      folder,
      device: "dev2",
      appSupport: `${support}-2`,
      hub: fakeHub().hub,
      hookScript: "/x/hook.js",
      node: "/x/node",
      locate: (rel, text) => versions.locate(rel, text),
      // The folder's one doc, for Recent.
      relOf: () => Promise.resolve("plan.md"),
      emit: () => undefined,
      previewsChanged: () => undefined,
      defaultAgent: () => "claude-code",
      people: () => Promise.resolve({ me: "Priyanka", byDevice: new Map([["dev1", "Harshit"]]) }),
    });
    const id = r.thread.id;
    expect(await threads.deleteThread(id)).toEqual({
      kind: "refused",
      reason: "Only Harshit can delete this chat.",
    });
    expect(await threads.rename("plan.md", DOC, id, "Mine now")).toBe(false);
    expect((await threads.setPrivate("plan.md", DOC, id, true)).kind).toBe("refused");
    expect((await threads.list("plan.md", DOC)).map((v) => v.id)).toEqual([id]);
    // Recent's menu says the same: the owner by name, so Rename goes and Delete is greyed.
    await writeFile(path.join(folder, "plan.md"), DOC);
    const [row] = await threads.recent();
    expect(row).toMatchObject({ id, owner: "Harshit", by: "Harshit" });
  });
});
