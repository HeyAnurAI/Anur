import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { Channel, EventName, EventPayload, Response } from "../shared/ipc-contract.ts";
import { guarded, IpcRefused, type Handler } from "../main/ipc.ts";
import { FolderService } from "../main/folder/folder-service.ts";
import { inOrder } from "../main/folder/in-order.ts";
import { readRecent } from "../main/folder/recent.ts";
import { spaceAbove } from "../main/folder/spaces.ts";
import { SpaceRequests } from "../main/folder/space-requests.ts";

/**
 * A space's requests answered for Anur Connect's page (Design - Web Spaces §4),
 * over the agent host's stdio, with the Mac app's own code. Only folders the
 * person chose in Connect's own picker open: they are Connect's list of
 * folders opened before, in its data folder, and the page can't add one.
 */

/** The requests Connect answers for its page, by the Mac app's names. */
export const HOST_SPACE_CHANNELS = [
  "folder:current",
  "doc:open",
  "doc:shown",
  "doc:kept",
  "doc:save",
  "spaces:list",
  "spaces:forget",
  "spaces:open",
] as const satisfies readonly Channel[];
type HostChannel = (typeof HOST_SPACE_CHANNELS)[number];

/** From Connect: a page's request, a folder its picker chose, or a page gone. */
export type ToSpaceHost =
  | { type: "space-call"; client: number; id: string; channel: string; request: unknown }
  /** The folder Connect's picker chose for a page's `folder:choose`; null when cancelled. */
  | { type: "space-chosen"; client: number; id: string; path: string | null }
  | { type: "space-close"; client: number };

/** To Connect: an answer by the request's `id`, or an event for one page. */
export type FromSpaceHost =
  | { type: "space-reply"; id: string; response: unknown }
  | { type: "space-reply"; id: string; error: string }
  | { type: "space-event"; client: number; event: EventName; payload: unknown };

export const isSpaceMessage = (m: { type: string }): m is ToSpaceHost =>
  m.type === "space-call" || m.type === "space-chosen" || m.type === "space-close";

/** Where the Mac app keeps folder locks, so Connect never opens a folder it has open. */
export const macAppLocks = (home = homedir()) =>
  path.join(home, "Library", "Application Support", "Anur Desktop");

export function spaceHost(options: {
  /** Connect's data folder: its list of chosen folders lives here. */
  dataDir: string;
  /** Where folder locks live, shared with the Mac app. */
  lockDir: string;
  /** The person's home, for which folders count as synced. */
  home?: string;
  out: (m: FromSpaceHost) => void;
}) {
  const { dataDir, out } = options;
  const folders = new FolderService(dataDir, options.home ?? homedir(), options.lockDir);
  const space = new SpaceRequests(folders, {
    send: <E extends EventName>(client: number, event: E, payload: EventPayload<E>) => {
      out({ type: "space-event", client, event, payload });
    },
  });

  /** A folder only when the person chose it in Connect: on its list, by real path. */
  async function chosen(asked: string): Promise<string | null> {
    const real = await realpath(asked).catch(() => null);
    if (!real) return null;
    const list = await readRecent(dataDir).catch(() => []);
    const reals = await Promise.all(list.map((p) => realpath(p).catch(() => p)));
    return reals.includes(real) ? real : null;
  }

  /**
   * Open `real` for a page, never a wider folder: a folder inside another space
   * would open that space, which the person didn't choose.
   */
  async function open(client: number, real: string) {
    const above = await spaceAbove(real);
    if (above && above !== real)
      return {
        kind: "refused" as const,
        reason: `${path.basename(real)} is part of the ${path.basename(above)} space. Choose ${path.basename(above)} to open it.`,
      };
    space.close(client);
    const r = await folders.open(client, real);
    if (r.kind === "opened") {
      space.watchFolder(client, r.folder);
      out({ type: "space-event", client, event: "folder:changed", payload: r.folder });
    }
    return r;
  }

  const handlers: { [C in HostChannel]: Handler<C> } = {
    "folder:current": (req, { webContentsId }) =>
      space.handlers["folder:current"](req, webContentsId),
    "doc:open": (req, { webContentsId }) => space.handlers["doc:open"](req, webContentsId),
    "doc:shown": (req, { webContentsId }) => space.handlers["doc:shown"](req, webContentsId),
    "doc:kept": (req, { webContentsId }) => space.handlers["doc:kept"](req, webContentsId),
    "doc:save": (req, { webContentsId }) => space.handlers["doc:save"](req, webContentsId),
    "spaces:list": () => space.list(dataDir),
    "spaces:forget": ({ path: at }) => space.forget(dataDir, at),
    "spaces:open": async ({ path: at }, { webContentsId }) => {
      const real = await chosen(at);
      if (!real) return { error: "Choose this folder in Anur Connect first." };
      if (folders.current(webContentsId)?.path === real) return { error: null };
      const r = await open(webContentsId, real);
      if (r.kind === "elsewhere") return { error: "It's open in another tab." };
      if (r.kind === "refused") return { error: r.reason };
      return { error: r.kind === "opened" ? null : "It couldn't be opened." };
    },
  };
  const served = new Map(
    HOST_SPACE_CHANNELS.map((c) => [
      c,
      guarded(c, handlers[c] as Handler<typeof c>, () => true) as (
        sender: { webContentsId: number; frameUrl: string | null },
        raw: unknown,
      ) => Promise<unknown>,
    ]),
  );

  const queue = inOrder();
  /** One page's messages run in the order it sent them, as a page awaits each in turn. */
  function handle(m: ToSpaceHost): Promise<void> {
    return queue(String(m.client), () => run(m));
  }

  async function run(m: ToSpaceHost): Promise<void> {
    if (m.type === "space-close") {
      space.close(m.client);
      await folders.close(m.client);
      return;
    }
    if (m.type === "space-chosen") {
      const response = await choose(m.client, m.path);
      out({ type: "space-reply", id: m.id, response });
      return;
    }
    const serve = served.get(m.channel as HostChannel);
    if (!serve) {
      out({ type: "space-reply", id: m.id, error: `Anur Connect doesn't answer ${m.channel}.` });
      return;
    }
    try {
      const response = await serve({ webContentsId: m.client, frameUrl: null }, m.request);
      out({ type: "space-reply", id: m.id, response });
    } catch (e) {
      const error = e instanceof IpcRefused ? e.message : `${m.channel} failed: ${String(e)}`;
      out({ type: "space-reply", id: m.id, error });
    }
  }

  /** A folder Connect's picker chose: it joins the list as it opens, as `folder:choose` answers. */
  async function choose(client: number, picked: string | null): Promise<Response<"folder:choose">> {
    if (picked === null) return { kind: "cancelled" };
    const real = await realpath(picked).catch(() => null);
    if (!real) return { kind: "refused", reason: `${picked} can't be read.` };
    const r = await open(client, real);
    if (r.kind === "opened") return { kind: "opened", folder: r.folder };
    if (r.kind === "elsewhere") return { kind: "elsewhere" };
    if (r.kind === "cancelled") return { kind: "cancelled" };
    return r;
  }

  return {
    handle,
    /** Connect is going: every page's folder lock is let go. */
    async stopAll(): Promise<void> {
      space.stopAll();
      await folders.closeAll();
    },
  };
}

export type SpaceHost = ReturnType<typeof spaceHost>;
