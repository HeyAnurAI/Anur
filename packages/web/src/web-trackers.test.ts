import { describe, expect, it } from "vitest";
import {
  buildSectionTree,
  type SectionMarks,
  type TaskTracker,
  type TrackerIssue,
  type TrackerPatch,
  type TrackerStatus,
  withIssueMarks,
} from "@anur/core";
import { FILE } from "./agent-changes.ts";
import { codeFrom } from "./linear-sign-in.ts";
import { webTrackers, type TrackedMap } from "./web-trackers.ts";
import { linkedHeadings } from "../../desktop/src/main/trackers/trackers.ts";

const url = (id: string) => `https://linear.app/w/issue/${id}/x`;

/** Linear as a test holds it: issues by number, and what it was asked to change. */
function fakeLinear(has: Record<string, TrackerStatus>) {
  const sent: { id: string; patch: TrackerPatch }[] = [];
  const issue = (id: string): TrackerIssue => ({
    id,
    url: url(id),
    title: "Logos",
    state: has[id] ?? "pending",
    status: has[id] ?? "pending",
    assignee: null,
    updatedAt: "2026-12-09T10:00:00.000Z",
  });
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
    create: (title) => Promise.resolve({ ...issue("PIC-9"), title }),
    read: (ids) => Promise.resolve(ids.filter((id) => has[id]).map(issue)),
    setStatus: (id, status) => {
      sent.push({ id, patch: { status } });
      has[id] = status;
      return Promise.resolve();
    },
    update: (id, patch) => {
      sent.push({ id, patch });
      if (patch.status) has[id] = patch.status;
      return Promise.resolve();
    },
  };
  return { t, sent };
}

/** The web map as the sync sees it: its text, with marks in the headings, and marks kept beside it. */
function mapWith(first: string) {
  let text = first;
  const marks: Record<string, SectionMarks> = {};
  const people: { name: string }[] = [];
  const tree = () => buildSectionTree(text, { fileName: FILE });
  const ids = tree().sections.map((_, i) => (i === 0 ? "title" : `box${String(i)}`));
  const map: TrackedMap = {
    get: () => ({ text, tree: tree() }),
    writeIssueMarks: (patches) => {
      const next = withIssueMarks(text, FILE, patches);
      const wrote = next !== text;
      text = next;
      return wrote;
    },
    store: {
      read: () => ({ ids, positions: {}, marks: { ...marks } }),
      mark: (id, set) => {
        const m = { ...marks[id] } as Record<string, unknown>;
        for (const [k, v] of Object.entries(set)) {
          if (v) m[k] = v;
          else Reflect.deleteProperty(m, k);
        }
        marks[id] = m;
      },
      people: () => people.map((p) => ({ handle: null, name: p.name, icon: "fox" })),
      setPerson: (name) => {
        people.push({ name });
      },
    },
  };
  return {
    map,
    /** What the map shows for its linked headings. */
    linked: () => linkedHeadings(text, FILE),
    /** A status set on the map, written into the heading as the page writes it. */
    setStatus: (url: string, status: TrackerStatus) => {
      text = withIssueMarks(text, FILE, new Map([[url, { status }]]));
    },
  };
}

function memory(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  const kept = new Map<string, string>();
  return {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => kept.set(k, v),
    removeItem: (k) => kept.delete(k),
  };
}

const TEXT = `# Launch\n\n## Logos [PIC-1](${url("PIC-1")})\n\n## Copy\n`;

describe("Linear on the web map", () => {
  it("writes an issue's status into its box's heading", async () => {
    const linear = fakeLinear({ "PIC-1": "done" });
    const { map, linked } = mapWith(TEXT);
    const web = webTrackers(map, () => undefined, {
      signIn: { redirect: "", wait: () => Promise.resolve(null) },
      store: memory(),
      tracker: linear.t,
    });
    await web.calls["tracker:sync"]();
    expect(linked()).toEqual([expect.objectContaining({ url: url("PIC-1"), status: "done" })]);
  });

  it("sends a status set on the map to its issue", async () => {
    const linear = fakeLinear({ "PIC-1": "pending" });
    const { map, setStatus } = mapWith(TEXT);
    const web = webTrackers(map, () => undefined, {
      signIn: { redirect: "", wait: () => Promise.resolve(null) },
      store: memory(),
      tracker: linear.t,
    });
    await web.calls["tracker:sync"]();
    setStatus(url("PIC-1"), "blocked");
    await web.calls["tracker:sync"]();
    expect(linear.sent.map((s) => s.patch.status)).toContain("blocked");
  });

  it("shows the linked issue on the map's card, read from Linear", async () => {
    const linear = fakeLinear({ "PIC-1": "in_progress" });
    const { map } = mapWith(TEXT);
    const web = webTrackers(map, () => undefined, {
      signIn: { redirect: "", wait: () => Promise.resolve(null) },
      store: memory(),
      tracker: linear.t,
    });
    await web.calls["tracker:sync"]();
    const view = await web.calls["tracker:view"]({ urls: [url("PIC-1")] });
    expect(view.trackers[0]).toMatchObject({ plugin: "linear", connected: true, linked: 1 });
    expect(view.links[0]?.issue?.status).toBe("in_progress");
  });
});

describe("Linear's sign-in coming back to the web map", () => {
  const origin = "https://spaces.heyanur.ai";
  it("reads the code only from this site's callback, with the state sent", () => {
    const back = `${origin}/linear-callback.html?code=abc&state=s1`;
    expect(codeFrom(back, origin, "s1")).toBe("abc");
    expect(codeFrom(back, origin, "other")).toBeNull();
    expect(codeFrom("https://linear.app/oauth/authorize?x=1", origin, "s1")).toBeUndefined();
    expect(codeFrom(`${origin}/?code=abc&state=s1`, origin, "s1")).toBeUndefined();
  });
});
