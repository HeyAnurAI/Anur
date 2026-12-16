/**
 * A doc in a folder on the Mac, open as the web map (Design - Web Spaces): its text
 * is read from the file through Anur Connect, and the map's edits are written back
 * with `doc:save`, only over the bytes last read, as the Mac app's page does. A
 * change made on the Mac comes in as `doc:changed`.
 */
import type { Response } from "../../desktop/src/shared/ipc-contract.ts";
import type { Saved } from "./saved.ts";

type Doc = NonNullable<Saved["doc"]>;
type Opened = Extract<Response<"doc:open">, { kind: "doc" }>;

/** How long typing rests before the file is written. */
export const SAVE_MS = 600;

/**
 * What a doc's map does with its file, read on opening: `send` the map's text
 * over it, `take` the file's, or nothing when they already agree. The map's
 * own text wins only when the file is as it was last read here.
 */
export function onRead(doc: Doc, map: string, file: Opened): "same" | "send" | "take" | "lost" {
  if (map === file.text) return "same";
  if (!doc.dirty) return "take";
  if (doc.hash === file.hash && file.mode === "editable") return "send";
  // Changed on the Mac while the map had its own edits: the file's text wins, and they're told.
  return "lost";
}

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

export function docSync(io: DocSyncIo, saveMs = SAVE_MS) {
  let ready = false;
  let readOnly = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The text the map has from the file, so a change that isn't the person's is told apart. */
  let fromFile: string | null = null;
  let saving = false;

  const docNow = () => io.doc();
  const update = (next: Partial<Doc>) => {
    const d = docNow();
    if (d) io.setDoc({ ...d, ...next });
  };
  const take = (text: string, hash: string) => {
    fromFile = text;
    io.replace(text);
    update({ hash, dirty: false });
  };

  async function read(): Promise<void> {
    const d = docNow();
    if (!d) return;
    const opened = (await io.call("doc:open", { path: d.path })) as Response<"doc:open">;
    if (opened.kind === "failed") {
      io.tell(`${d.path} couldn't be read: ${opened.reason}`);
      return;
    }
    readOnly = opened.mode !== "editable";
    const now = io.text() ?? "";
    const what = onRead(d, now, opened);
    if (what === "send") {
      fromFile = null;
      update({ hash: opened.hash });
      await save();
    } else if (what === "take" || what === "lost") {
      if (what === "lost")
        io.tell(
          `${d.path} changed on your Mac while you were away; the map shows it as it is now.`,
        );
      take(opened.text, opened.hash);
    } else {
      fromFile = now;
      update({ hash: opened.hash, dirty: false });
    }
  }

  async function save(): Promise<void> {
    const d = docNow();
    const text = io.text();
    if (!ready || !d || text === null || readOnly || saving) return;
    if (!d.dirty && text === fromFile) return;
    saving = true;
    try {
      const r = (await io.call("doc:save", {
        path: d.path,
        text,
        base: d.hash ?? "",
      })) as Response<"doc:save">;
      if (r.kind === "saved") {
        // Typed again while it was written: that waits for the next save.
        fromFile = text;
        update({ hash: r.hash, dirty: io.text() !== text });
      } else if (r.kind === "changed") {
        io.tell(`${d.path} changed on your Mac; the map shows it as it is now.`);
        update({ dirty: false });
        await read();
      } else io.tell(`${d.path} couldn't be saved: ${r.reason}`);
    } catch {
      // Connect went: the edit stays dirty, and goes over when it's back.
    } finally {
      saving = false;
    }
    if (docNow()?.dirty) soon();
  }

  function soon() {
    clearTimeout(timer);
    timer = setTimeout(() => void save(), saveMs);
  }

  /** The text last seen, so a change to anything else on the map isn't taken for an edit. */
  let seen = io.text();
  const stopText = io.onText(() => {
    const text = io.text();
    if (text === seen) return;
    seen = text;
    if (text === null || text === fromFile) return;
    if (!docNow()?.dirty) update({ dirty: true });
    soon();
  });
  const stopEvents = io.onEvent((channel, payload) => {
    const d = docNow();
    if (!d || channel !== "doc:changed") return;
    const c = payload as { kind: string; path: string; text?: string; hash?: string };
    if (c.path !== d.path) return;
    if (c.kind === "gone") {
      ready = false;
      io.tell(`${d.path} was moved or deleted on your Mac.`);
      return;
    }
    if (c.kind === "changed" && c.text !== undefined && c.hash !== undefined) {
      if (d.dirty) io.tell(`${d.path} changed on your Mac; the map shows it as it is now.`);
      clearTimeout(timer);
      take(c.text, c.hash);
    }
  });

  return {
    /**
     * Connect is on: open the doc's folder, read the doc, and save what the map has
     * that the file doesn't. Again after each reconnect.
     */
    async connected(): Promise<void> {
      const d = docNow();
      if (!d) return;
      ready = false;
      try {
        const r = (await io.call("spaces:open", { path: d.space })) as Response<"spaces:open">;
        if (r.error) {
          io.tell(`${d.space} couldn't open: ${r.error}`);
          return;
        }
        ready = true;
        await read();
      } catch (e) {
        io.tell(e instanceof Error ? e.message : String(e));
      }
    },
    disconnected() {
      ready = false;
      clearTimeout(timer);
    },
    stop() {
      clearTimeout(timer);
      stopText();
      stopEvents();
    },
  };
}
