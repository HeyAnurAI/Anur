/**
 * Task trackers on the web map: the Mac's own sync (`Trackers`), run in the
 * browser over the one map this page holds, with Linear signed in here.
 * Tokens, the team for new issues and what both sides last agreed are kept in
 * this browser; the issue links and marks are the map's own.
 */
import type { FeedPlugin, TaskTracker, TrackerIssue, TrackerStatus } from "@anur/core";
import { issueDescription } from "@anur/core";
import {
  Trackers,
  linkedHeadings,
  type Agreed,
  type Home,
} from "../../desktop/src/main/trackers/trackers.ts";
import { linear, type LinearHost, type SignIn } from "../../../plugins/linear/src/tracker.ts";
import { FILE } from "./agent-changes.ts";
import type { Session, Shown } from "./session.ts";

/** The one "folder" the sync knows on the web: this page's map. */
const HERE = "web";
const KEYS = {
  tokens: "anur.linear.tokens",
  home: "anur.linear.home",
  agreed: "anur.tracker-agreed",
};
/** How often linked issues are read again while the page is in front. */
const EVERY_MS = 5 * 60_000;

const PLUGIN = {
  id: "linear",
  name: "Linear",
  tracker: { name: "Linear", icon: "linear", place: "team" },
} as FeedPlugin;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Emit = (event: string, payload: object) => void;

export type WebTrackers = ReturnType<typeof webTrackers>;

/** What the sync needs of the page's map: its text and headings, and the marks beside them. */
export type TrackedMap = {
  get: () => Pick<Shown, "text" | "tree">;
  store: Pick<Session["store"], "read" | "mark" | "people" | "setPerson">;
};

export function webTrackers(
  session: TrackedMap,
  emit: Emit,
  opts: {
    signIn: SignIn;
    store?: Store;
    host?: Partial<LinearHost>;
    by?: () => string;
    /** A stand-in for Linear, as tests use. */
    tracker?: TaskTracker;
  },
) {
  const store = opts.store ?? window.localStorage;
  const read = (key: string): unknown => {
    try {
      return JSON.parse(store.getItem(key) ?? "null");
    } catch {
      return null;
    }
  };
  const keep = (key: string, value: unknown) => {
    if (value === null) store.removeItem(key);
    else store.setItem(key, JSON.stringify(value));
  };
  const tracker =
    opts.tracker ??
    linear(
      {
        secret: {
          get: () => Promise.resolve(store.getItem(KEYS.tokens)),
          set: (v) => {
            if (v === null) store.removeItem(KEYS.tokens);
            else store.setItem(KEYS.tokens, v);
            return Promise.resolve();
          },
        },
        ...opts.host,
      },
      opts.signIn,
    );
  const by = opts.by ?? (() => "");
  let stamp = 0;

  const trackers = new Trackers({
    running: () => [{ plugin: PLUGIN, tracker }],
    docs: () => (session.get().text ? [FILE] : []),
    // The map's headings, with the marks kept beside them as the map reads them.
    read: () => {
      const text = session.get().text;
      if (text === null) return Promise.resolve(null);
      const { ids, marks } = session.store.read();
      const linked = linkedHeadings(text, FILE, (i) => {
        const id = ids[i];
        return id ? marks[id] : undefined;
      });
      stamp++;
      return Promise.resolve({ stamp: String(stamp), linked });
    },
    write: (_f, _rel, patches) => {
      const tree = session.get().tree;
      if (!tree) return Promise.resolve(false);
      const { ids } = session.store.read();
      let wrote = false;
      for (const [i, s] of tree.sections.entries()) {
        const id = ids[i];
        const patch = s.marks?.issue ? patches.get(s.marks.issue) : undefined;
        if (!id || !patch || i === 0) continue;
        // Only the fields the issue changed: an absent one stays as the map has it.
        session.store.mark(
          id,
          Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
        );
        wrote = true;
      }
      if (wrote) emit("map:marks-changed", { path: FILE });
      return Promise.resolve(wrote);
    },
    changed: () => {
      emit("tracker:changed", {});
    },
    home: () => read(KEYS.home) as Home | null,
    setHome: (_f, _p, home) => {
      keep(KEYS.home, home);
      return Promise.resolve();
    },
    ownerKey: (_f, person) => {
      const name = person.name.trim();
      if (!name) return Promise.resolve(null);
      const hit = session.store.people().find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (hit) return Promise.resolve(hit.name);
      session.store.setPerson(name, null);
      emit("people:changed", {});
      return Promise.resolve(name);
    },
    ownerPerson: (_f, key) => Promise.resolve({ name: key, email: null }),
    loadAgreed: () => Promise.resolve((read(KEYS.agreed) as Record<string, Agreed> | null) ?? {}),
    saveAgreed: (_f, agreed) => {
      keep(KEYS.agreed, agreed);
      return Promise.resolve();
    },
    told: (_f, text) => {
      emit("plugin:notify", { plugin: "", text, tone: "info" });
    },
    addPeople: (_f, names) => {
      const known = new Set(session.store.people().map((p) => p.name.toLowerCase()));
      const added = names.filter((n) => !known.has(n.toLowerCase()));
      for (const name of added) session.store.setPerson(name, null);
      if (added.length) emit("people:changed", {});
      return Promise.resolve();
    },
  });

  /** A new issue's description, from the box it's made from, as the Mac writes it. */
  const describe = (from: { text: string; path: string[] }) => {
    const tree = session.get().tree;
    if (!tree || from.text !== session.get().text) return "";
    const index = tree.sections.findIndex(
      (s) => s.path.length === from.path.length && s.path.every((p, i) => p === from.path[i]),
    );
    return index > 0 ? issueDescription(from.text, tree, index, null) : "";
  };
  const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

  return {
    /** The calls the map makes of the Mac's main process for its trackers. */
    calls: {
      "tracker:view": async ({ urls }: { urls: string[] }) => {
        void trackers.sync(HERE);
        return trackers.view(HERE, urls);
      },
      "tracker:connect": async () => {
        try {
          return {
            connected: (await trackers.connect(HERE, "linear", by())).connected,
            error: null,
          };
        } catch (e) {
          return { connected: false, error: why(e) };
        }
      },
      "tracker:disconnect": async () => ({
        ok: await trackers.disconnect(HERE, "linear").then(
          () => true,
          () => false,
        ),
      }),
      "tracker:create": async (r: {
        plugin: string;
        title: string;
        place: string;
        from?: { doc: string; text: string; path: string[] };
      }): Promise<{ issue: TrackerIssue | null; error: string | null }> => {
        try {
          const description = r.from ? describe(r.from) : "";
          return {
            issue: await trackers.create(
              HERE,
              r.plugin,
              r.title,
              r.place,
              description ? { description } : undefined,
            ),
            error: null,
          };
        } catch (e) {
          return { issue: null, error: why(e) };
        }
      },
      "tracker:set-status": async ({ url, status }: { url: string; status: TrackerStatus }) => {
        try {
          await trackers.setStatus(HERE, url, status);
          return { ok: true, error: null };
        } catch (e) {
          return { ok: false, error: why(e) };
        }
      },
      "tracker:search": async ({ plugin, query }: { plugin: string; query: string }) => {
        try {
          return { issues: await trackers.search(HERE, plugin, query), error: null };
        } catch (e) {
          return { issues: [], error: why(e) };
        }
      },
      "tracker:set-home": async ({ plugin, place }: { plugin: string; place: string }) => {
        try {
          await trackers.setHome(HERE, plugin, place, by());
          emit("people:changed", {});
          return { error: null };
        } catch (e) {
          return { error: why(e) };
        }
      },
      "tracker:sync": async () => {
        await trackers.sync(HERE, true);
        return { ok: true };
      },
    },
    /** A mark or a link changed on the map: its issue hears in seconds. */
    soon: () => {
      if (session.get().text?.includes("](https://")) trackers.soon(HERE);
    },
    /** Reads linked issues again every five minutes while the page is in front, and on coming back. */
    keepInStep: (win: Window = window) => {
      const now = () => {
        if (win.document.visibilityState === "visible") void trackers.sync(HERE);
      };
      const timer = win.setInterval(now, EVERY_MS);
      win.addEventListener("focus", now);
      return () => {
        win.clearInterval(timer);
        win.removeEventListener("focus", now);
      };
    },
  };
}
