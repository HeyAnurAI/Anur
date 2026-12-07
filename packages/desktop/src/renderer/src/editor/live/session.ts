import type { Awareness } from "y-protocols/awareness";
import { removeAwarenessStates } from "y-protocols/awareness";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";
import { diffSpan, type Kept } from "../outside.ts";
import { colourOf } from "./cursors.ts";
import { joinStep } from "./join.ts";

/**
 * One page's line to the live server (docs/live-typing.md), from the moment
 * the page opens until it closes.
 *
 * The first Mac on a page fills the room from its file. Each later one
 * brings its page level with the room before its typing is passed on: it
 * takes the room's text, and any changes of its own that teammates don't
 * have yet are merged in (`join.ts`). After that the shared text keeps every
 * Mac the same, through a dropped line too.
 */

/** The server's close code for a Mac whose page is from an earlier room (`packages/live`). */
const STALE = 4409;
/** How often a page that couldn't join looks again. */
const LOOK_AGAIN_MS = 10_000;

/** What the session needs of the page it serves. */
export type LivePage = {
  text: () => string;
  /** Make the page's text `text`, as a teammate's change: never on the undo stack. */
  take: (text: string) => void;
  /** Start passing typing both ways, and show teammates' cursors. */
  bind: (ytext: Y.Text, awareness: Awareness, mine: object) => void;
  unbind: () => void;
  /** The page as git last shared it with the team; null when it never did. */
  shared: () => Promise<string | null>;
  /** Typing of this Mac's that the room's version replaced, to offer back. */
  kept: (kept: Kept) => void;
};

export type LiveOptions = {
  host: string;
  /** The team's key for the server; a server on this Mac has none. */
  key: string | null;
  room: string;
  name: string;
  page: LivePage;
};

/** Go live on a page; the returned function leaves. */
export function goLive(o: LiveOptions): () => void {
  let leave: () => void = () => undefined;
  let gone = false;

  /** `dropped` is the page as it was when a line to an earlier room was lost. */
  const start = (dropped: string | null) => {
    const ydoc = new Y.Doc();
    const ytext = ydoc.getText("page");
    const meta = ydoc.getMap<string>("meta");
    const mine = {};
    /** The room this Mac is in: sent on every reconnect, so the server can tell an earlier room's page. */
    let lineage: string | null = null;
    let joined = false;
    let ended = false;
    let claimed: string | null = null;
    let lookAgain: ReturnType<typeof setTimeout> | undefined;
    let atDrop: string | null = null;

    const provider = new YProvider(o.host, o.room, ydoc, {
      party: "page",
      // Two windows on one Mac talk through the server like any two Macs.
      disableBc: true,
      params: () => ({ lineage, ...(o.key ? { key: o.key } : {}) }),
    });
    provider.awareness.setLocalStateField("user", { name: o.name, colour: colourOf(o.name) });

    const bind = () => {
      joined = true;
      lineage = meta.get("lineage") ?? null;
      o.page.bind(ytext, provider.awareness, mine);
    };

    /** The room has text: bring the page and the room level, then pass typing on. */
    const level = async () => {
      clearTimeout(lookAgain);
      const base = dropped ?? (await o.page.shared());
      if (ended || joined) return;
      // From here to `bind` nothing waits, so no letter falls between the two.
      const room = ytext.toJSON();
      const step = joinStep({ room, mine: o.page.text(), base });
      if (step.kind === "hold") {
        lookAgain = setTimeout(() => void level(), LOOK_AGAIN_MS);
        return;
      }
      if (step.kind === "take") {
        o.page.take(step.text);
        const span = diffSpan(room, step.text);
        if (span) {
          ydoc.transact(() => {
            if (span.to > span.from) ytext.delete(span.from, span.to - span.from);
            if (span.insert) ytext.insert(span.from, span.insert);
          }, mine);
        }
        if (step.kept) o.page.kept(step.kept);
      }
      bind();
    };

    /** Ask the server whether to fill the room or wait for the Mac that is filling it. */
    const join = () => {
      if (ended || joined) return;
      if (meta.get("lineage")) {
        void level();
        return;
      }
      claimed = crypto.randomUUID();
      provider.sendMessage(`claim:${claimed}`);
    };

    const onFilled = () => {
      if (!joined && meta.get("lineage")) void level();
    };
    meta.observe(onFilled);

    provider.on("synced", (synced: boolean) => {
      if (synced) join();
    });
    provider.on("custom-message", (message: string) => {
      if (ended || joined) return;
      if (message === "seed" && claimed) {
        const id = claimed;
        ydoc.transact(() => {
          meta.set("lineage", id);
          ytext.insert(0, o.page.text());
        }, mine);
        bind();
      } else if (message === "retry") join();
      // "wait": the room's text is on its way; `onFilled` goes on from there.
    });
    provider.on("status", ({ status }: { status: string }) => {
      if (status === "disconnected") atDrop = ytext.toJSON();
    });
    provider.on("connection-close", (event: CloseEvent | null) => {
      if (event?.code !== STALE || ended) return;
      // The room was started again while this Mac was away: join it as new,
      // merging what was typed here since the line dropped.
      const base = atDrop ?? ytext.toJSON();
      end();
      if (!gone) start(base);
    });

    const end = () => {
      if (ended) return;
      ended = true;
      clearTimeout(lookAgain);
      meta.unobserve(onFilled);
      if (joined) o.page.unbind();
      removeAwarenessStates(provider.awareness, [ydoc.clientID], "left");
      provider.destroy();
      ydoc.destroy();
    };
    leave = end;
  };

  start(null);
  return () => {
    gone = true;
    leave();
  };
}
