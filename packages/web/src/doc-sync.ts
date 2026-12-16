/**
 * A doc in a folder on the Mac, open as the web map (Design - Web Spaces). Saving
 * and following the file are the Mac app's page's own: its `Autosaver`
 * (editor/autosave.ts) writes over the bytes last read, and `mergeOutside`
 * (editor/outside.ts) folds a change made on the Mac into unsaved typing. What
 * is the web's alone: the folder opens once Anur Connect answers, again after
 * each reconnect, and the text last read is kept, so typing done while Connect
 * was away is merged and saved when it's back.
 */
import { Autosaver, type SaveStatus } from "../../desktop/src/renderer/src/editor/autosave.ts";
import { mergeOutside } from "../../desktop/src/renderer/src/editor/outside.ts";
import type { EventPayload, Response } from "../../desktop/src/shared/ipc-contract.ts";
import type { Saved } from "./saved.ts";

type Doc = NonNullable<Saved["doc"]>;

export type DocSyncIo = {
  call: (channel: string, request: Record<string, unknown>) => Promise<unknown>;
  onEvent: (listen: (channel: string, payload: unknown) => void) => () => void;
  text: () => string | null;
  replace: (text: string) => void;
  doc: () => Doc | undefined;
  setDoc: (doc: Doc) => void;
  /** Watch the map's text change, for any reason. */
  onText: (listen: () => void) => () => void;
  tell: (text: string) => void;
};

export function docSync(io: DocSyncIo, delayMs?: number) {
  let saver: Autosaver | null = null;
  /** Saving stops on purpose (a doc Anur only reads, or one gone): said once, by whoever stops it. */
  let quiet = false;
  const stop = (s: Autosaver, why: string) => {
    quiet = true;
    s.stop(why);
    quiet = false;
  };
  const path = () => io.doc()?.path ?? "";
  const textNow = () => io.text() ?? "";

  /** The text last read or written, kept with the map for after a reconnect. */
  const keepSaved = () => {
    const d = io.doc();
    if (d && saver && d.saved !== saver.saved) io.setDoc({ ...d, saved: saver.saved });
  };

  /** The file is now `text`: fold it in, as the Mac app's page does, keeping typing on other lines. */
  function fold(text: string, hash: string) {
    if (!saver) return;
    const mine = textNow();
    if (text !== mine) {
      const merged = mergeOutside(saver.saved, mine, text);
      io.replace(merged.text);
      if (merged.clash)
        io.tell(
          `${path()} changed on your Mac where you were typing. The file's version is on the map.`,
        );
    }
    saver.rebase(hash, text);
    keepSaved();
  }

  const onStatus = (status: SaveStatus, detail: string | null) => {
    keepSaved();
    if ((status === "failed" || status === "changed-outside") && detail && saver && !quiet)
      io.tell(`${path()} couldn't be saved: ${detail}`);
  };

  /** Read the doc and follow it, from the text last read before. */
  async function follow(): Promise<void> {
    const kept = io.doc();
    if (!kept) return;
    // A doc's map from before `saved` was kept counts as never read.
    const d = { ...kept, saved: typeof kept.saved === "string" ? kept.saved : null };
    const opened = (await io.call("doc:open", { path: d.path })) as Response<"doc:open">;
    if (opened.kind === "failed") {
      io.tell(`${d.path} couldn't be read: ${opened.reason}`);
      return;
    }
    // Never read before: the map is the file's.
    if (d.saved === null) io.replace(opened.text);
    const s = new Autosaver(opened.hash, {
      save: (text, base) =>
        io.call("doc:save", { path: d.path, text, base }) as Promise<Response<"doc:save">>,
      text: textNow,
      composing: () => false,
      onStatus,
      onConflict: () => {
        void io.call("doc:open", { path: d.path }).then((r) => {
          const again = r as Response<"doc:open">;
          if (again.kind === "doc") fold(again.text, again.hash);
        });
      },
      ...(delayMs === undefined ? {} : { delayMs }),
    });
    saver = s;
    if (opened.mode !== "editable") {
      stop(s, opened.note ?? "Anur only reads this doc.");
      return;
    }
    // From what was read last time, so typing done since is merged with the file as it is now.
    if (d.saved !== null) s.rebase(opened.hash, d.saved);
    fold(opened.text, opened.hash);
  }

  const stopText = io.onText(() => {
    saver?.changed();
  });
  const stopEvents = io.onEvent((channel, payload) => {
    if (channel !== "doc:changed" || !saver) return;
    const c = payload as EventPayload<"doc:changed">;
    if (c.path !== path()) return;
    if (c.kind === "changed") fold(c.text, c.hash);
    else if (c.kind === "gone") {
      stop(saver, `${c.path} was moved or deleted on your Mac.`);
      io.tell(`${c.path} was moved or deleted on your Mac.`);
    } else {
      stop(saver, c.reason);
      io.tell(`${c.path} can't be read now: ${c.reason}`);
    }
  });

  return {
    /** Connect is on: open the doc's folder, then read and follow the doc. Again after each reconnect. */
    async connected(): Promise<void> {
      const d = io.doc();
      if (!d) return;
      try {
        const r = (await io.call("spaces:open", { path: d.space })) as Response<"spaces:open">;
        if (r.error) {
          io.tell(`${d.space} couldn't open: ${r.error}`);
          return;
        }
        await follow();
      } catch (e) {
        io.tell(e instanceof Error ? e.message : String(e));
      }
    },
    /** Connect went: nothing is saved until it's back, and typing meanwhile is merged then. */
    disconnected() {
      const s = saver;
      saver = null;
      void s?.hold();
    },
    stop() {
      void saver?.hold();
      saver = null;
      stopText();
      stopEvents();
    },
  };
}
