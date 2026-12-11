import {
  buildSectionTree,
  issueKey,
  type FeedPlugin,
  type TaskTracker,
  type TrackerIssue,
  type TrackerNew,
  type TrackerPatch,
  type TrackerPerson,
  type TrackerPlace,
  type TrackerStatus,
  type SectionMarks,
} from "@anur/core";
import type { IssueMarks } from "../folder/heading-marks.ts";
import {
  FIELD_NAMES,
  merge,
  toMapPriority,
  toTrackerPriority,
  mapOnly,
  type FieldName,
  type Fields,
  type MapPriority,
} from "./fields.ts";

/**
 * Task trackers in the app: the plugins a folder has on that connect one
 * (core's `TaskTracker`: Linear, later Jira or Asana), and the one piece that
 * keeps headings in step with them. A heading linked to an issue takes the
 * issue's status: every doc in the folder is read for linked headings, their
 * issues are asked for, and a status that differs is written into the
 * heading's own mark in the file, so the page, agents, Obsidian and GitHub all
 * read the same one. Nothing here knows one tracker from another.
 */

/** A tracker as the page shows it: its plugin, its name and mark, and its sign-in. */
export type TrackerView = {
  plugin: string;
  name: string;
  icon: string;
  /** What it calls the place a new issue goes: "team". */
  place: string;
  ready: boolean;
  connected: boolean;
  places: TrackerPlace[];
  /** The space's own place for new issues (a Linear team), kept in the space; null until picked. */
  home: Home | null;
  /** How many headings in the space link to this tracker's issues. */
  linked: number;
  /** Whether an issue that exists can be found to link. */
  search: boolean;
};

/** A space's place for new issues, who picked it, kept in the space's plugin settings. */
export type Home = { id: string; name: string; by: string };

/** One linked issue: whose it is, whether its tracker answered, and what it said. */
export type LinkView = {
  url: string;
  plugin: string;
  /** The tracker answered for it; with no `issue`, it was deleted or can't be seen. */
  read: boolean;
  issue: TrackerIssue | null;
};

type Running = { plugin: FeedPlugin; tracker: TaskTracker };
type State = Omit<TrackerView, "home" | "linked" | "search">;

export type TrackersDeps = {
  /** The trackers running for a folder. */
  running: (folder: string) => Running[];
  /** The folder's docs, by their paths in it; none for a folder that can't be written. */
  docs: (folder: string) => readonly string[];
  /**
   * One doc's linked headings, with a stamp that changes when the doc does: the
   * Mac reads the file (`readLinked`), the web map its own text. Null when it can't be read.
   */
  read: (folder: string, rel: string, stamp: string | null) => Promise<DocRead | null>;
  /**
   * Writes linked headings' marks in one doc on disk: by issue address, what
   * its headings take. Resolves with whether the file changed.
   */
  write: (folder: string, rel: string, marks: ReadonlyMap<string, IssueMarks>) => Promise<boolean>;
  /** The space's person a tracker's assignee is, brought in when they aren't there yet; null if they can't be. */
  ownerKey?: (folder: string, person: TrackerPerson) => Promise<string | null>;
  /** The person behind an owner key, as a tracker is told who to assign. */
  ownerPerson?: (folder: string, key: string) => Promise<TrackerPerson>;
  /** What both sides last agreed on for each issue address, kept between launches. */
  loadAgreed?: (folder: string) => Promise<Record<string, Agreed>>;
  saveAgreed?: (folder: string, agreed: Record<string, Agreed>) => Promise<void>;
  /** Says something to the person, as a tracker refusing a change. */
  told?: (folder: string, text: string) => void;
  /** What the page shows of a folder's trackers changed. */
  changed: (folder: string) => void;
  /** The space's place for a tracker's new issues, from the space's own settings. */
  home?: (folder: string, plugin: string) => Home | null;
  /** Keeps the space's place in the space's settings, committed with it. */
  setHome?: (folder: string, plugin: string, home: Home) => Promise<void>;
  /** Brings people into the space by name, as Add person does; one already there is left as is. */
  addPeople?: (folder: string, names: readonly string[]) => Promise<void>;
  now?: () => number;
};

/** A doc as the sync last read it: its stamp, and its linked headings when they were read again. */
export type DocRead = { stamp: string; linked?: Linked[] };

/** A heading linked to an issue, as the file has it: its marks and its name. */
export type Linked = {
  url: string;
  status: TrackerStatus | null;
  owner: string | null;
  priority: MapPriority | null;
  due: string | null;
  title: string;
  /** The issue address of the closest linked heading above it, in the same doc. */
  parent: string | null;
};

/**
 * Every heading in a doc that is linked to an issue, with what its marks say.
 * `kept` adds marks held beside the text, by section index, as the web map keeps
 * them; the heading's own win.
 */
export function linkedHeadings(
  text: string,
  fileName: string,
  kept?: (index: number) => SectionMarks | undefined,
): Linked[] {
  // Most docs link to no issue: skip the parse.
  if (!text.includes("](https://")) return [];
  const tree = buildSectionTree(text, { fileName });
  const above = (i: number): string | null => {
    for (let p = tree.sections[i]?.parent ?? null; p !== null && p > 0;) {
      const up = tree.sections[p];
      if (up?.marks?.issue) return up.marks.issue;
      p = up?.parent ?? null;
    }
    return null;
  };
  return tree.sections.flatMap((s, i) => {
    const url = i > 0 ? s.marks?.issue : undefined;
    if (!url) return [];
    const marks = { ...kept?.(i), ...s.marks };
    const status = asTracker(marks.status);
    return [
      {
        url,
        status,
        owner: marks.owner ?? null,
        priority: marks.priority ?? null,
        due: marks.due ?? null,
        title: s.path.at(-1) ?? "",
        parent: above(i),
      },
    ];
  });
}

/** A status mark as a tracker knows it: a quarter or three-quarters done is In progress. */
const asTracker = (st: SectionMarks["status"]): TrackerStatus | null =>
  st === "quarter" || st === "three_quarters" ? "in_progress" : (st ?? null);

/** The status of the heading at `at` in `text`, for a new issue made from it; null when it has none. */
export function statusAt(
  text: string,
  fileName: string,
  at: readonly string[],
): TrackerStatus | null {
  const s = buildSectionTree(text, { fileName }).sections.find(
    (s, i) => i > 0 && s.path.length === at.length && s.path.every((p, j) => p === at[j]),
  );
  return asTracker(s?.marks?.status);
}

/**
 * The map's side of one issue, from every heading linked to it: for each
 * field, a heading that changed it since the last agreement speaks; with none
 * agreed yet, one that has a value does.
 */
export function mapSide(
  mine: readonly (Fields & { key: string })[],
  base: Agreed | undefined,
): Fields | null {
  // A heading newly linked to an issue others already share takes what they agreed; it says nothing.
  const known = base?.headings ? mine.filter((h) => base.headings?.includes(h.key)) : [];
  const speaking = known.length ? known : mine;
  const first = speaking[0];
  if (!first) return null;
  const pick = <K extends FieldName>(k: K): Fields[K] => {
    const moved = base
      ? speaking.find((h) => h[k] !== base[k])
      : speaking.find((h) => h[k] !== null);
    return (moved ?? first)[k];
  };
  return {
    status: pick("status"),
    owner: pick("owner"),
    priority: pick("priority"),
    due: pick("due"),
    title: pick("title"),
    parent: pick("parent"),
  };
}

/** What both sides last agreed on for an issue, and the headings (doc and name) that held it then. */
export type Agreed = Fields & { headings?: string[] };

/** An issue number's team prefix: "PIC" of PIC-148; null for anything else. */
export const teamOf = (issue: string): string | null =>
  /^([A-Z0-9]+)-\d+$/.exec(issue)?.[1] ?? null;

/** How long a tracker's sign-in state is trusted before it's asked again. */
const STATE_MS = 60_000;
/** The least time between two reads of a folder's issues, unless one is asked for. */
const QUIET_MS = 20_000;

type FolderTrackers = {
  /** Each doc's linked headings, as last read from a file of that size and time. */
  docs: Map<string, { stamp: string; linked: Linked[] }>;
  issues: Map<string, TrackerIssue>;
  /** Issue addresses a tracker has answered for. */
  read: Set<string>;
  states: Map<string, { at: number; view: State }>;
  syncing: Promise<void> | null;
  syncedAt: number;
  /** Addresses whose status is on its way to the tracker, and when the last one landed. */
  sending: Map<string, number>;
  sentAt: Map<string, number>;
  /** The stop for each plugin's `watch`, by plugin ID. */
  watching: Map<string, () => void>;
  /** Teams heard from live, by an issue number's prefix ("PIC" of PIC-148). */
  heard: Set<string>;
  /** What both sides last agreed on, by issue address; read once from where it's kept. */
  agreed: Record<string, Agreed> | null;
  /** A sync waiting for saves to settle. */
  soon: ReturnType<typeof setTimeout> | null;
};

export class Trackers {
  private readonly folders = new Map<string, FolderTrackers>();

  constructor(private readonly d: TrackersDeps) {}

  private now() {
    return this.d.now?.() ?? Date.now();
  }

  private of(folder: string): FolderTrackers {
    let f = this.folders.get(folder);
    if (!f) {
      f = {
        docs: new Map(),
        issues: new Map(),
        read: new Set(),
        states: new Map(),
        syncing: null,
        syncedAt: 0,
        sending: new Map(),
        sentAt: new Map(),
        watching: new Map(),
        heard: new Set(),
        agreed: null,
        soon: null,
      };
      this.folders.set(folder, f);
    }
    return f;
  }

  /** The folder closed: nothing of it is kept. */
  forget(folder: string): void {
    const f = this.folders.get(folder);
    if (f?.soon) clearTimeout(f.soon);
    for (const stop of f?.watching.values() ?? []) stop();
    this.folders.delete(folder);
  }

  /** Each tracker that can say when an issue changed is listened to once; a word from it reads the folder again. */
  private watch(folder: string, f: FolderTrackers, running: readonly Running[]): void {
    for (const r of running) {
      if (!r.tracker.watch || f.watching.has(r.plugin.id)) continue;
      f.watching.set(
        r.plugin.id,
        r.tracker.watch((issue) => {
          const team = issue ? teamOf(issue) : null;
          if (team) f.heard.add(team);
          void this.sync(folder, true);
        }),
      );
    }
  }

  /**
   * Whether every team linked in the folder has been heard from live, so its timer can wait
   * longer. A team that never sends anything (a private one Linear's webhook may not cover)
   * keeps the 5-minute read: hearing live is never slower than not.
   */
  heardLive(folder: string): boolean {
    const f = this.folders.get(folder);
    if (!f?.watching.size) return false;
    const teams = new Set(
      [...f.docs.values()].flatMap((d) =>
        d.linked.flatMap((h) => {
          const t = teamOf(issueKey(h.url) ?? "");
          return t ? [t] : [];
        }),
      ),
    );
    return teams.size > 0 && [...teams].every((t) => f.heard.has(t));
  }

  /** When the folder's issues were last read, in ms; 0 for never. */
  syncedAt(folder: string): number {
    return this.folders.get(folder)?.syncedAt ?? 0;
  }

  /** Whether a folder has a task tracker on. */
  has(folder: string): boolean {
    return this.d.running(folder).length > 0;
  }

  private owner(folder: string, url: string): Running | null {
    return this.d.running(folder).find((r) => r.tracker.owns(url)) ?? null;
  }

  private async stateOf(folder: string, r: Running, fresh = false): Promise<State> {
    const f = this.of(folder);
    const had = f.states.get(r.plugin.id);
    if (had && !fresh && this.now() - had.at < STATE_MS) return had.view;
    const s = await r.tracker
      .state()
      .catch(() => ({ ready: true, connected: false, places: [] as TrackerPlace[] }));
    const view: State = {
      plugin: r.plugin.id,
      name: r.plugin.tracker?.name ?? r.plugin.name,
      icon: r.plugin.tracker?.icon ?? "",
      place: r.plugin.tracker?.place ?? "place",
      ...s,
    };
    f.states.set(r.plugin.id, { at: this.now(), view });
    return view;
  }

  /** Each doc's linked headings; a file is read again only when its size or time changed. */
  private async scan(folder: string): Promise<Map<string, Linked[]>> {
    const f = this.of(folder);
    const out = new Map<string, Linked[]>();
    const docs = this.d.docs(folder);
    const one = async (rel: string) => {
      try {
        const had = f.docs.get(rel);
        const got = await this.d.read(folder, rel, had?.stamp ?? null);
        if (!got) throw new Error("unread");
        // The same stamp: what was read last time stands.
        const now = got.linked ? { stamp: got.stamp, linked: got.linked } : had;
        if (!now || now.stamp !== got.stamp) throw new Error("unread");
        f.docs.set(rel, now);
        if (now.linked.length) out.set(rel, now.linked);
      } catch {
        f.docs.delete(rel);
      }
    };
    for (let i = 0; i < docs.length; i += 16) await Promise.all(docs.slice(i, i + 16).map(one));
    for (const rel of [...f.docs.keys()]) if (!docs.includes(rel)) f.docs.delete(rel);
    return out;
  }

  /** Asks one tracker for issues by address and keeps what it says; false when it didn't answer. */
  private async ask(folder: string, r: Running, urls: readonly string[]): Promise<boolean> {
    const f = this.of(folder);
    const byId = new Map(
      urls.flatMap((u) => {
        const id = issueKey(u);
        return id ? [[id, u] as const] : [];
      }),
    );
    if (!byId.size) return true;
    let got: TrackerIssue[];
    try {
      got = await r.tracker.read([...byId.keys()]);
    } catch {
      const had = f.states.get(r.plugin.id);
      // It may have been signed out: ask again next time the page looks.
      if (had) f.states.set(r.plugin.id, { ...had, at: 0 });
      return false;
    }
    const answered = new Map(got.map((i) => [i.id, i]));
    for (const [id, url] of byId) {
      f.read.add(url);
      const issue = answered.get(id);
      if (issue) f.issues.set(url, issue);
      else f.issues.delete(url);
    }
    return true;
  }

  /**
   * Reads every linked heading's issue and writes the status of any that
   * differs into its heading. One at a time for a folder; a second call joins
   * the first. Unless `force`, a read within the last 20 seconds stands.
   */
  sync(folder: string, force = false): Promise<void> {
    const f = this.of(folder);
    if (f.syncing) return f.syncing;
    if (!force && this.now() - f.syncedAt < QUIET_MS) return Promise.resolve();
    f.syncing = this.syncOnce(folder, f)
      .catch(() => undefined)
      .finally(() => {
        f.syncing = null;
        f.syncedAt = this.now();
      });
    return f.syncing;
  }

  /** A doc was saved here: read and push once saves settle, so a change on the map reaches the tracker in seconds. */
  soon(folder: string, ms = 2000): void {
    if (!this.has(folder)) return;
    const f = this.of(folder);
    if (f.soon) clearTimeout(f.soon);
    f.soon = setTimeout(() => {
      f.soon = null;
      void this.sync(folder, true);
    }, ms);
  }

  /** An issue in the map's terms; null owner for one assigned to someone who can't be a person here. */
  private async fieldsOf(folder: string, issue: TrackerIssue): Promise<Fields> {
    const owner = issue.owner
      ? ((await this.d.ownerKey?.(folder, issue.owner).catch(() => null)) ?? null)
      : null;
    return {
      status: issue.status,
      owner,
      priority: toMapPriority(issue.priority),
      due: issue.due ?? null,
      title: issue.title,
      parent: issue.parent ?? null,
    };
  }

  private async syncOnce(folder: string, f: FolderTrackers): Promise<void> {
    const running = this.d.running(folder);
    if (!running.length) return;
    this.watch(folder, f, running);
    f.agreed ??= (await this.d.loadAgreed?.(folder).catch(() => null)) ?? {};
    const agreedNow = f.agreed;
    const linked = await this.scan(folder);
    const urls = [...new Set([...linked.values()].flatMap((l) => l.map((x) => x.url)))];
    const before = JSON.stringify([...f.issues]);
    const began = this.now();
    // Only what a tracker answered just now is merged: a failed read leaves its headings alone.
    const fresh = new Set<string>();
    for (const r of running) {
      const mine = urls.filter((u) => r.tracker.owns(u));
      if (await this.ask(folder, r, mine)) for (const u of mine) fresh.add(u);
    }
    const headings = [...linked].flatMap(([rel, hs]) =>
      hs.map((h) => ({ ...h, key: `${rel}#${h.title}` })),
    );
    const writes = new Map<string, IssueMarks>();
    let agreedChanged = false;
    for (const url of urls) {
      const issue = f.issues.get(url);
      const r = this.owner(folder, url);
      // A status the person just set here is newer than what the tracker said before it landed.
      if (
        !issue ||
        !r ||
        !fresh.has(url) ||
        f.sending.has(url) ||
        (f.sentAt.get(url) ?? 0) >= began
      )
        continue;
      const base = agreedNow[url];
      // The parent as the tracker names it, when the same tracker owns the issue above.
      const mine = headings
        .filter((h) => h.url === url)
        .map((h) => ({
          ...h,
          parent: h.parent && r.tracker.owns(h.parent) ? issueKey(h.parent) : null,
        }));
      const map = mapSide(mine, base);
      if (!map) continue;
      const tracker = await this.fieldsOf(folder, issue);
      // One title can't follow several headings: with more than one on the issue, names stay apart.
      const fields: FieldName[] = r.tracker.update
        ? FIELD_NAMES.filter(
            (k) =>
              k === "status" ||
              // One name and one place can't follow several headings: with more, they stay apart.
              (mapOnly(k)
                ? mine.length === 1 && (k === "title" || issue.parent !== undefined)
                : issue[k] !== undefined),
          )
        : ["status"];
      const m = merge(map, tracker, base, fields);
      const id = issueKey(url);
      if (Object.keys(m.push).length && id) {
        const patch = await this.patchOf(folder, m.push);
        try {
          if (r.tracker.update) await r.tracker.update(id, patch);
          else if (patch.status) await r.tracker.setStatus(id, patch.status);
          f.issues.set(url, {
            ...issue,
            ...(patch.status ? { status: patch.status } : {}),
            ...(patch.title ? { title: patch.title } : {}),
            ...(patch.owner !== undefined
              ? { owner: patch.owner, assignee: patch.owner?.name ?? null }
              : {}),
            ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
            ...(patch.due !== undefined ? { due: patch.due } : {}),
            ...(patch.parent !== undefined ? { parent: patch.parent } : {}),
          });
        } catch (e) {
          // Refused: the heading takes the issue's own, which is what holds.
          this.d.told?.(
            folder,
            `${r.plugin.tracker?.name ?? "The tracker"} didn't take the change to ${id}. ${e instanceof Error ? e.message : ""}`.trim(),
          );
          for (const k of Object.keys(m.push) as FieldName[]) {
            if (!mapOnly(k)) (m.write as Record<string, unknown>)[k] = tracker[k];
            // A name or place the tracker refused isn't tried again until the map changes it.
            (m.agreed as Record<string, unknown>)[k] = mapOnly(k) ? map[k] : tracker[k];
          }
        }
      }
      // Every heading on the issue takes what both now hold, so none of them reads as a change next time.
      const held: IssueMarks = {};
      for (const k of fields) if (!mapOnly(k)) (held as Record<string, unknown>)[k] = m.agreed[k];
      writes.set(url, held);
      const now: Agreed = { ...m.agreed, headings: mine.map((h) => h.key).sort() };
      if (JSON.stringify(base) !== JSON.stringify(now)) {
        agreedNow[url] = now;
        agreedChanged = true;
      }
    }
    let wrote = false;
    for (const [rel, hs] of linked) {
      const want = new Map<string, IssueMarks>();
      for (const h of hs) {
        const w = writes.get(h.url);
        if (!w) continue;
        // Only what differs in this heading: another heading on the issue may already say so.
        const patch: IssueMarks = {};
        if (w.status !== undefined && w.status !== h.status) patch.status = w.status;
        if (w.owner !== undefined && w.owner !== h.owner) patch.owner = w.owner;
        if (w.priority !== undefined && w.priority !== h.priority) patch.priority = w.priority;
        if (w.due !== undefined && w.due !== h.due) patch.due = w.due;
        if (Object.keys(patch).length) want.set(h.url, patch);
      }
      if (!want.size) continue;
      if (await this.d.write(folder, rel, want).catch(() => false)) {
        wrote = true;
        // Read again next time; its links still count meanwhile.
        const had = f.docs.get(rel);
        if (had) f.docs.set(rel, { ...had, stamp: "" });
      }
    }
    if (agreedChanged) await this.d.saveAgreed?.(folder, agreedNow).catch(() => undefined);
    if (wrote || before !== JSON.stringify([...f.issues])) this.d.changed(folder);
  }

  /**
   * A new issue in the space's own place, in the first connected tracker that
   * has one (an agent's issue "new"). Throws why not, for the agent to read.
   */
  async createInHome(folder: string, title: string, more?: TrackerNew): Promise<TrackerIssue> {
    const running = this.d.running(folder);
    if (!running.length) throw new Error("no task tracker is on in this space.");
    for (const r of running) {
      const home = this.d.home?.(folder, r.plugin.id);
      if (!home) continue;
      const s = await this.stateOf(folder, r);
      if (!s.connected) continue;
      return this.create(folder, r.plugin.id, title, home.id, more);
    }
    throw new Error(
      "the space has no team picked, or this Mac isn't connected: Settings → Plugins.",
    );
  }

  /** Issues that exist, by number or title, in the space's place first; for linking one to a task. */
  async search(folder: string, plugin: string, query: string): Promise<TrackerIssue[]> {
    const r = this.running(folder, plugin);
    if (!r.tracker.search) return [];
    const got = await r.tracker.search(query, this.d.home?.(folder, plugin)?.id ?? null);
    const f = this.of(folder);
    for (const i of got) {
      f.issues.set(i.url, i);
      f.read.add(i.url);
    }
    return got;
  }

  /**
   * The space's place, under the name the tracker gives it now: a team
   * renamed in Linear is renamed in the space's settings too, by its ID.
   */
  private freshHome(folder: string, s: State): Home | null {
    const home = this.d.home?.(folder, s.plugin) ?? null;
    const now = home ? s.places.find((p) => p.id === home.id) : undefined;
    if (!home || !now || now.name === home.name) return home;
    const renamed = { ...home, name: now.name };
    void this.d.setHome?.(folder, s.plugin, renamed).catch(() => undefined);
    return renamed;
  }

  /** The map's side of a change, as the tracker takes it. */
  private async patchOf(folder: string, push: Partial<Fields>): Promise<TrackerPatch> {
    const patch: TrackerPatch = {};
    if (push.status) patch.status = push.status;
    if (push.title) patch.title = push.title;
    if (push.priority !== undefined) patch.priority = toTrackerPriority(push.priority);
    if (push.due !== undefined) patch.due = push.due;
    if (push.parent !== undefined) patch.parent = push.parent;
    if (push.owner !== undefined)
      patch.owner = push.owner
        ? ((await this.d.ownerPerson?.(folder, push.owner).catch(() => null)) ?? {
            name: push.owner,
            email: null,
          })
        : null;
    return patch;
  }

  /**
   * What a map draws: the folder's trackers, and for each issue address it
   * asks about that a tracker owns, the issue. One not read yet, as a link
   * made a moment ago, is asked for now.
   */
  async view(
    folder: string,
    urls: readonly string[],
  ): Promise<{ trackers: TrackerView[]; links: LinkView[] }> {
    const f = this.of(folder);
    const running = this.d.running(folder);
    const states = await Promise.all(running.map((r) => this.stateOf(folder, r)));
    const headings = [...f.docs.values()].flatMap((d) => d.linked);
    const trackers: TrackerView[] = states.map((s, i) => ({
      ...s,
      home: this.freshHome(folder, s),
      linked: headings.filter((h) => running[i]?.tracker.owns(h.url)).length,
      search: typeof running[i]?.tracker.search === "function",
    }));
    const links: LinkView[] = [];
    for (const r of running) {
      const mine = [...new Set(urls)].filter((u) => r.tracker.owns(u) && issueKey(u));
      const connected = trackers.find((t) => t.plugin === r.plugin.id)?.connected ?? false;
      const unread = mine.filter((u) => !f.read.has(u));
      if (connected && unread.length) await this.ask(folder, r, unread);
      for (const url of mine)
        links.push({
          url,
          plugin: r.plugin.id,
          read: connected && f.read.has(url),
          issue: f.issues.get(url) ?? null,
        });
    }
    return { trackers, links };
  }

  private running(folder: string, plugin: string): Running {
    const r = this.d.running(folder).find((x) => x.plugin.id === plugin);
    if (!r) throw new Error("That tracker isn't on for this folder.");
    return r;
  }

  /**
   * Signs this Mac in to a tracker, then reads the folder's issues at once. A
   * space with no place yet and a person with only one takes that one.
   */
  async connect(folder: string, plugin: string, by: string): Promise<State> {
    const r = this.running(folder, plugin);
    await r.tracker.connect();
    const view = await this.stateOf(folder, r, true);
    const only = view.places.length === 1 ? view.places[0] : undefined;
    if (view.connected && only && !this.d.home?.(folder, plugin))
      await this.setHome(folder, plugin, only.id, by).catch(() => undefined);
    if (view.connected) await this.sync(folder, true);
    this.d.changed(folder);
    return view;
  }

  /**
   * The space's place for new issues, picked from this person's places, kept
   * in the space; its people come into the space as people to give tasks to.
   * Links already made stay as they are: each is its issue's own address.
   */
  async setHome(folder: string, plugin: string, place: string, by: string): Promise<void> {
    const r = this.running(folder, plugin);
    const view = await this.stateOf(folder, r);
    const p = view.places.find((x) => x.id === place);
    if (!p) throw new Error(`That ${view.place} isn't one you can see in ${view.name}.`);
    await this.d.setHome?.(folder, plugin, { id: p.id, name: p.name, by });
    const people = await r.tracker.members?.(p.id).catch(() => []);
    if (people?.length)
      await this.d.addPeople?.(
        folder,
        people.map((x) => x.name),
      );
    this.d.changed(folder);
  }

  async disconnect(folder: string, plugin: string): Promise<void> {
    const r = this.running(folder, plugin);
    await r.tracker.disconnect();
    const f = this.of(folder);
    for (const url of [...f.read]) if (r.tracker.owns(url)) f.read.delete(url);
    await this.stateOf(folder, r, true);
    this.d.changed(folder);
  }

  /** A new issue named `title`; throws with the tracker's reason when it isn't made. */
  async create(
    folder: string,
    plugin: string,
    title: string,
    place: string,
    more?: TrackerNew,
  ): Promise<TrackerIssue> {
    const r = this.running(folder, plugin);
    const issue = await r.tracker.create(title, place, more);
    const f = this.of(folder);
    f.issues.set(issue.url, issue);
    f.read.add(issue.url);
    // What the new issue holds is the agreement, so the first sync reads the box's own status as
    // the change and sends it, rather than taking a default the tracker picked (or saying why not).
    f.agreed ??= (await this.d.loadAgreed?.(folder).catch(() => null)) ?? {};
    f.agreed[issue.url] = await this.fieldsOf(folder, issue);
    await this.d.saveAgreed?.(folder, f.agreed).catch(() => undefined);
    return issue;
  }

  /**
   * A linked heading's status, set on the map, sent to its issue. Throws with
   * the tracker's reason when it isn't taken; the heading then goes back to
   * the issue's own status, which is the one that holds.
   */
  async setStatus(folder: string, url: string, status: TrackerStatus): Promise<void> {
    const r = this.owner(folder, url);
    const id = issueKey(url);
    if (!r || !id) throw new Error("No tracker that's on for this folder has that issue.");
    const f = this.of(folder);
    f.sending.set(url, (f.sending.get(url) ?? 0) + 1);
    const done = () => {
      const left = (f.sending.get(url) ?? 1) - 1;
      if (left > 0) f.sending.set(url, left);
      else f.sending.delete(url);
    };
    try {
      await r.tracker.setStatus(id, status);
    } catch (e) {
      done();
      void this.sync(folder, true);
      throw e;
    }
    done();
    f.sentAt.set(url, this.now());
    const was = f.issues.get(url);
    if (was) f.issues.set(url, { ...was, status, updatedAt: new Date(this.now()).toISOString() });
    // The issue's state in the tracker's own words, for its card.
    void this.sync(folder, true);
  }
}
