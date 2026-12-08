import { describe, expect, it } from "vitest";
import { TITLE_ID, type Kept } from "./box-ids.ts";
import type { Thread } from "./saved.ts";
import {
  actionOf,
  explorePrompt,
  findOption,
  keptOf,
  optionsItem,
  viewOf,
  waitsOnOption,
} from "./threads.ts";
import { sharedChat, withThreads, type WithOwnChat } from "./upgrade.ts";

const boxes: Kept[] = [
  { id: TITLE_ID, path: ["Trip"], from: 0 },
  { id: "b1", path: ["Trip", "Where"], from: 7 },
];

const thread = (over: Partial<Thread> = {}): Thread => ({
  id: "t1",
  box: "b1",
  title: "Where to go",
  explores: null,
  lastAt: "2026-12-04T00:00:00.000Z",
  items: [],
  session: null,
  seen: null,
  ...over,
});

describe("the web's threads as the side chat reads them (32.3)", () => {
  it("brings a map kept with the web's own chat up to the shared shapes", () => {
    const was: WithOwnChat = {
      version: 2,
      text: "# Trip\n",
      boxes,
      positions: {},
      ink: [],
      open: null,
      threads: [
        {
          ...thread(),
          items: [
            { kind: "person", text: "Explore: Lisbon", prompt: "You're exploring…" },
            { kind: "agent", text: "Here's how." },
            { kind: "changed", id: "c", boxes: ["Where"], undone: false },
            { kind: "note", text: "Stopped", error: false },
            { kind: "note", text: "It broke", error: true },
            {
              kind: "options",
              id: "set",
              box: "b1",
              choice: "Where to stay",
              within: null,
              options: [{ id: "o1", title: "Alfama", text: "Old town" }],
              added: ["o1"],
              explored: [],
              skipped: [],
            },
          ],
        },
      ],
    };
    const [t] = sharedChat(was).threads;
    expect(t?.items.map((i) => i.kind)).toEqual(["message", "message", "error", "options"]);
    const [person] = t?.items ?? [];
    expect(person).toMatchObject({ role: "person", text: "Explore: Lisbon" });
    // What was sent, kept for the agent's history, not shown.
    expect(t?.sent?.[person?.kind === "message" ? person.turn : ""]).toBe("You're exploring…");
    expect(t?.items[3]).toMatchObject({ heading: "Where to stay", added: ["o1"], several: true });
  });

  it("upgrades the first demo's one chat too", () => {
    const saved = withThreads(
      {
        text: "# Trip\n",
        boxes,
        positions: {},
        ink: [],
        chat: [{ kind: "person", text: "Somewhere warm" }],
        session: null,
        seen: null,
      },
      "2026-12-04T00:00:00.000Z",
    );
    expect(saved.version).toBe(3);
    expect(saved.threads[0]?.items[0]).toMatchObject({ kind: "message", role: "person" });
  });

  it("is a ThreadView on its box, with the mode and model it runs in", () => {
    const v = viewOf(thread({ plans: true }), boxes, { id: "u", since: 5 }, [], false);
    expect(v).toMatchObject({
      id: "t1",
      section: "b1",
      path: ["Trip", "Where"],
      busy: true,
      busySince: 5,
      plans: true,
      purpose: null,
      action: null,
      agent: "claude-code",
    });
  });

  it("finds an option, and holds an explore's map changes until it's kept", () => {
    const set = optionsItem("u1", null, null, [
      { title: "Alfama", text: "Old town", why: "Hills" },
      { title: "Belém", text: "By the river", why: "Flat" },
    ]);
    const offered = thread({ items: [set] });
    const id = set.options[0]?.id ?? "";
    const exploring = thread({ id: "t2", explores: { thread: "t1", option: id } });
    expect(findOption([offered], id)?.option.title).toBe("Alfama");
    expect(waitsOnOption([offered, exploring], exploring)).toBe(true);
    const kept = thread({ items: [{ ...set, added: [id] }] });
    expect(waitsOnOption([kept, exploring], exploring)).toBe(false);
    const prompt = explorePrompt([offered], id, null) ?? "";
    expect(prompt).toContain("Alfama");
    expect(prompt).not.toContain("Belém");
  });
});

describe("a run's state, as the Mac shows it (31.6)", () => {
  const run = (over: Partial<Thread>) => thread({ purpose: "build", ...over });
  it("says it's running, on its latest step, or that it needs you", () => {
    const t = run({
      items: [
        {
          kind: "tool",
          turn: "u",
          toolUse: "s",
          title: "mcp__claude_ai_Gmail__send_email",
          status: "in_progress",
        },
      ],
    });
    expect(actionOf(t, "u", false)).toMatchObject({
      state: "running",
      detail: "Gmail: send email",
    });
    expect(actionOf(t, "u", true).state).toBe("needs");
  });

  it("follows the report of its last turn only", () => {
    const outcome = { turn: "u2", kind: "needs_you" as const, note: "", send: "the draft" };
    expect(
      actionOf(run({ outcome, ended: { turn: "u2", how: "done" } }), null, false),
    ).toMatchObject({ state: "needs", outcome: { send: "the draft" } });
    expect(actionOf(run({ outcome, ended: { turn: "u3", how: "done" } }), null, false).state).toBe(
      "done",
    );
  });

  it("is over once it reports, while the agent still writes its closing reply", () => {
    const outcome = { turn: "u2", kind: "done" as const, note: "", send: null };
    expect(actionOf(run({ outcome }), "u2", false).state).toBe("done");
    // A report from an earlier turn doesn't end this one.
    expect(actionOf(run({ outcome }), "u3", false).state).toBe("running");
    // Asking the person's leave still waits on them.
    expect(actionOf(run({ outcome }), "u2", true).state).toBe("needs");
  });

  it("is stopped or failed as its turn ended, with no report", () => {
    expect(actionOf(run({ ended: { turn: "u", how: "stopped" } }), null, false).state).toBe(
      "stopped",
    );
    expect(
      actionOf(
        run({
          items: [{ kind: "error", turn: "u", text: "No Gmail" }],
          ended: { turn: "u", how: "error" },
        }),
        null,
        false,
      ),
    ).toMatchObject({ state: "failed", detail: "No Gmail" });
  });
});

describe("a permission prompt on the page (32.6)", () => {
  it("says who an email goes to before it's allowed", async () => {
    const { askedFor } = await import("./session.ts");
    expect(
      askedFor("mcp__claude_ai_Gmail__send_message", {
        to: ["a@example.com"],
        subject: "Party",
        body: "Hi",
      }),
    ).toBe("Use Gmail: send message? to: a@example.com · subject: Party");
    expect(askedFor("Bash", { command: "ls", description: "List files" })).toBe("Run List files?");
  });
});

describe("a page closed mid-turn", () => {
  it("reads that turn as stopped when the map opens again", async () => {
    const { settled } = await import("./session.ts");
    const t = settled({
      id: "t",
      box: "b",
      title: "Run",
      explores: null,
      lastAt: "",
      purpose: "build",
      ended: { turn: "u1", how: "done" },
      items: [
        { kind: "message", turn: "u2", role: "person", text: "Send it" },
        { kind: "tool", turn: "u2", toolUse: "s", title: "Gmail", status: "in_progress" },
      ],
      session: null,
      seen: null,
    });
    expect(t.ended).toEqual({ turn: "u2", how: "stopped" });
    expect(t.items[1]).toMatchObject({ status: "failed" });
  });
});

describe("the Ask box's menus (32.5)", () => {
  const agent = {
    id: "claude-code",
    name: "Claude Code",
    state: "ready" as const,
    install: "https://claude.com/claude-code",
    mode: "auto" as const,
    models: [
      {
        value: "default",
        name: "Default (recommended)",
        description: "Opus 5.5",
        efforts: ["low", "medium", "xhigh"],
      },
      { value: "opus", name: "Opus 5.5", description: "Complex tasks" },
    ],
  };
  it("names Claude Code's own models, and falls back to its default for one it dropped", async () => {
    const { choicesOf } = await import("./session.ts");
    const [model] = choicesOf({ mode: "default", model: "haiku" }, agent);
    expect(model?.choices.map((c) => c.name)).toEqual(["Default (recommended)", "Opus 5.5"]);
    expect(model?.current).toBe("default");
  });
  it("offers the model's own effort levels, and none for a model without", async () => {
    const { choicesOf } = await import("./session.ts");
    const withEffort = choicesOf({ mode: "default", model: null, effort: "xhigh" }, agent);
    expect(withEffort.map((o) => o.id)).toEqual(["model", "effort", "mode"]);
    const effort = withEffort[1];
    expect(effort?.current).toBe("xhigh");
    expect(effort?.choices.map((c) => c.name)).toEqual([
      "Default effort",
      "Low",
      "Medium",
      "Xhigh",
    ]);
    const without = choicesOf({ mode: "default", model: "opus", effort: "xhigh" }, agent);
    expect(without.map((o) => o.id)).toEqual(["model", "mode"]);
  });
  it("keeps the short list for an older Anur Connect that names none", async () => {
    const { choicesOf } = await import("./session.ts");
    const [model] = choicesOf({ mode: "default", model: null }, null);
    expect(model?.choices.map((c) => c.value)).toEqual(["default", "opus", "sonnet", "haiku"]);
  });
});

describe("options shown while their call is written", () => {
  it("keep each option's id and the picks made, an option the same by title", () => {
    const early = {
      ...optionsItem("t1", "Host", null, [{ title: "Fly", text: "On Fly.", why: "" }]),
    };
    const fly = early.options[0]?.id ?? "";
    const picked = { ...early, added: [fly] };
    const more = keptOf(picked, [
      { title: "Fly", text: "On Fly." },
      { title: "Render", text: "On Render." },
    ]);
    expect(more.options?.map((o) => o.id)[0]).toBe(fly);
    expect(more.options?.[1]?.id).not.toBe(fly);
    expect(more.added).toEqual([fly]);
    // Rewritten under it, it's another option: a new id.
    expect(keptOf(picked, [{ title: "Fly.io", text: "On Fly." }]).options?.[0]?.id).not.toBe(fly);
    expect(keptOf(undefined, [{ title: "Fly", text: "x" }])).toEqual({});
  });
});
