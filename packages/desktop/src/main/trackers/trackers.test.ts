import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { FeedPlugin, TaskTracker, TrackerIssue, TrackerStatus } from "@anur/core";
import { writeIssueMarks } from "../folder/heading-marks.ts";
import { Trackers, linkedHeadings, statusAt, type Home } from "./trackers.ts";
import { readLinked } from "./read-linked.ts";

const url = (id: string) => `https://linear.app/w/issue/${id}/x`;
const issue = (id: string, status: TrackerStatus): TrackerIssue => ({
  id,
  url: url(id),
  title: id,
  state: status,
  status,
  assignee: null,
  updatedAt: "2026-12-09T10:00:00.000Z",
});

/** A tracker that answers from `has`, and counts what it is asked. */
function tracker(has: Record<string, TrackerStatus>) {
  const calls = { read: 0, set: [] as string[] };
  let refuse: string | null = null;
  let hold: Promise<void> | null = null;
  const t: TaskTracker = {
    owns: (u) => u.startsWith("https://linear.app/"),
    state: () =>
      Promise.resolve({
        ready: true,
        connected: true,
        places: [{ id: "t1", key: "PIC", name: "Picubed" }],
      }),
    connect: () => t.state(),
    disconnect: () => Promise.resolve(),
    create: (title) => {
      has["PIC-9"] = "pending";
      return Promise.resolve({ ...issue("PIC-9", "pending"), title });
    },
    read: (ids) => {
      calls.read++;
      return Promise.resolve(ids.flatMap((id) => (has[id] ? [issue(id, has[id])] : [])));
    },
    setStatus: async (id, status) => {
      calls.set.push(`${id}:${status}`);
      if (hold) await hold;
      if (refuse) throw new Error(refuse);
      has[id] = status;
    },
  };
  return {
    t,
    calls,
    refuseWith: (why: string | null) => {
      refuse = why;
    },
    holdUntil: (p: Promise<void> | null) => {
      hold = p;
    },
  };
}

function folderWith(
  docs: Record<string, string>,
  t: TaskTracker | null,
  told?: (text: string) => void,
) {
  const folder = mkdtempSync(path.join(tmpdir(), "anur-trackers-"));
  for (const [rel, text] of Object.entries(docs)) writeFileSync(path.join(folder, rel), text);
  let clock = 1_000_000;
  let changed = 0;
  let home: Home | null = null;
  const people: string[] = [];
  const plugin = {
    id: "linear",
    name: "Linear",
    tracker: { name: "Linear", icon: "linear", place: "team" },
  } as FeedPlugin;
  const trackers = new Trackers({
    running: () => (t ? [{ plugin, tracker: t }] : []),
    docs: () => Object.keys(docs),
    read: readLinked,
    write: async (f, rel, marks) => (await writeIssueMarks(f, rel, marks)).text !== null,
    changed: () => {
      changed++;
    },
    now: () => clock,
    home: () => home,
    setHome: (_f, _p, h) => {
      home = h;
      return Promise.resolve();
    },
    ownerKey: (_f, p) => Promise.resolve(p.name),
    ownerPerson: (_f, key) => Promise.resolve({ name: key, email: null }),
    told: (_f, text) => told?.(text),
    addPeople: (_f, names) => {
      people.push(...names);
      return Promise.resolve();
    },
  });
  return {
    folder,
    trackers,
    text: (rel: string) => readFileSync(path.join(folder, rel), "utf8"),
    changed: () => changed,
    later: (ms: number) => (clock += ms),
    home: () => home,
    people,
  };
}

describe("a doc's headings linked to issues", () => {
  it("finds each with what its marks say and its name", () => {
    const text = `# Plan\n\n## Logos ✅ @Duy_Tran ⏫ [PIC-1](${url("PIC-1")})\n\n## Copy [PIC-2](${url("PIC-2")})\n\n## Loose\n`;
    expect(linkedHeadings(text, "plan.md")).toEqual([
      {
        url: url("PIC-1"),
        status: "done",
        owner: "Duy Tran",
        priority: "high",
        due: null,
        title: "Logos",
        parent: null,
      },
      {
        url: url("PIC-2"),
        status: null,
        owner: null,
        priority: null,
        due: null,
        title: "Copy",
        parent: null,
      },
    ]);
    expect(linkedHeadings("# Plan\n\n## Logos ✅\n", "plan.md")).toEqual([]);
  });
});

describe("a linked heading takes its issue's status", () => {
  it("writes a status that differs into the heading, in every doc of the folder", async () => {
    const { t } = tracker({ "PIC-1": "done", "PIC-2": "in_progress" });
    const f = folderWith(
      {
        "plan.md": `# Plan\n\n## Logos [PIC-1](${url("PIC-1")})\n\nText.\n`,
        "other.md": `# Other\n\n## Copy ✅ @duy [PIC-2](${url("PIC-2")})\n`,
        "plain.md": "# Plain\n\n## Nothing linked\n",
      },
      t,
    );
    await f.trackers.sync(f.folder);
    expect(f.text("plan.md")).toBe(`# Plan\n\n## Logos ✅ [PIC-1](${url("PIC-1")})\n\nText.\n`);
    expect(f.text("other.md")).toBe(`# Other\n\n## Copy 🚧 @duy [PIC-2](${url("PIC-2")})\n`);
    expect(f.text("plain.md")).toBe("# Plain\n\n## Nothing linked\n");
    expect(f.changed()).toBe(1);
  });

  it("writes every heading of a doc that links the issue, each at its own place", async () => {
    const { t } = tracker({ "PIC-1": "done", "PIC-2": "blocked" });
    const f = folderWith(
      {
        "plan.md": `# Plan\n\n## One [PIC-1](${url("PIC-1")})\n\n## Two 🚧 [PIC-2](${url("PIC-2")})\n\n### Again [PIC-1](${url("PIC-1")})\n`,
      },
      t,
    );
    await f.trackers.sync(f.folder);
    expect(f.text("plan.md")).toBe(
      `# Plan\n\n## One ✅ [PIC-1](${url("PIC-1")})\n\n## Two ⛔ [PIC-2](${url("PIC-2")})\n\n### Again ✅ [PIC-1](${url("PIC-1")})\n`,
    );
  });

  it("leaves a heading alone when it already says so, or its issue is gone", async () => {
    const { t } = tracker({ "PIC-1": "done" });
    const text = `# Plan\n\n## Logos ✅ [PIC-1](${url("PIC-1")})\n\n## Gone 🚧 [PIC-5](${url("PIC-5")})\n`;
    const f = folderWith({ "plan.md": text }, t);
    await f.trackers.sync(f.folder);
    expect(f.text("plan.md")).toBe(text);
    const view = await f.trackers.view(f.folder, [url("PIC-1"), url("PIC-5")]);
    expect(view.links).toMatchObject([
      { url: url("PIC-1"), read: true, issue: { status: "done" } },
      { url: url("PIC-5"), read: true, issue: null },
    ]);
  });

  it("reads again only after the quiet gap, unless asked to", async () => {
    const { t, calls } = tracker({ "PIC-1": "done" });
    const f = folderWith({ "plan.md": `# Plan\n\n## Logos [PIC-1](${url("PIC-1")})\n` }, t);
    await f.trackers.sync(f.folder);
    await f.trackers.sync(f.folder);
    expect(calls.read).toBe(1);
    await f.trackers.sync(f.folder, true);
    expect(calls.read).toBe(2);
    f.later(21_000);
    await f.trackers.sync(f.folder);
    expect(calls.read).toBe(3);
  });

  it("reads again at once when a tracker that can watch says an issue changed, and stops on close", async () => {
    const has: Record<string, TrackerStatus> = { "PIC-1": "pending" };
    const { t, calls } = tracker(has);
    let heard: (() => void) | null = null;
    let stopped = 0;
    t.watch = (changed) => {
      heard = changed;
      return () => {
        stopped++;
      };
    };
    const f = folderWith({ "plan.md": `# Plan\n\n## Logos [PIC-1](${url("PIC-1")})\n` }, t);
    await f.trackers.sync(f.folder);
    await f.trackers.sync(f.folder, true);
    has["PIC-1"] = "done";
    // Within the quiet gap: only the tracker's word reads it again.
    (heard as (() => void) | null)?.();
    await f.trackers.sync(f.folder);
    expect(calls.read).toBe(3);
    expect(f.text("plan.md")).toBe(`# Plan\n\n## Logos ✅ [PIC-1](${url("PIC-1")})\n`);
    f.trackers.forget(f.folder);
    expect(stopped).toBe(1);
  });

  it("leaves headings alone when the tracker's read fails, rather than writing what it said before", async () => {
    const has: Record<string, TrackerStatus> = { "PIC-1": "in_progress" };
    const { t } = tracker(has);
    const f = folderWith({ "plan.md": `# Plan\n\n## Logos [PIC-1](${url("PIC-1")})\n` }, t);
    await f.trackers.sync(f.folder);
    expect(f.text("plan.md")).toBe(`# Plan\n\n## Logos 🚧 [PIC-1](${url("PIC-1")})\n`);
    // A second heading links it, and then the tracker can't be read.
    writeFileSync(
      path.join(f.folder, "plan.md"),
      `# Plan\n\n## Logos 🚧 [PIC-1](${url("PIC-1")})\n\n## Copy [PIC-1](${url("PIC-1")})\n`,
    );
    t.read = () => Promise.reject(new Error("Linear didn't answer."));
    await f.trackers.sync(f.folder, true);
    expect(f.text("plan.md")).toBe(
      `# Plan\n\n## Logos 🚧 [PIC-1](${url("PIC-1")})\n\n## Copy [PIC-1](${url("PIC-1")})\n`,
    );
  });

  it("does nothing in a folder with no tracker on", async () => {
    const text = `# Plan\n\n## Logos [PIC-1](${url("PIC-1")})\n`;
    const f = folderWith({ "plan.md": text }, null);
    await f.trackers.sync(f.folder);
    expect(f.text("plan.md")).toBe(text);
    expect(await f.trackers.view(f.folder, [url("PIC-1")])).toEqual({ trackers: [], links: [] });
  });
});

describe("a status set on the map", () => {
  it("goes to the issue, and the tracker's older answer doesn't undo it", async () => {
    const has: Record<string, TrackerStatus> = { "PIC-1": "pending" };
    const { t, calls, holdUntil } = tracker(has);
    const text = `# Plan\n\n## Logos ✅ [PIC-1](${url("PIC-1")})\n`;
    const f = folderWith({ "plan.md": text }, t);
    let land: () => void = () => undefined;
    holdUntil(
      new Promise<void>((r) => {
        land = r;
      }),
    );
    const sent = f.trackers.setStatus(f.folder, url("PIC-1"), "done");
    // A read while the change is on its way still says Todo: the heading keeps Done.
    await f.trackers.sync(f.folder, true);
    expect(f.text("plan.md")).toBe(text);
    land();
    await sent;
    expect(calls.set).toEqual(["PIC-1:done"]);
    await f.trackers.sync(f.folder, true);
    expect(f.text("plan.md")).toBe(text);
    expect((await f.trackers.view(f.folder, [url("PIC-1")])).links[0]?.issue?.status).toBe("done");
  });

  it("says why when the tracker refuses, and the heading goes back to the issue's status", async () => {
    const { t, refuseWith } = tracker({ "PIC-1": "pending" });
    const f = folderWith({ "plan.md": `# Plan\n\n## Logos ⛔ [PIC-1](${url("PIC-1")})\n` }, t);
    refuseWith("This issue's team has no Blocked state in Linear.");
    await expect(f.trackers.setStatus(f.folder, url("PIC-1"), "blocked")).rejects.toThrow(
      "no Blocked state",
    );
    await f.trackers.sync(f.folder);
    expect(f.text("plan.md")).toBe(`# Plan\n\n## Logos ◌ [PIC-1](${url("PIC-1")})\n`);
  });

  it("refuses an address no tracker that's on owns", async () => {
    const { t } = tracker({});
    const f = folderWith({}, t);
    await expect(
      f.trackers.setStatus(f.folder, "https://acme.atlassian.net/browse/OPS-1", "done"),
    ).rejects.toThrow("No tracker");
  });
});

describe("what a map is told", () => {
  it("names the folder's trackers, and reads a link made a moment ago", async () => {
    const { t } = tracker({});
    const f = folderWith({}, t);
    const made = await f.trackers.create(f.folder, "linear", "Pilot list", "t1");
    const view = await f.trackers.view(f.folder, [made.url, "https://example.com/browse/OPS-1"]);
    expect(view.trackers).toMatchObject([
      { plugin: "linear", name: "Linear", icon: "linear", place: "team", connected: true },
    ]);
    expect(view.links).toMatchObject([{ url: made.url, plugin: "linear", read: true }]);
  });
});

describe("the space's team", () => {
  it("keeps the team picked, says who picked it, and brings its people into the space", async () => {
    const { t } = tracker({});
    t.state = () =>
      Promise.resolve({
        ready: true,
        connected: true,
        places: [
          { id: "t1", key: "PIC", name: "Picubed" },
          { id: "t2", key: "GRO", name: "Growth" },
        ],
      });
    t.members = (place) =>
      Promise.resolve(place === "t1" ? [{ name: "Duy Tran", email: "duy@x.test" }] : []);
    const f = folderWith(
      {
        "plan.md": `# Plan\n\n## Logos [PIC-1](${url("PIC-1")})\n\n## Copy [PIC-2](${url("PIC-2")})\n`,
      },
      t,
    );
    await f.trackers.setHome(f.folder, "linear", "t1", "Harshit");
    expect(f.home()).toEqual({ id: "t1", name: "Picubed", by: "Harshit" });
    expect(f.people).toEqual(["Duy Tran"]);
    await f.trackers.sync(f.folder);
    const view = await f.trackers.view(f.folder, []);
    expect(view.trackers[0]).toMatchObject({ home: { id: "t1" }, linked: 2 });
  });

  it("refuses a team this person can't see, and leaves the space's as it was", async () => {
    const { t } = tracker({});
    const f = folderWith({}, t);
    await expect(f.trackers.setHome(f.folder, "linear", "nope", "Harshit")).rejects.toThrow(
      "isn't one you can see",
    );
    expect(f.home()).toBeNull();
  });

  it("takes a person's only team on connect, but never replaces one the space has", async () => {
    const { t } = tracker({});
    const f = folderWith({}, t);
    await f.trackers.connect(f.folder, "linear", "Harshit");
    expect(f.home()).toEqual({ id: "t1", name: "Picubed", by: "Harshit" });
    t.state = () =>
      Promise.resolve({
        ready: true,
        connected: true,
        places: [{ id: "t9", key: "OTH", name: "Other" }],
      });
    await f.trackers.connect(f.folder, "linear", "Duy");
    expect(f.home()).toEqual({ id: "t1", name: "Picubed", by: "Harshit" });
  });
});

describe("owner, priority, due date and name, both ways", () => {
  function withFields(has: Record<string, TrackerStatus>) {
    const made = tracker(has);
    const extra: Record<string, Partial<TrackerIssue>> = {};
    const updates: { id: string; patch: unknown }[] = [];
    const read = made.t.read.bind(made.t);
    made.t.read = async (ids) =>
      (await read(ids)).map((i) => ({
        owner: null,
        priority: null,
        due: null,
        ...i,
        ...extra[i.id],
      }));
    made.t.update = (id, patch) => {
      updates.push({ id, patch });
      extra[id] = {
        ...extra[id],
        ...(patch.owner !== undefined
          ? { owner: patch.owner, assignee: patch.owner?.name ?? null }
          : {}),
        ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
        ...(patch.due !== undefined ? { due: patch.due } : {}),
        ...(patch.title ? { title: patch.title } : {}),
      };
      if (patch.status) has[id] = patch.status;
      return Promise.resolve();
    };
    return { ...made, extra, updates };
  }

  it("brings the issue's assignee, priority and due date into the heading", async () => {
    const { t, extra } = withFields({ "PIC-1": "in_progress" });
    extra["PIC-1"] = {
      owner: { name: "Duy Tran", email: null },
      priority: "urgent",
      due: "2026-12-12",
    };
    const f = folderWith({ "plan.md": `# Plan\n\n## Logos [PIC-1](${url("PIC-1")})\n` }, t);
    await f.trackers.sync(f.folder);
    expect(f.text("plan.md")).toBe(
      `# Plan\n\n## Logos 🚧 @Duy_Tran 🔺 [PIC-1](${url("PIC-1")}) 📅 2026-12-12\n`,
    );
  });

  it("sends an owner, priority and rename set on the map, and keeps them", async () => {
    const { t, updates } = withFields({ "PIC-1": "pending" });
    const f = folderWith({ "plan.md": `# Plan\n\n## Logos ◌ [PIC-1](${url("PIC-1")})\n` }, t);
    await f.trackers.sync(f.folder);
    writeFileSync(
      path.join(f.folder, "plan.md"),
      `# Plan\n\n## Brand logos ◌ @Duy_Tran ⏫ [PIC-1](${url("PIC-1")})\n`,
    );
    await f.trackers.sync(f.folder, true);
    expect(updates).toEqual([
      {
        id: "PIC-1",
        patch: { title: "Brand logos", owner: { name: "Duy Tran", email: null }, priority: "high" },
      },
    ]);
    expect(f.text("plan.md")).toBe(
      `# Plan\n\n## Brand logos ◌ @Duy_Tran ⏫ [PIC-1](${url("PIC-1")})\n`,
    );
    // Nothing more goes over once both agree.
    await f.trackers.sync(f.folder, true);
    expect(updates).toHaveLength(1);
  });

  it("puts the issue's own back and says so when the tracker refuses", async () => {
    const { t } = withFields({ "PIC-1": "pending" });
    const told: string[] = [];
    t.update = () => Promise.reject(new Error("Sam isn't in this issue's team in Linear."));
    const f = folderWith({ "plan.md": `# Plan\n\n## Logos ◌ [PIC-1](${url("PIC-1")})\n` }, t, (x) =>
      told.push(x),
    );
    await f.trackers.sync(f.folder);
    writeFileSync(
      path.join(f.folder, "plan.md"),
      `# Plan\n\n## Logos ◌ @Sam [PIC-1](${url("PIC-1")})\n`,
    );
    await f.trackers.sync(f.folder, true);
    expect(f.text("plan.md")).toBe(`# Plan\n\n## Logos ◌ [PIC-1](${url("PIC-1")})\n`);
    expect(told[0]).toContain("isn't in this issue's team");
  });

  it("never renames an issue linked from headings with different names, and takes each field from whichever heading has it", async () => {
    const { t, updates } = withFields({ "PIC-1": "pending" });
    const f = folderWith(
      {
        "plan.md": `# Plan\n\n## Logos ◌ @Duy_Tran [PIC-1](${url("PIC-1")})\n`,
        "other.md": `# Other\n\n## Brand pass ◌ [PIC-1](${url("PIC-1")})\n`,
      },
      t,
    );
    await f.trackers.sync(f.folder);
    await f.trackers.sync(f.folder, true);
    expect(updates).toEqual([{ id: "PIC-1", patch: { owner: { name: "Duy Tran", email: null } } }]);
  });

  it("never clears an issue's owner or priority when a bare heading is linked to it", async () => {
    const { t, updates } = withFields({ "PIC-1": "pending" });
    const f = folderWith(
      { "plan.md": `# Plan\n\n## Logos ◌ @Duy_Tran ⏫ [PIC-1](${url("PIC-1")})\n` },
      t,
    );
    await f.trackers.sync(f.folder);
    expect(updates).toHaveLength(1);
    writeFileSync(
      path.join(f.folder, "plan.md"),
      `# Plan\n\n## Logos ◌ @Duy_Tran ⏫ [PIC-1](${url("PIC-1")})\n\n## Copy ◌ [PIC-1](${url("PIC-1")})\n`,
    );
    await f.trackers.sync(f.folder, true);
    expect(updates).toHaveLength(1);
    expect(f.text("plan.md")).toBe(
      `# Plan\n\n## Logos ◌ @Duy_Tran ⏫ [PIC-1](${url("PIC-1")})\n\n## Copy ◌ @Duy_Tran ⏫ [PIC-1](${url("PIC-1")})\n`,
    );
  });
});

describe("a team renamed in the tracker", () => {
  it("is renamed in the space's settings, by its ID, keeping who picked it", async () => {
    const { t } = tracker({});
    const f = folderWith({}, t);
    await f.trackers.setHome(f.folder, "linear", "t1", "Harshit");
    t.state = () =>
      Promise.resolve({
        ready: true,
        connected: true,
        places: [{ id: "t1", key: "PIC", name: "Anur" }],
      });
    f.later(120_000);
    const view = await f.trackers.view(f.folder, []);
    expect(view.trackers[0]?.home).toEqual({ id: "t1", name: "Anur", by: "Harshit" });
    expect(f.home()).toEqual({ id: "t1", name: "Anur", by: "Harshit" });
  });
});

describe("tasks under tasks become issues under issues", () => {
  function nesting(has: Record<string, TrackerStatus>) {
    const made = tracker(has);
    const parents: Record<string, string | null> = {};
    const updates: { id: string; patch: unknown }[] = [];
    const read = made.t.read.bind(made.t);
    made.t.read = async (ids) =>
      (await read(ids)).map((i) => ({
        ...i,
        owner: null,
        priority: null,
        due: null,
        parent: parents[i.id] ?? null,
      }));
    made.t.update = (id, patch) => {
      updates.push({ id, patch });
      if (patch.parent !== undefined) parents[id] = patch.parent;
      return Promise.resolve();
    };
    return { ...made, parents, updates };
  }

  it("puts a child made first under its parent once the parent has an issue", async () => {
    const { t, updates } = nesting({ "PIC-2": "pending", "PIC-1": "pending" });
    const f = folderWith(
      { "plan.md": `# Plan\n\n## Launch ◌\n\n### Book the truck ◌ [PIC-2](${url("PIC-2")})\n` },
      t,
    );
    await f.trackers.sync(f.folder);
    expect(updates).toEqual([]);
    writeFileSync(
      path.join(f.folder, "plan.md"),
      `# Plan\n\n## Launch ◌ [PIC-1](${url("PIC-1")})\n\n### Book the truck ◌ [PIC-2](${url("PIC-2")})\n`,
    );
    await f.trackers.sync(f.folder, true);
    expect(updates).toEqual([{ id: "PIC-2", patch: { parent: "PIC-1" } }]);
  });

  it("moves an issue when its box moves to another task, and out when it leaves every task", async () => {
    const { t, updates } = nesting({ "PIC-1": "pending", "PIC-2": "pending", "PIC-3": "pending" });
    const doc = (a: string, b: string) =>
      `# Plan\n\n## A ◌ [PIC-1](${url("PIC-1")})\n\n${a}\n\n## B ◌ [PIC-3](${url("PIC-3")})\n\n${b}\n\n## Loose ◌\n`;
    const truck = `### Truck ◌ [PIC-2](${url("PIC-2")})`;
    const f = folderWith({ "plan.md": doc(truck, "") }, t);
    await f.trackers.sync(f.folder);
    writeFileSync(path.join(f.folder, "plan.md"), doc("", truck));
    await f.trackers.sync(f.folder, true);
    writeFileSync(
      path.join(f.folder, "plan.md"),
      `# Plan\n\n## A ◌ [PIC-1](${url("PIC-1")})\n\n## B ◌ [PIC-3](${url("PIC-3")})\n\n## Truck ◌ [PIC-2](${url("PIC-2")})\n`,
    );
    await f.trackers.sync(f.folder, true);
    expect(updates.filter((u) => u.id === "PIC-2")).toEqual([
      { id: "PIC-2", patch: { parent: "PIC-1" } },
      { id: "PIC-2", patch: { parent: "PIC-3" } },
      { id: "PIC-2", patch: { parent: null } },
    ]);
  });

  it("leaves a sub-issue made in the tracker alone, and doesn't try again after a refusal", async () => {
    const { t, parents, updates } = nesting({
      "PIC-1": "pending",
      "PIC-2": "pending",
      "PIC-5": "pending",
    });
    parents["PIC-5"] = "PIC-9";
    const told: string[] = [];
    const f = folderWith(
      {
        "plan.md": `# Plan\n\n## A ◌ [PIC-1](${url("PIC-1")})\n\n### B ◌ [PIC-2](${url("PIC-2")})\n\n## C ◌ [PIC-5](${url("PIC-5")})\n`,
      },
      t,
      (x) => told.push(x),
    );
    t.update = () => Promise.reject(new Error("A sub-task can't have sub-tasks."));
    await f.trackers.sync(f.folder);
    await f.trackers.sync(f.folder, true);
    expect(told).toHaveLength(1);
    expect(updates).toEqual([]);
    expect(parents["PIC-5"]).toBe("PIC-9");
  });
});

describe("a new issue made from a box", () => {
  const doc = "# Plan\n\n## Launch 🚧\n\n### Set up cal.com ✅\n\n## Ideas\n";
  it("starts with the box's status, so the sync doesn't take the team's default back", () => {
    expect(statusAt(doc, "Plan.md", ["Plan", "Launch"])).toBe("in_progress");
    expect(statusAt(doc, "Plan.md", ["Plan", "Launch", "Set up cal.com"])).toBe("done");
  });
  it("has none to give for a box without a status, or one that isn't there", () => {
    expect(statusAt(doc, "Plan.md", ["Plan", "Ideas"])).toBeNull();
    expect(statusAt(doc, "Plan.md", ["Plan", "Gone"])).toBeNull();
  });
});

describe("a new issue made from a box, with a tracker that starts it in its own default", () => {
  // This tracker makes every issue To do, whatever the box says: a team with no state for it, or a tracker that doesn't take a status on create.
  const made = async (sign: string, refuse?: string) => {
    const tr = tracker({});
    const told: string[] = [];
    const f = folderWith({ "plan.md": `# Plan\n\n## Set up cal.com ${sign}\n` }, tr.t, (x) =>
      told.push(x),
    );
    await f.trackers.create(f.folder, "linear", "Set up cal.com", "t1");
    writeFileSync(
      path.join(f.folder, "plan.md"),
      `# Plan\n\n## Set up cal.com ${sign} [PIC-9](${url("PIC-9")})\n`,
    );
    if (refuse) tr.refuseWith(refuse);
    await f.trackers.sync(f.folder, true);
    return { ...f, calls: tr.calls, told };
  };

  it("sends the box's status on the first sync, instead of taking the tracker's", async () => {
    const f = await made("🚧");
    expect(f.calls.set).toEqual(["PIC-9:in_progress"]);
    expect(f.text("plan.md")).toContain("## Set up cal.com 🚧");
  });

  it("says why when the tracker refuses it, and the box takes the issue's own", async () => {
    const f = await made("⛔", "This issue's team has no Blocked state in Linear.");
    expect(f.calls.set).toEqual(["PIC-9:blocked"]);
    expect(f.told.join(" ")).toContain("no Blocked state");
    expect(f.text("plan.md")).toContain("## Set up cal.com ◌");
  });
});

describe("an agent's new issue", () => {
  it("is made in the space's team, and refused with a reason before one is picked", async () => {
    const { t } = tracker({});
    const f = folderWith({}, t);
    await expect(f.trackers.createInHome(f.folder, "Risks")).rejects.toThrow("no team picked");
    await f.trackers.setHome(f.folder, "linear", "t1", "Harshit");
    const made = await f.trackers.createInHome(f.folder, "Risks", {
      description: "_Plan › Risks_",
    });
    expect(made).toMatchObject({ id: "PIC-9", title: "Risks" });
  });

  it("is refused with a reason where no tracker is on", async () => {
    const f = folderWith({}, null);
    await expect(f.trackers.createInHome(f.folder, "Risks")).rejects.toThrow(
      "no task tracker is on",
    );
  });
});

describe("hearing live, team by team", () => {
  it("waits longer only once every linked team has been heard from, never for one that's silent", async () => {
    const { t } = tracker({ "PIC-1": "pending", "SEC-4": "pending" });
    let heard: ((issue?: string) => void) | null = null;
    t.watch = (changed) => {
      heard = changed;
      return () => undefined;
    };
    t.owns = (u) => u.startsWith("https://linear.app/");
    const f = folderWith(
      {
        "plan.md": `# Plan\n\n## A ◌ [PIC-1](${url("PIC-1")})\n\n## B ◌ [SEC-4](${url("SEC-4")})\n`,
      },
      t,
    );
    await f.trackers.sync(f.folder);
    expect(f.trackers.heardLive(f.folder)).toBe(false);
    const say = (issue?: string) => heard?.(issue);
    say("PIC-1");
    // SEC, a private team, may never be heard: the folder keeps its five-minute read.
    expect(f.trackers.heardLive(f.folder)).toBe(false);
    say();
    expect(f.trackers.heardLive(f.folder)).toBe(false);
    say("SEC-9");
    expect(f.trackers.heardLive(f.folder)).toBe(true);
  });
});
