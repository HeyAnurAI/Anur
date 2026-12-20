import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type {
  FeedPlugin,
  OpenFromItem,
  PanelPiece,
  PluginContext,
  PluginPage,
  PluginPlatform,
  PluginStatus,
  TaskTracker,
} from "@anur/core";
import { PluginStore, readFeed, type Installed } from "./store.ts";
import {
  keptOnMac,
  readFolderPlugins,
  setKeptOnMac,
  writeEnabled,
  writeValues,
  type FolderPlugins,
  type Value,
  onGitHub,
  pluginsChosen,
} from "./folder-config.ts";
import { PluginRuntime, loadModule, runWith } from "./runtime.ts";
import { inICloud } from "../folder/icloud.ts";
import type { AgentId } from "../../shared/agents.ts";

/**
 * Downloaded plugins in the app (Plugins and Git mock): the marketplace's
 * list, installing one and switching it on at once, each folder's settings,
 * running each plugin for every folder it's on in, and updating them all by
 * themselves unless the person turned that off.
 */

/** A panel's piece as a window draws it: a setting comes with how it's drawn and its value. */
export type PanelPieceView =
  | Exclude<PanelPiece, { type: "setting" | "agent" }>
  | { type: "agent"; key: string; value: string }
  | {
      type: "setting";
      key: string;
      kind: "toggle" | "choice" | "text";
      label: string;
      detail?: string;
      choices?: { value: string; label: string }[];
      value: Value;
      needs?: "voice";
      multiline?: boolean;
    };
/** While a plugin waits on its agent: who answers, since when, and whether its answer is coming. */
export type PanelWorking = { agent: AgentId; since: number; writing: boolean };

/** A plugin's panel on the left: its name, its ribbon icon, its pieces, and its agent at work. */
export type PanelView = {
  plugin: string;
  name: string;
  icon: string;
  pieces: PanelPieceView[];
  working?: PanelWorking;
};

type AskOpts = {
  timeoutMs?: number;
  pick?: string;
  tokens?: (count: number) => void;
  working?: (w: { agent: AgentId; writing: boolean }) => void;
};

/** The most a panel's file may weigh to be played in it. */
export const MEDIA_MAX_BYTES = 64 * 1024 * 1024;
const MEDIA_TYPES: Record<string, Record<string, string>> = {
  video: {
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
  },
  audio: { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg" },
  image: {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
  },
};

export type PluginsDeps = {
  dir: string;
  /** Folders open now. */
  openFolders: () => string[];
  person: (folder: string) => Promise<{ name: string; handle: string | null }>;
  path: () => Promise<string>;
  status: (folder: string, plugin: string, s: PluginStatus | null) => void;
  /** Anur's voice, in the voice the person picked; absent where the app has none (Connect's host). */
  voice?: { ready: () => Promise<boolean>; speak: (text: string) => Promise<Uint8Array | null> };
  /** One question to the person's agent for a folder, with no tools; absent where none runs. */
  ask?: (folder: string, text: string, opts?: AskOpts) => Promise<string | null>;
  /** A plugin's panel changed, or went (null); absent where no window draws panels. */
  panel?: (folder: string, plugin: string, panel: PanelView | null) => void;
  notify: (folder: string, text: string, tone: "info" | "warn") => void;
  filesChanged: (folder: string) => void;
  /** A plugin's one secret on this Mac, kept encrypted outside every folder. */
  secret: (plugin: string) => PluginContext["secret"];
  openExternal: (url: string) => Promise<void>;
  /** Moves a file to the Trash; absent where there's none (Connect's host). */
  trash?: (file: string) => Promise<void>;
  /** Notices said live on a backend channel (LiveEvents); absent where nothing listens. */
  subscribe?: (channel: string, onNotice: (notice: unknown) => void) => () => void;
  /** A folder's task trackers started or stopped. */
  trackersChanged?: (folder: string) => void;
  feed?: string;
  /** Where this Anur runs: a plugin made for other platforms never starts here. Default "mac". */
  platform?: PluginPlatform;
  /** The key the feed must be signed with; Anur's own unless a test brings one. */
  key?: string;
};

export class Plugins {
  readonly store: PluginStore;
  private readonly runtime = new PluginRuntime();
  /** Each open folder's plugin files, as last read. */
  private readonly folders = new Map<string, FolderPlugins>();
  private feedCache: { at: number; plugins: FeedPlugin[] } | null = null;
  /** Each folder's plugins' panel pieces, as each last gave them. */
  private readonly panels = new Map<string, Map<string, PanelPiece[]>>();
  /** Each folder's page in front, as its path in the folder. */
  private readonly front = new Map<string, string>();
  /** Each folder's plugins waiting on their agent now, by "folder\0plugin". */
  private readonly working = new Map<string, PanelWorking>();

  constructor(private readonly d: PluginsDeps) {
    this.store = new PluginStore(d.dir);
    this.platform = d.platform ?? "mac";
  }

  readonly platform: PluginPlatform;

  /** Whether a plugin runs where this Anur does. */
  runsHere(p: Pick<FeedPlugin, "platforms">): boolean {
    return !p.platforms || p.platforms.includes(this.platform);
  }

  /** A folder's plugin files, read once, then kept as they're changed here. */
  private async config(folder: string): Promise<FolderPlugins> {
    let c = this.folders.get(folder);
    if (!c) {
      c = await readFolderPlugins(folder);
      this.folders.set(folder, c);
    }
    return c;
  }

  /** The plugins on for a folder, from its own `.anur/plugins/enabled.json`. */
  async onIn(folder: string): Promise<string[]> {
    return [...(await this.config(folder)).on];
  }

  /** The feed's plugins, read at most once a minute. */
  async feed(fresh = false): Promise<FeedPlugin[]> {
    if (!fresh && this.feedCache && Date.now() - this.feedCache.at < 60_000)
      return this.feedCache.plugins;
    const plugins = await readFeed(this.d.feed, this.d.key);
    this.feedCache = { at: Date.now(), plugins };
    return plugins;
  }

  installed(): Promise<Record<string, Installed>> {
    return this.store.load();
  }

  /** A folder's value of a plugin's setting, else its default. */
  value(folder: string, p: FeedPlugin, key: string): Value {
    const set = this.folders.get(folder)?.values[p.id]?.[key];
    if (set !== undefined) return set;
    const def = p.settings.find((s) => s.key === key);
    return def ? def.default : false;
  }

  /** A value the folder keeps for a plugin outside its declared settings, such as a tracker's team. */
  kept(folder: string, id: string, key: string): Value | undefined {
    return this.folders.get(folder)?.values[id]?.[key];
  }

  /** Saves a setting in the folder's `.anur/plugins/<id>.json`. */
  async setValue(folder: string, id: string, key: string, value: Value): Promise<void> {
    const c = await this.config(folder);
    const now = { ...(c.values[id] ?? {}), [key]: value };
    c.values[id] = now;
    await writeValues(folder, id, now);
    this.runtime.settingsChanged(folder, id);
    // A setting drawn in its panel shows its new value.
    const p = this.runtime.runningIn(folder).find((x) => x.id === id);
    if (p?.panel) this.d.panel?.(folder, id, this.panelView(folder, p));
  }

  /** A running plugin's panel as a window draws it; null when it declares none. */
  private panelView(folder: string, p: FeedPlugin): PanelView | null {
    if (!p.panel) return null;
    const pieces = (this.panels.get(folder)?.get(p.id) ?? []).flatMap((piece): PanelPieceView[] => {
      const def =
        piece.type === "setting" || piece.type === "agent"
          ? p.settings.find((x) => x.key === piece.key)
          : undefined;
      if (piece.type === "agent")
        return def?.type === "text"
          ? [{ type: "agent", key: def.key, value: String(this.value(folder, p, def.key)) }]
          : [];
      if (piece.type !== "setting") return [piece];
      if (!def) return [];
      return [
        {
          type: "setting",
          key: def.key,
          kind: def.type,
          label: def.label,
          ...(def.detail ? { detail: def.detail } : {}),
          ...(def.type === "choice" ? { choices: def.choices } : {}),
          value: this.value(folder, p, def.key),
          ...(piece.needs ? { needs: piece.needs } : {}),
          ...(def.type === "text" && def.multiline ? { multiline: true } : {}),
        },
      ];
    });
    const working = this.working.get(`${folder}\0${p.id}`);
    return {
      plugin: p.id,
      name: p.panel.name,
      icon: p.panel.icon,
      pieces,
      ...(working ? { working } : {}),
    };
  }

  /** A plugin's question to its agent, its panel showing the agent at work until it answers. */
  private async askFor(folder: string, p: FeedPlugin, text: string, opts?: AskOpts) {
    const ask = this.d.ask;
    if (!ask) return null;
    const key = `${folder}\0${p.id}`;
    const now: { mine: PanelWorking | null } = { mine: null };
    const redraw = () => {
      if (p.panel && this.runtime.runningIn(folder).some((x) => x.id === p.id))
        this.d.panel?.(folder, p.id, this.panelView(folder, p));
    };
    try {
      return await ask(folder, text, {
        ...opts,
        working: (w) => {
          opts?.working?.(w);
          now.mine = { agent: w.agent, since: now.mine?.since ?? Date.now(), writing: w.writing };
          this.working.set(key, now.mine);
          redraw();
        },
      });
    } catch {
      return null;
    } finally {
      // A later question of the same plugin's is left showing.
      if (now.mine && this.working.get(key) === now.mine) {
        this.working.delete(key);
        redraw();
      }
    }
  }

  /** The panels of the plugins running for a folder. */
  panelsIn(folder: string): PanelView[] {
    return this.runtime.runningIn(folder).flatMap((p) => this.panelView(folder, p) ?? []);
  }

  private pageOf(folder: string): PluginPage | null {
    const rel = this.front.get(folder);
    return rel ? { path: rel, read: () => readFile(path.join(folder, rel), "utf8") } : null;
  }

  /** The page in front changed in a folder's window: `rel` is its path there, null for none. */
  pageChanged(folder: string, rel: string | null): void {
    if ((this.front.get(folder) ?? null) === rel) return;
    if (rel) this.front.set(folder, rel);
    else this.front.delete(folder);
    this.runtime.pageChanged(folder, this.pageOf(folder));
  }

  /** A file a plugin's panel shows now, as bytes for the window; never any other file. */
  async media(
    folder: string,
    id: string,
    file: string,
  ): Promise<{ type: string; base64: string } | { error: string }> {
    const piece = this.panels
      .get(folder)
      ?.get(id)
      ?.find((x) => x.type === "media" && x.file === file);
    if (piece?.type !== "media") return { error: "That file isn't in the panel now." };
    const type = MEDIA_TYPES[piece.kind]?.[path.extname(file).toLowerCase()];
    if (!type) return { error: "Anur can't play that kind of file here." };
    try {
      if ((await stat(file)).size > MEDIA_MAX_BYTES)
        return { error: "That file is too large to play here." };
      return { type, base64: (await readFile(file)).toString("base64") };
    } catch {
      return { error: "That file is gone." };
    }
  }

  /**
   * Starts every plugin the folder has on. One it names that this Mac doesn't
   * have yet, as in a teammate's folder, is installed from the feed first.
   */
  async startFolder(folder: string): Promise<void> {
    this.folders.delete(folder);
    const c = await this.config(folder);
    // A repo already on GitHub, its plugins never chosen: Git on, so it syncs with teammates.
    if (!c.on.includes("git") && !(await pluginsChosen(folder)) && (await onGitHub(folder))) {
      c.on = [...c.on, "git"];
      await writeEnabled(folder, c.on);
      this.d.notify(
        folder,
        "Git is on: this folder is on GitHub, so it syncs with your teammates. Turn it off in Plugins.",
        "info",
      );
    }
    let have = await this.installed();
    for (const id of c.on) {
      if (!have[id]) {
        const got = await this.installFromFeed(id).catch(() => null);
        if (!got) continue;
        have = await this.installed();
        this.d.notify(folder, `Installed ${got.name}, which this folder uses.`, "info");
      }
      const p = have[id];
      if (p)
        await this.start(folder, p).catch((e: unknown) => {
          this.d.notify(
            folder,
            `${p.name} couldn't start: ${e instanceof Error ? e.message : String(e)}`,
            "warn",
          );
        });
    }
  }

  /** The folder's plugin files changed, as after a pull: what's on and how follows them. */
  async reloadFolder(folder: string): Promise<void> {
    const was = this.folders.get(folder);
    if (!was) return;
    const now = await readFolderPlugins(folder);
    this.folders.set(folder, now);
    for (const id of was.on) if (!now.on.includes(id)) await this.stop(folder, id);
    const have = await this.installed();
    for (const id of now.on) {
      const p = have[id];
      if (!p) continue;
      if (!this.runtime.isRunning(folder, id)) await this.start(folder, p).catch(() => undefined);
      else if (JSON.stringify(was.values[id]) !== JSON.stringify(now.values[id]))
        this.runtime.settingsChanged(folder, id);
    }
  }

  /** Whether a plugin's settings stay on this Mac rather than going with the folder. */
  async keptOnMac(folder: string, id: string): Promise<boolean> {
    return (await this.installed())[id]?.personal === true || keptOnMac(folder, id);
  }

  /** A plugin whose settings are the person's own keeps them on this Mac whatever is asked. */
  async setKeptOnMac(folder: string, id: string, onMac: boolean): Promise<void> {
    const personal = (await this.installed())[id]?.personal === true;
    await setKeptOnMac(folder, id, onMac || personal);
  }

  private async installFromFeed(id: string): Promise<Installed> {
    const p = (await this.feed(true)).find((x) => x.id === id);
    if (!p) throw new Error(`The feed has no plugin "${id}".`);
    if (!this.runsHere(p)) throw new Error(`${p.name} isn't made for here.`);
    return this.store.install(p, this.d.feed);
  }

  private async start(folder: string, p: Installed): Promise<void> {
    const file = this.store.fileOf(p.id);
    if (!file || !this.runsHere(p)) return;
    const person = await this.d.person(folder);
    const host = {
      folder,
      inICloud: await inICloud(folder),
      person,
      path: this.d.path,
      setting: ((key: string) => this.value(folder, p, key)) as PluginContext["setting"],
      setSetting: (key: string, value: Value) => this.setValue(folder, p.id, key, value),
      status: (plugin: string, st: PluginStatus | null) => {
        this.d.status(folder, plugin, st);
      },
      panel: (_plugin: string, pieces: PanelPiece[] | null) => {
        const now = this.panels.get(folder) ?? new Map<string, PanelPiece[]>();
        now.set(p.id, pieces ?? []);
        this.panels.set(folder, now);
        this.d.panel?.(folder, p.id, this.panelView(folder, p));
      },
      page: () => this.pageOf(folder),
      voice: this.d.voice ?? {
        ready: () => Promise.resolve(false),
        speak: () => Promise.resolve(null),
      },
      ask: (
        text: string,
        opts?: { timeoutMs?: number; pick?: string; tokens?: (count: number) => void },
      ) => this.askFor(folder, p, text, opts),
      notify: (text: string, tone: "info" | "warn" = "info") => {
        this.d.notify(folder, text, tone);
      },
      filesChanged: () => {
        this.d.filesChanged(folder);
      },
      secret: this.d.secret(p.id),
      openExternal: this.d.openExternal,
      trash: this.d.trash ?? (() => Promise.reject(new Error("There's no Trash here."))),
      ...(this.d.subscribe ? { subscribe: this.d.subscribe } : {}),
    };
    this.panels.get(folder)?.delete(p.id);
    // Its settings are the person's own: out of git before it can write one.
    if (p.personal && !(await keptOnMac(folder, p.id)))
      await setKeptOnMac(folder, p.id, true).catch(() => undefined);
    await this.runtime.start(folder, p, file, host);
    if (p.tracker) this.d.trackersChanged?.(folder);
    // Its icon shows on the ribbon from the start, whatever it has drawn yet.
    if (p.panel) this.d.panel?.(folder, p.id, this.panelView(folder, p));
  }

  /** Stops a plugin for a folder, telling the map when a task tracker went with it. */
  private async stop(folder: string, id: string): Promise<void> {
    const had = this.runtime.trackers(folder).some((t) => t.plugin.id === id);
    const panel = this.runtime.runningIn(folder).some((p) => p.id === id && p.panel);
    await this.runtime.stop(folder, id);
    this.panels.get(folder)?.delete(id);
    this.working.delete(`${folder}\0${id}`);
    if (panel) this.d.panel?.(folder, id, null);
    if (had) this.d.trackersChanged?.(folder);
  }

  /** The task trackers on for a folder (core's `TaskTracker`), each with its plugin. */
  trackers(folder: string): { plugin: FeedPlugin; tracker: TaskTracker }[] {
    return this.runtime.trackers(folder);
  }

  /** Before a folder's window goes: its plugins' quit work, then stop them. */
  async closeFolder(folder: string, ms = 3500): Promise<void> {
    await this.runtime.quitFolder(folder, ms);
    await this.runtime.stopFolder(folder);
    this.panels.delete(folder);
    this.front.delete(folder);
    for (const key of this.working.keys())
      if (key.startsWith(`${folder}\0`)) this.working.delete(key);
  }

  /** Installs from the feed, switches it on for `folder` and starts it, all at once. */
  async install(id: string, folder: string | null): Promise<Installed> {
    const got = await this.installFromFeed(id);
    if (folder) await this.setOn(folder, id, true);
    return got;
  }

  async uninstall(id: string): Promise<void> {
    for (const folder of this.d.openFolders()) {
      await this.stop(folder, id);
      this.d.status(folder, id, null);
    }
    await this.store.uninstall(id);
    // Its sign-in goes with it.
    await this.d.secret(id).set(null);
  }

  /** Switches a plugin on or off in the folder's `.anur/plugins/enabled.json`. */
  async setOn(folder: string, id: string, on: boolean): Promise<void> {
    const installed = (await this.installed())[id];
    // The folder's choice is the team's: switching it on can't come from where it never runs.
    if (on && installed && !this.runsHere(installed))
      throw new Error(`${installed.name} isn't made for here.`);
    const c = await this.config(folder);
    c.on = [...c.on.filter((x) => x !== id), ...(on ? [id] : [])];
    await writeEnabled(folder, c.on);
    if (!on) {
      await this.stop(folder, id);
      this.d.status(folder, id, null);
      return;
    }
    const p = (await this.installed())[id];
    if (p) await this.start(folder, p);
  }

  action(folder: string, id: string, action: string, arg?: string): Promise<string | null> {
    return this.runtime.action(folder, id, action, arg);
  }

  isRunning(folder: string, id: string): boolean {
    return this.runtime.isRunning(folder, id);
  }

  /** Newer versions from the feed, installed and restarted wherever they run. */
  async update(): Promise<string[]> {
    const newer = (await this.store.updatesFrom(await this.feed(true))).filter((p) =>
      this.runsHere(p),
    );
    for (const p of newer) await this.installNewer(p);
    return newer.map((p) => `${p.name} ${p.version}`);
  }

  /** One plugin's newer version, now, as its Update button asks (Settings → Plugins). */
  async updateOne(id: string): Promise<void> {
    const p = (await this.store.updatesFrom(await this.feed(true))).find((x) => x.id === id);
    if (!p) throw new Error("It's up to date.");
    if (!this.runsHere(p)) throw new Error(`${p.name} isn't made for here.`);
    await this.installNewer(p);
  }

  private async installNewer(p: FeedPlugin): Promise<void> {
    await this.store.install(p, this.d.feed);
    const now = (await this.store.load())[p.id];
    for (const folder of this.d.openFolders())
      if (now && this.runtime.isRunning(folder, p.id)) await this.start(folder, now);
  }

  /** Every installed plugin's places to open a folder from, as one list. */
  async openFromList(): Promise<{ plugin: string; label: string; items: OpenFromItem[] }[]> {
    const run = runWith(this.d.path);
    const out = [];
    for (const p of Object.values(await this.installed())) {
      if (!p.openFrom) continue;
      const file = this.store.fileOf(p.id);
      const mod = file ? await loadModule(file) : null;
      if (!mod?.openFrom) continue;
      out.push({ plugin: p.id, label: p.openFrom.label, items: await mod.openFrom.list(run) });
    }
    return out;
  }

  /** Opens one into a new folder under ~/Anur; resolves with the folder, or an error. */
  async openFrom(
    plugin: string,
    id: string,
    base = path.join(homedir(), "Anur"),
  ): Promise<{ folder: string } | { error: string }> {
    const file = this.store.fileOf(plugin);
    const mod = file ? await loadModule(file) : null;
    if (!mod?.openFrom) return { error: "That plugin can't open folders." };
    const name = id.split("/").pop() ?? id;
    const { existsSync } = await import("node:fs");
    let dest = path.join(base, name);
    for (let n = 2; existsSync(dest); n++) dest = path.join(base, `${name}-${String(n)}`);
    const run: PluginContext["run"] = runWith(this.d.path);
    const failed = await mod.openFrom.open(run, id, dest);
    return failed ? { error: failed } : { folder: dest };
  }

  async quitAll(ms: number): Promise<void> {
    await this.runtime.quitAll(ms);
  }
}
