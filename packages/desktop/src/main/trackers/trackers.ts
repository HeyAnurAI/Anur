import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import {
  buildSectionTree,
  issueKey,
  type FeedPlugin,
  type TaskTracker,
  type TrackerIssue,
  type TrackerPlace,
  type TrackerStatus,
} from "@anur/core";
import { decodeDoc } from "../../vault/doc-file.ts";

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
type State = Omit<TrackerView, "home" | "linked">;

export type TrackersDeps = {
  /** The trackers running for a folder. */
  running: (folder: string) => Running[];
  /** The folder's docs, by their paths in it; none for a folder that can't be written. */
  docs: (folder: string) => readonly string[];
  /**
   * Writes each linked heading's status in one doc on disk: by issue address,
   * the status its headings take. Resolves with whether the file changed.
   */
  write: (
    folder: string,
    rel: string,
    statuses: ReadonlyMap<string, TrackerStatus>,
  ) => Promise<boolean>;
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

/** A heading linked to an issue, as the file has it. */
export type Linked = { url: string; status: TrackerStatus | null };

/** Every heading in a doc that is linked to an issue, with the status its mark says. */
export function linkedHeadings(text: string, fileName: string): Linked[] {
  // Most docs link to no issue: skip the parse.
  if (!text.includes("](https://")) return [];
  return buildSectionTree(text, { fileName }).sections.flatMap((s, i) => {
    const url = i > 0 ? s.marks?.issue : undefined;
    if (!url) return [];
    const st = s.marks?.status;
    const status = st === "quarter" || st === "three_quarters" ? "in_progress" : (st ?? null);
    return [{ url, status }];
  });
}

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
      };
      this.folders.set(folder, f);
    }
    return f;
  }

  /** The folder closed: nothing of it is kept. */
  forget(folder: string): void {
    for (const stop of this.folders.get(folder)?.watching.values() ?? []) stop();
    this.folders.delete(folder);
  }

  /** Each tracker that can say when an issue changed is listened to once; a word from it reads the folder again. */
  private watch(folder: string, f: FolderTrackers, running: readonly Running[]): void {
    for (const r of running) {
      if (!r.tracker.watch || f.watching.has(r.plugin.id)) continue;
      f.watching.set(
        r.plugin.id,
        r.tracker.watch(() => void this.sync(folder, true)),
      );
    }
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
      const file = path.join(folder, rel);
      try {
        const st = await stat(file);
        const stamp = `${String(st.size)}:${String(st.mtimeMs)}`;
        let had = f.docs.get(rel);
        if (had?.stamp !== stamp) {
          const doc = decodeDoc(new Uint8Array(await readFile(file)));
          had = {
            stamp,
            linked: doc.mode === "editable" ? linkedHeadings(doc.text, path.basename(rel)) : [],
          };
          f.docs.set(rel, had);
        }
        if (had.linked.length) out.set(rel, had.linked);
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

  private async syncOnce(folder: string, f: FolderTrackers): Promise<void> {
    const running = this.d.running(folder);
    if (!running.length) return;
    this.watch(folder, f, running);
    const linked = await this.scan(folder);
    const urls = [...new Set([...linked.values()].flatMap((l) => l.map((x) => x.url)))];
    const before = JSON.stringify([...f.issues]);
    const began = this.now();
    // Only what a tracker answered just now is written: a failed read leaves its headings alone.
    const fresh = new Set<string>();
    for (const r of running) {
      const mine = urls.filter((u) => r.tracker.owns(u));
      if (await this.ask(folder, r, mine)) for (const u of mine) fresh.add(u);
    }
    let wrote = false;
    for (const [rel, headings] of linked) {
      const want = new Map<string, TrackerStatus>();
      for (const h of headings) {
        const issue = f.issues.get(h.url);
        // A status the person just set here is newer than what the tracker said before it landed.
        if (
          !issue ||
          !fresh.has(h.url) ||
          f.sending.has(h.url) ||
          (f.sentAt.get(h.url) ?? 0) >= began
        )
          continue;
        if (issue.status !== h.status) want.set(h.url, issue.status);
      }
      if (!want.size) continue;
      if (await this.d.write(folder, rel, want).catch(() => false)) {
        wrote = true;
        f.docs.delete(rel);
      }
    }
    if (wrote || before !== JSON.stringify([...f.issues])) this.d.changed(folder);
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
      home: this.d.home?.(folder, s.plugin) ?? null,
      linked: headings.filter((h) => running[i]?.tracker.owns(h.url)).length,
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
  ): Promise<TrackerIssue> {
    const r = this.running(folder, plugin);
    const issue = await r.tracker.create(title, place);
    const f = this.of(folder);
    f.issues.set(issue.url, issue);
    f.read.add(issue.url);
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
