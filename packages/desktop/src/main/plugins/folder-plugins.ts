import { PluginHost, PluginRefused, newer, type FeedPlugin } from "@anur/core";
import { FIRST_PARTY, pluginById } from "../../plugins/index.ts";
import type {
  FolderState,
  PluginStatusView,
  Request,
  Response,
} from "../../shared/ipc-contract.ts";
import type { PluginCall } from "../../shared/space-calls.ts";
import { codeRepos } from "../engineering-offer.ts";
import { inICloud } from "../folder/icloud.ts";
import type { ThreadDeps } from "../threads/threads.ts";
import type { Plugins } from "./plugins.ts";

/**
 * Each open folder's plugins, as the Mac app's main and Anur Connect's host
 * (Design - Web Spaces) both keep them: the core plugins on for it, their host, and
 * each plugin's last status.
 */
export class FolderPlugins {
  /** Whether each folder holds code repos, read once per opening. */
  private readonly holdsCode = new Map<string, boolean>();
  /** Each folder's host for its core plugins: their points (context providers, surfaces). */
  private readonly hosts = new Map<string, PluginHost>();
  /** Each folder's plugins' last status, for a window that asks after they reported. */
  readonly statuses = new Map<string, Map<string, PluginStatusView>>();

  constructor(private readonly plugins: () => Plugins) {}

  /** The core plugins on for a folder: Engineering whenever it holds code repos, with no switch. */
  on(folderPath: string): string[] {
    let code = this.holdsCode.get(folderPath);
    if (code === undefined) {
      code = codeRepos(folderPath) > 0;
      this.holdsCode.set(folderPath, code);
    }
    return FIRST_PARTY.map((p) => p.manifest.id).filter((id) => id === "engineering" && code);
  }

  /** A folder opening reads again whether it holds code. */
  forgetCode(): void {
    this.holdsCode.clear();
  }

  async sync(folderPath: string): Promise<PluginHost> {
    let host = this.hosts.get(folderPath);
    if (!host) {
      host = new PluginHost("main");
      this.hosts.set(folderPath, host);
    }
    const want = new Set(this.on(folderPath));
    for (const p of host.plugins()) if (!want.has(p.manifest.id)) await host.unload(p.manifest.id);
    const have = new Set(host.plugins().map((p) => p.manifest.id));
    for (const id of want) {
      const p = pluginById(id);
      if (p && !have.has(id))
        await host.load(p).catch((e: unknown) => {
          if (e instanceof PluginRefused) console.error(`Anur couldn't load ${id}:`, e.message);
          else throw e;
        });
    }
    return host;
  }

  hostFor(folderPath: string): Promise<PluginHost> {
    const host = this.hosts.get(folderPath);
    return host ? Promise.resolve(host) : this.sync(folderPath);
  }

  /** A plugin said how it's doing, or that it's done (null). */
  setStatus(folderPath: string, plugin: string, status: PluginStatusView | null): void {
    const now = this.statuses.get(folderPath) ?? new Map<string, PluginStatusView>();
    if (status) now.set(plugin, status);
    else now.delete(plugin);
    this.statuses.set(folderPath, now);
  }

  /** What a folder's chats are told of its plugins, and how they act through them. */
  forThreads(folderPath: string): NonNullable<ThreadDeps["plugins"]> {
    return {
      ids: () => this.on(folderPath),
      context: async (rel, section) => {
        const host = await this.hostFor(folderPath);
        return Promise.all(
          host.contextProviders().map(async (c) => ({
            label: c.label,
            lines: await c.provide({ folder: folderPath, doc: rel, section }).catch(() => []),
          })),
        );
      },
      standard: async () => {
        const plugins = this.plugins();
        const installed = await plugins.installed();
        const on = await plugins.onIn(folderPath);
        return on.flatMap((id) => {
          const p = installed[id];
          if (!p || !plugins.isRunning(folderPath, id)) return [];
          const status = this.statuses.get(folderPath)?.get(id)?.text ?? null;
          return [{ id, name: p.name, what: p.what, status, actions: p.actions }];
        });
      },
      act: (id, action) => this.plugins().action(folderPath, id, action),
    };
  }
}

export type PluginHandlers = {
  [C in PluginCall]: (request: Request<C>, client: number) => Response<C> | Promise<Response<C>>;
};

/**
 * Plugins' requests, answered for the folder a window has open: the core plugins on for
 * it, and the plugins from Anur's feed, installed and switched on per folder.
 */
export function pluginRequests(h: {
  folderOf: (client: number) => FolderState | null;
  folderPlugins: FolderPlugins;
  plugins: () => Plugins;
}): PluginHandlers {
  const fp = h.folderPlugins;
  return {
    "plugins:list": (_, client) => {
      const folder = h.folderOf(client);
      const on = folder ? fp.on(folder.path) : [];
      return {
        folder: folder?.path ?? null,
        plugins: FIRST_PARTY.map((p) => ({
          id: p.manifest.id,
          name: p.manifest.name,
          what: p.manifest.what,
          on: on.includes(p.manifest.id),
        })),
      };
    },
    "plugin:statuses": (_, client) => {
      const folder = h.folderOf(client);
      const now = folder ? fp.statuses.get(folder.path) : undefined;
      return {
        items: [...(now?.entries() ?? [])].map(([plugin, status]) => ({ plugin, status })),
      };
    },
    "plugin:action": async ({ id, action, arg }, client) => {
      const folder = h.folderOf(client);
      if (!folder) return { message: "Open a folder first." };
      return { message: await h.plugins().action(folder.path, id, action, arg) };
    },
    "plugin:panels": (_, client) => {
      const folder = h.folderOf(client);
      return { items: folder ? h.plugins().panelsIn(folder.path) : [] };
    },
    "plugin:media": async ({ id, file }, client) => {
      const folder = h.folderOf(client);
      const got = folder ? await h.plugins().media(folder.path, id, file) : null;
      if (!got || "error" in got)
        return { kind: "none", reason: got?.error ?? "Open a folder first." };
      return { kind: "media", ...got };
    },
    "plugin:settings": async ({ id }, client) => {
      const folder = h.folderOf(client);
      const plugins = h.plugins();
      const p = (await plugins.installed())[id];
      if (!folder || !p) return { values: {}, onMac: false };
      return {
        values: Object.fromEntries(
          p.settings.map((x) => [x.key, plugins.value(folder.path, p, x.key)]),
        ),
        onMac: await plugins.keptOnMac(folder.path, id),
      };
    },
    "plugin:set-setting": async ({ id, key, value }, client) => {
      const folder = h.folderOf(client);
      if (folder) await h.plugins().setValue(folder.path, id, key, value);
      return {};
    },
    "plugin:keep-on-mac": async ({ id, onMac }, client) => {
      const folder = h.folderOf(client);
      if (folder?.mode === "writable") await h.plugins().setKeptOnMac(folder.path, id, onMac);
      return {};
    },
    "market:list": async ({ fresh }, client) => {
      const folder = h.folderOf(client);
      const plugins = h.plugins();
      const shown = (p: FeedPlugin) => ({
        id: p.id,
        name: p.name,
        what: p.what,
        version: p.version,
        // A setting its panel shows isn't listed in Settings as well.
        settings: p.settings
          .filter((x) => !x.panel)
          .map((x) => ({
            type: x.type,
            key: x.key,
            label: x.label,
            ...(x.detail ? { detail: x.detail } : {}),
            ...(x.type === "choice" ? { choices: x.choices } : {}),
          })),
        personal: p.personal,
        actions: p.actions,
        openFrom: p.openFrom,
        tracker: p.tracker ? { name: p.tracker.name, place: p.tracker.place } : null,
        icon: p.icon ?? p.panel?.icon ?? p.tracker?.icon ?? p.id,
        platforms: p.platforms ?? null,
        // Every feed plugin is Anur's own (kind "standard"); community ones, when they come, won't be.
        verified: true,
        panel: p.panel !== null,
      });
      let fromFeed: FeedPlugin[] = [];
      let error: string | null = null;
      try {
        fromFeed = await plugins.feed(fresh === true);
      } catch (e) {
        error = e instanceof Error ? e.message : "Anur couldn't reach its plugin feed.";
      }
      const feed = fromFeed.map((p) => ({ ...shown(p), newer: null }));
      // An installed plugin the feed has a newer version of, one this Anur can run here: Update.
      const installed = Object.values(await plugins.installed()).map((p) => {
        const out = fromFeed.find((f) => f.id === p.id);
        return {
          ...shown(p),
          newer: out && newer(out.version, p.version) && plugins.runsHere(out) ? out.version : null,
        };
      });
      return {
        feed,
        installed,
        on: folder ? await plugins.onIn(folder.path) : [],
        platform: plugins.platform,
        error,
        inICloud: folder ? await inICloud(folder.path) : false,
      };
    },
    "market:install": async ({ id }, client) => {
      const folder = h.folderOf(client);
      try {
        await h.plugins().install(id, folder?.mode === "writable" ? folder.path : null);
        return { error: null };
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) };
      }
    },
    "market:update": async ({ id }) => {
      try {
        await h.plugins().updateOne(id);
        return { error: null };
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) };
      }
    },
    "market:uninstall": async ({ id }) => {
      try {
        await h.plugins().uninstall(id);
        return { error: null };
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) };
      }
    },
    "market:set": async ({ id, on }, client) => {
      const folder = h.folderOf(client);
      if (id && on !== undefined) {
        if (!folder) return { error: "Open a folder first: plugins are switched on per folder." };
        try {
          await h.plugins().setOn(folder.path, id, on);
        } catch (e) {
          return { error: e instanceof Error ? e.message : String(e) };
        }
      }
      return { error: null };
    },
  };
}
