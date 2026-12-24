import { defaultKeymap, historyKeymap } from "@codemirror/commands";
import type { UseAllAsk } from "../layout/use-all.ts";
import { chatDid, docHistory, redoStep, undoStep, type ChatStepEvent } from "./map-history.ts";
import { listenForChatSteps } from "./chat-undo.ts";
import { offscreenArrowKeymap } from "./offscreen-arrows.ts";
import { Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import {
  applyPart,
  conflictsIn,
  merge3,
  rejectHunks,
  rewriteLinks,
  type PreviewPart,
  type SectionTree,
} from "@anur/core";
import { useEffect, useRef, useState } from "react";
import type { Response, ThreadView } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { TERMINAL_EDIT, UNSAVED_EDIT } from "../../../shared/agents.ts";
import { CloseIcon } from "../regions/Icons.tsx";
import { NoticeBar } from "../regions/NoticeBar.tsx";
import { Autosaver, type SaveStatus, SAVE_RETRY_EVENT } from "./autosave.ts";

/** Every open page's saver: a run saves them first (saveOpenDocs). */
const openSavers = new Set<Autosaver>();

/**
 * Saves what's typed in every open doc, before something else writes the file.
 * A run sets its box's status on disk as it starts: a name typed just before
 * (a task written with /execute) must be in the file by then, or the two clash
 * on one line and the file's side wins (found 2026-12-04).
 */
export async function saveOpenDocs(): Promise<void> {
  await Promise.all(
    [...openSavers].map((s) => (s.dirty && !s.failed ? s.flush() : Promise.resolve())),
  );
}
import { pagePath } from "./bases/base-widget.ts";
import { pageUpdates } from "./page-updates.ts";
import { landedUndo, spanOf, trackSpan } from "./landed-undo.ts";
import { markdownEditing } from "./editing.ts";
import type { ClickedLink } from "./link-click.ts";
import { knownDocs, livePreview } from "./live-preview/live-preview.ts";
import { restoreFolds, sectionFolding } from "./fold/section-fold.ts";
import { formatBar } from "./format-bar.ts";
import { tableWidthsOf } from "./table/table-widths.ts";
import { livePreviewTheme } from "./live-preview/style.ts";
import { pageOutline } from "./live-preview/outline.ts";
import { onlyMarksDiffer, pageMarks, pageMarksOf, setPageMarks } from "./page-marks.ts";
import { fixHunks, withFixes } from "../layout/check-fixes.ts";
import {
  type Camera,
  cameraPlace,
  dropCamera,
  provideCamera,
  SHOWN_MS,
  type CameraTone,
} from "../layout/map-camera.ts";
import { showLine, shownLine } from "./shown-line.ts";
import { headingInSight, sectionAtPath } from "../layout/page-camera.ts";
import { voiceChat } from "../layout/voice-chat.ts";
import { marksEdit, next, rollUp, rollUpEdits, type SectionStatus } from "@anur/core";
import { editorFilter } from "./editor-filter.ts";
import { changeWithin, diffSpan, mergeOutside, putBack } from "./outside.ts";
import { settled, track } from "./pending-saves.ts";
import { sectionsOf } from "./sections.ts";
import { findHighlight } from "./find/find.ts";
import { pageTheme } from "./theme.ts";
import {
  previewActions,
  previewExtension,
  previewState,
  sectionFor,
  sectionKey,
  setPreviews,
  showPreview,
  type PreviewActions,
} from "./previews/preview-widget.ts";
import { ownSaves } from "./previews/own-saves.ts";
import {
  optionActions,
  optionDecorations,
  optionExtension,
  setOptionThreads,
  type OptionActions,
} from "./options/option-row.ts";
import { holdsWork } from "../quiet.ts";
import { handover } from "./handover.ts";
import { titleTyped } from "./title-typed.ts";
import { startupMark } from "../startup.ts";

type KeptEntry = Response<"journal:list">["entries"][number];

/** The first words of kept text, for its banner. */
const firstWords = (text: string) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 120 ? `${flat.slice(0, 120)}…` : flat;
};

/** Where a page was: its scroll and its cursor, to come back to (tabs, back and forward). */
export type SavedView = {
  /** The line at the top and how far into it: a pixel count alone lands lines away, as lines not yet drawn are estimated. */
  top: ReturnType<EditorView["scrollSnapshot"]> | null;
  anchor: number;
  head: number;
};

export type OpenDoc = {
  path: string;
  text: string;
  mode: "editable" | "read-only" | "plain-text";
  note: string | null;
  /** The hash of the bytes read; the first save must match it. */
  hash: string;
};

/**
 * The page: the doc in CodeMirror. An editable doc saves itself once typing
 * pauses (task 2.7); a read-only doc, or one over 5 MB shown as plain text,
 * can't be typed into. Markdown renders in place (live preview) unless the
 * person switches to source with ⌘E. Closing the window waits for the last
 * save. A change made outside Anur is folded in at once and quietly (2.17),
 * never on the editor's own undo stack.
 */
export function Page({
  doc,
  docs,
  source,
  lines = false,
  onSections,
  onCursor,
  onTitle,
  onView,
  onSaveStatus,
  onOpenLink,
  viewKey,
  savedView,
  onLeave,
  shown = true,
}: {
  doc: OpenDoc;
  /** The folder's docs, for "[[" links. */
  docs: readonly string[];
  source: boolean;
  /** The page past the third heading level as an outline with lines; off, those are headings. */
  lines?: boolean;
  onSections: (tree: SectionTree | null) => void;
  /** Where the cursor is, so the Think panel follows the section it's in. */
  /** The cursor's place now; `edited` when the text changed with it, so the sections aren't read for it yet. */
  onCursor?: (pos: number, edited: boolean) => void;
  /** The title was changed by hand here, and the person has moved on from it. */
  onTitle?: (path: string, was: string, now: string) => void;
  onView: (view: EditorView | null) => void;
  onSaveStatus: (status: SaveStatus | null, detail: string | null) => void;
  /** Follow a clicked link; returns what to tell the person when it goes nowhere. */
  onOpenLink: (link: ClickedLink, inNewTab: boolean) => string | null;
  /** Which tab and doc this page is, to remember where it was left. */
  viewKey: string;
  /** Where this doc was last left in this tab, to return to. */
  savedView: SavedView | undefined;
  /** The page is closing: where it was, under the key it opened with. */
  onLeave: (key: string, view: SavedView) => void;
  /**
   * In front. False while kept behind another tab (layout/doc-alive.ts): it follows its
   * file but writes nothing, applies nothing, and answers nothing meant for the open doc.
   */
  shown?: boolean;
}) {
  const shownNow = useRef(shown);
  shownNow.current = shown;
  /** The open editor's side of coming to the front and going behind; set as each editor opens. */
  const standing = useRef<{ show: () => () => void } | null>(null);
  const viewKeyNow = useRef(viewKey);
  viewKeyNow.current = viewKey;
  // Read when the page opens and closes; changing them doesn't rebuild it.
  const savedViewNow = useRef(savedView);
  savedViewNow.current = savedView;
  const onLeaveNow = useRef(onLeave);
  onLeaveNow.current = onLeave;
  /**
   * The tab this page shows the doc for now. Two tabs on one doc share this
   * editor, so a switch between them swaps its place rather than sharing it.
   */
  const shownKey = useRef(viewKey);
  /** The line at the top, kept as it changes: a hidden page's scroller reads 0. */
  const topLine = useRef<SavedView["top"]>(null);
  const openLinkNow = useRef(onOpenLink);
  const onCursorRef = useRef(onCursor);
  onCursorRef.current = onCursor;
  const onTitleRef = useRef(onTitle);
  onTitleRef.current = onTitle;
  openLinkNow.current = onOpenLink;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const preview = useRef(new Compartment());
  /** The folder's docs, so links to missing docs show faded (8.5). */
  const known = useRef(new Compartment());
  /** The chats' option rows (option-row.ts): on the page as read, never in Source. */
  const optionRows = useRef(new Compartment());
  const sourceNow = useRef(source);
  sourceNow.current = source;
  // Read when a doc opens; a folder's list changing doesn't reopen the doc.
  const docsNow = useRef(docs);
  docsNow.current = docs;
  const linesNow = useRef(lines);
  linesNow.current = lines;
  /** The headings' marks read again from the open doc's text. */
  const loadMarksNow = useRef<() => void>(() => undefined);
  /** Preview, with the outline past the third heading level only while Lines is on, and the marks. */
  const previewFor = (src: boolean, withLines = linesNow.current) =>
    src
      ? []
      : [
          livePreview,
          livePreviewTheme,
          ...(withLines ? [pageOutline] : []),
          ...pageMarks,
          // Over a selection: bold, a link, headings, lists (format-bar.ts).
          formatBar,
        ];
  const [notice, setNotice] = useState<{ text: string; undo: (() => void) | null } | null>(null);
  /** Typing kept from a clash with a change made outside Anur (2.18). */
  const [kept, setKept] = useState<KeptEntry[]>([]);
  /** Merge conflicts in the text, for the banner (2.19). */
  const [conflicts, setConflicts] = useState(0);
  /** The conflict count when its bar was closed; a different count shows it again. */
  const [conflictsClosed, setConflictsClosed] = useState(0);
  const dropKept = (id: string) => {
    void anur.call("journal:drop", { id });
    setKept((k) => k.filter((e) => e.id !== id));
  };
  const putKeptBack = (entry: KeptEntry) => {
    const editor = view.current;
    if (!editor) return;
    const span = putBack(editor.state.doc.toString(), entry);
    if (!span) return;
    editor.dispatch({ changes: span, userEvent: "input.restore", scrollIntoView: true });
    dropKept(entry.id);
  };

  useEffect(() => {
    if (!host.current) return;
    const fileName = doc.path.split("/").pop() ?? doc.path;
    const markdownDoc = doc.mode !== "plain-text";
    const editable = doc.mode === "editable";
    let sectionsTimer: ReturnType<typeof setTimeout> | undefined;
    let saver: Autosaver | null = null;
    /** The save status last said, said again when the page comes back to the front. */
    let lastStatus: [SaveStatus | null, string | null] = [editable ? "saved" : null, null];
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;
    setNotice(null);
    setKept([]);
    if (editable) {
      void anur.call("journal:list", { path: doc.path }).then(({ entries }) => {
        setKept(entries);
      });
    }
    const flash = (text: string, undo: (() => void) | null, ms: number) => {
      setNotice({ text, undo });
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        setNotice(null);
      }, ms);
    };
    const threadsOn = markdownDoc && editable;

    /** A chat's new map showing as it's written, and the text to go back to when it ends. */
    let drafting: { thread: string; base: string } | null = null;
    /** The doc's previews from its threads, shown in place (3.8). */
    /** The page's own saves of its previews: a list read around one is older than the page. */
    const saves = ownSaves();
    const loadPreviews = (): Promise<void> => {
      if (!threadsOn) return Promise.resolve();
      const list = saves.asked();
      return anur
        .call("preview:list", { path: doc.path, text: editor.state.doc.toString() })
        .then(({ previews }) => {
          if (closed) return;
          // Read while the page saved an edit it landed: set, the edit would come back as a
          // proposal. Listed again once the saves are in.
          if (!list.fresh()) return saves.settled().then(loadPreviews);
          editor.dispatch({ effects: setPreviews.of(previews) });
          if (!shownNow.current) return;
          followVoice(previews);
          void useAsTheyLand(previews);
        });
    };
    /** The person scrolled by hand: the camera follows nothing here until something new is asked. */
    let followOff = false;
    /**
     * The camera on the page (layout/map-camera.ts): the section at `from` scrolled to, its
     * heading near the top. Left where it is when the heading is already in sight, unless `go`.
     * The cursor stays where the person left it.
     */
    let shownTimer: ReturnType<typeof setTimeout> | undefined;
    const showSection = (from: number, go = false, tone: CameraTone = "shown") => {
      if (followOff && !go) return;
      const line = editor.lineBlockAt(Math.min(from, editor.state.doc.length));
      const top = line.top + editor.documentTop - editor.scrollDOM.getBoundingClientRect().top;
      const there = !go && headingInSight(top, line.height, editor.scrollDOM.clientHeight);
      // Gone to or already in sight, its heading is marked for a moment (editor/shown-line.ts).
      editor.dispatch({
        effects: [
          ...(there ? [] : [EditorView.scrollIntoView(line.from, { y: "start", yMargin: 40 })]),
          showLine.of({ from: line.from, tone }),
        ],
      });
      clearTimeout(shownTimer);
      shownTimer = setTimeout(() => {
        if (!closed) editor.dispatch({ effects: showLine.of(null) });
      }, SHOWN_MS);
    };
    /** The edit of voice mode's chat last gone to, so the page doesn't go back to it again. */
    let followed = "";
    /**
     * Voice mode on the page: the page goes to the section its chat's agent is changing, as
     * the map goes to the box a turn acts on. Only that chat's edits, and only while the page
     * is what shows.
     */
    const followVoice = (
      previews: readonly { thread: string; at?: string | undefined; parts: PreviewPart[] }[],
    ) => {
      const chat = voiceChat();
      const mine = chat ? previews.find((p) => p.thread === chat) : undefined;
      const first = mine?.parts[0];
      if (!mine || !first || cameraPlace() !== "page") return;
      const key = `${mine.thread}\u0000${mine.at ?? ""}\u0000${first.path.join("\u0000")}`;
      if (key === followed) return;
      followed = key;
      const s = sectionAtPath(sectionsOf(editor.state, fileName).sections, first.path);
      if (s) showSection(s.headingRange?.from ?? s.ownRange.from);
    };
    /** Each edit the setting has already tried, so a clash isn't tried again and again. */
    const autoTried = new Set<string>();
    /**
     * Edits as they land: in a mode that acts without asking (Auto, accept
     * edits), an open doc's page uses each new edit itself, through Apply,
     * and the thread notes it with Undo. Your own kept typing is never
     * applied this way.
     */
    /**
     * One landing at a time (30.42): each apply refreshes the previews and so
     * calls this again; run side by side, two calls applied the same part twice,
     * and a part that adds sections added them twice.
     */
    let landing: Promise<void> = Promise.resolve();
    const useAsTheyLand = (previews: { thread: string; parts: PreviewPart[] }[]) => {
      landing = landing.then(() => landNow(previews)).catch(() => undefined);
      return landing;
    };
    const landNow = async (previews: { thread: string; parts: PreviewPart[] }[]) => {
      // Behind another tab, edits wait: they land when the page is in front again.
      if (editor.state.readOnly || !shownNow.current) return;
      const fresh = previews.flatMap((p) =>
        p.thread === UNSAVED_EDIT
          ? []
          : p.parts
              .filter(
                (part) =>
                  !autoTried.has(`${p.thread}\u0000${sectionKey(part.path)}\u0000${part.proposed}`),
              )
              .map((part) => ({ thread: p.thread, part })),
      );
      if (fresh.length === 0) return;
      const { lands } = await anur.call("thread:lands", {
        threads: [...new Set(fresh.map((f) => f.thread))],
      });
      if (closed) return;
      for (const { thread, part } of fresh.filter((f) => lands.includes(f.thread))) {
        // Tried already, or used or dropped since this list was read: never twice.
        const key = `${thread}\u0000${sectionKey(part.path)}\u0000${part.proposed}`;
        const still = editor.state
          .field(previewState)
          .previews.find((p) => p.thread === thread)
          ?.parts.some(
            (p) => sectionKey(p.path) === sectionKey(part.path) && p.proposed === part.proposed,
          );
        if (autoTried.has(key) || !still) continue;
        autoTried.add(key);
        const ok = await applyPreviewPart(thread, part, false, true);
        if (ok && thread !== TERMINAL_EDIT)
          void anur.call("thread:auto-used", {
            thread,
            path: doc.path,
            text: editor.state.doc.toString(),
            section: part.path,
          });
      }
    };
    /** The thread's preview, with the section's part replaced by `part`, or dropped when null. */
    const withPart = (thread: string, key: string, part: PreviewPart | null) => {
      const all = editor.state.field(previewState).previews;
      const parts = (all.find((p) => p.thread === thread)?.parts ?? []).flatMap((p) =>
        sectionKey(p.path) === key ? (part ? [part] : []) : [p],
      );
      editor.dispatch({
        effects: setPreviews.of(
          all
            .map((p) => (p.thread === thread ? { ...p, parts } : p))
            .filter((p) => p.parts.length > 0),
        ),
      });
      return parts;
    };
    const savePreview = (thread: string, parts: PreviewPart[]) =>
      saves.save(() =>
        anur.call("preview:update", {
          path: doc.path,
          text: editor.state.doc.toString(),
          thread,
          parts,
        }),
      );

    /**
     * Apply (3.9): the part's changes merged onto the section as it is now,
     * its version written to History first, then one editor transaction, so
     * ⌘Z and the toast's Undo both take it back.
     */
    const applyPreviewPart = async (
      thread: string,
      part: PreviewPart,
      force = false,
      /** Used as it landed, by the setting: a quieter word, and kept as a proposal on a clash. */
      auto = false,
      /** Part of Use all (9.4): no word of its own; Use all says it once. */
      quiet = false,
      /** What stays proposed for the section after: the rest of a check's fixes (31.9). */
      leave: PreviewPart | null = null,
      /** Already listed again after its heading wasn't found: don't list again. */
      relisted = false,
    ): Promise<boolean> => {
      const conflict = () => {
        if (quiet) return;
        flash(
          auto
            ? `Kept the agent's edit to ${part.path.at(-1) ?? "a section"} as a proposal: that section changed where it did.`
            : "This section changed where the preview did. Ask in the chat again, and it works from the new text.",
          null,
          9000,
        );
      };
      const s = sectionFor(editor.state, part.path);
      if (!s || !part.section) {
        if (relisted || !part.section) return false;
        // Renamed since it was listed, or gone: listing again names it by its heading now, and
        // drops it when its section is gone, so its card goes rather than say it can't be used.
        await loadPreviews();
        window.dispatchEvent(
          new CustomEvent("anur:previews-relisted", { detail: { path: doc.path } }),
        );
        const now = editor.state
          .field(previewState)
          .previews.find((p) => p.thread === thread)
          ?.parts.find((p) => p.section === part.section);
        return now
          ? applyPreviewPart(thread, { ...part, path: now.path }, force, auto, quiet, leave, true)
          : false;
      }
      const current = editor.state.sliceDoc(s.subtreeRange.from, s.subtreeRange.to);
      const made = applyPart(current, part, force);
      if (made.kind === "conflict") {
        conflict();
        return false;
      }
      const r = await anur.call("preview:apply", {
        path: doc.path,
        text: editor.state.doc.toString(),
        thread,
        section: part.section,
        applied: made.text,
      });
      if (r.kind === "refused") {
        if (!quiet) flash(r.reason, null, 6000);
        return false;
      }
      // Typing may have landed while History was written: apply onto the section as it is now.
      const s2 = sectionFor(editor.state, part.path);
      if (!s2) return false;
      const now = editor.state.sliceDoc(s2.subtreeRange.from, s2.subtreeRange.to);
      const again = now === current ? made : applyPart(now, part, force);
      if (again.kind === "conflict") {
        conflict();
        return false;
      }
      const before = editor.state.field(previewState).previews.find((p) => p.thread === thread);
      const remaining = withPart(thread, sectionKey(part.path), leave);
      // The text the edit writes, wherever typing moves it: a new section after this one too.
      const spanId = `${thread}\u0000${part.path.join("\u0000")}\u0000${String(Date.now())}`;
      const from = s2.subtreeRange.from;
      editor.dispatch({
        changes: changeWithin(from, now, again.text) ?? [],
        userEvent: "apply",
        effects: [
          // ⌘Z on it puts the thread back as it was: the proposal open, or the edit not landed.
          auto
            ? chatDid({ type: "landed", thread, path: doc.path, section: [...part.path] })
            : chatDid({
                type: "preview",
                thread,
                path: doc.path,
                before: before?.parts ?? [],
                after: remaining,
              }),
          trackSpan.of({ id: spanId, span: { from, to: from + again.text.length } }),
        ],
      });
      const after = editor.state.doc;
      await savePreview(thread, remaining);
      if (quiet) return true;
      // Back to the text before Apply, keeping any typing since in the section.
      const takeBack = () => {
        // The span the edit wrote, which may run past its section's end; else the section.
        const span = spanOf(editor.state, spanId);
        const s3 = span ? null : sectionFor(editor.state, part.path);
        const at = span ?? (s3 ? { from: s3.subtreeRange.from, to: s3.subtreeRange.to } : null);
        if (!at) return;
        const nowText = editor.state.sliceDoc(at.from, at.to);
        const back =
          editor.state.doc === after ? now : merge3(again.text, nowText, now, "ours").text;
        editor.dispatch({
          changes: changeWithin(at.from, nowText, back) ?? [],
          userEvent: "apply.undo",
          effects: trackSpan.of({ id: spanId, span: null }),
        });
      };
      // Landed on its own: no toast; its row in the thread has the Undo.
      if (auto) {
        landedUndo.set(thread, doc.path, part.path, takeBack);
        return true;
      }
      flash(
        `Applied to ${part.path.at(-1) ?? "the section"}.`,
        () => {
          takeBack();
          if (before) {
            void savePreview(thread, before.parts).then(loadPreviews);
          }
          setNotice(null);
        },
        8000,
      );
      return true;
    };
    const actions: PreviewActions = {
      apply: (thread, part, force) => {
        // Used: its thread opens beside the page, with the choices and actions that came with it.
        void applyPreviewPart(thread, part, force).then((ok) => {
          if (ok) window.dispatchEvent(new CustomEvent("anur:open-thread", { detail: { thread } }));
        });
      },
      refresh: (thread, part) => {
        const section = part.path.at(-1) ?? "the section";
        void anur
          .call("thread:send", {
            thread,
            path: doc.path,
            text: editor.state.doc.toString(),
            message: `I've changed "${section}" since your edit. Make your edit again on the text as it is now.`,
          })
          .then((r) => {
            if (r.kind === "refused") flash(r.reason, null, 6000);
            else window.dispatchEvent(new CustomEvent("anur:open-thread", { detail: { thread } }));
          });
      },
      reject: (thread, part, edits) => {
        const left = withPart(thread, sectionKey(part.path), rejectHunks(part, edits));
        void savePreview(thread, left);
      },
      back: (thread) => {
        window.dispatchEvent(new CustomEvent("anur:open-thread", { detail: { thread } }));
      },
    };
    /** "Preview in doc" from a thread: show its version of each section, at the first. */
    const onShowPreview = (e: Event) => {
      const { thread } = (e as CustomEvent<{ thread: string }>).detail;
      const preview = editor.state.field(previewState).previews.find((p) => p.thread === thread);
      if (!preview) return;
      editor.dispatch({
        effects: preview.parts.map((part) =>
          showPreview.of({ key: sectionKey(part.path), shown: { thread, changes: false } }),
        ),
      });
      const first = preview.parts[0];
      const s = first ? sectionFor(editor.state, first.path) : null;
      if (s)
        editor.dispatch({
          effects: EditorView.scrollIntoView(s.subtreeRange.from, { y: "start", yMargin: 40 }),
        });
    };
    /**
     * A proposed edit used or set aside from its card in Think: the same
     * Apply as on the page, so the map and Think need no page in view.
     */
    const partOf = (e: Event) => {
      const { thread, path } = (e as CustomEvent<{ thread: string; path: string[] }>).detail;
      const preview = editor.state.field(previewState).previews.find((p) => p.thread === thread);
      const part = preview?.parts.find((x) => sectionKey(x.path) === sectionKey(path));
      return part ? { thread, part } : null;
    };
    /** A chat's option on the page does what its box on the map does: the chat panel hears both. */
    const optionActs: OptionActions = {
      press: (thread, option, act) => {
        window.dispatchEvent(
          new CustomEvent("anur:map-choice", { detail: { thread, option, act } }),
        );
      },
      open: (thread) => {
        window.dispatchEvent(new CustomEvent("anur:open-thread", { detail: { thread } }));
      },
    };
    const onUsePreview = (e: Event) => {
      const at = partOf(e);
      if (at) void applyPreviewPart(at.thread, at.part);
    };
    /** A proposal set aside, all of it or one fix: in the page's history, so ⌘Z brings it back. */
    const setAside = (thread: string, key: string, leave: PreviewPart | null) => {
      const before = editor.state.field(previewState).previews.find((p) => p.thread === thread);
      const after = withPart(thread, key, leave);
      editor.dispatch({
        effects: chatDid({
          type: "preview",
          thread,
          path: doc.path,
          before: before?.parts ?? [],
          after,
        }),
      });
      void savePreview(thread, after);
    };
    const onDropPreview = (e: Event) => {
      const at = partOf(e);
      if (at) setAside(at.thread, sectionKey(at.part.path), null);
    };
    /** One of a check's fixes kept on the map (31.9): that change used, the others still waiting. */
    const fixOf = (e: Event) => {
      const at = partOf(e);
      const { hunk } = (e as CustomEvent<{ hunk: number }>).detail;
      if (!at) return null;
      const others = fixHunks(at.part)
        .map((_, i) => i)
        .filter((i) => i !== hunk);
      return { ...at, hunk, rest: withFixes(at.part, others) };
    };
    const onUseHunk = (e: Event) => {
      const at = fixOf(e);
      const one = at ? withFixes(at.part, [at.hunk]) : null;
      if (at && one) void applyPreviewPart(at.thread, one, false, false, false, at.rest);
    };
    const onDropHunk = (e: Event) => {
      const at = fixOf(e);
      if (at) setAside(at.thread, sectionKey(at.part.path), at.rest);
    };
    // Restore from History (5.3): one version back into its section only, as one change ⌘Z undoes.
    const onRestore = (e: Event) => {
      const {
        path: sectionPath,
        text: version,
        from,
      } = (e as CustomEvent<{ path: string[]; text: string; from: string }>).detail;
      const tree = sectionsOf(editor.state, doc.path.split("/").pop() ?? doc.path);
      const s = tree.sections.find((x) => x.path.join("\u0000") === sectionPath.join("\u0000"));
      if (!s) return;
      const now = editor.state.doc.sliceString(s.subtreeRange.from, s.subtreeRange.to);
      // Keep the section's own trailing break, so the next heading stays where it was.
      const tail = /\s*$/.exec(now)?.[0] ?? "";
      const insert = version.replace(/\s*$/, "") + tail;
      if (insert === now) return;
      editor.dispatch({
        changes: changeWithin(s.subtreeRange.from, now, insert) ?? [],
        userEvent: "restore.version",
        scrollIntoView: true,
      });
      void anur.call("history:restored", {
        path: doc.path,
        text: editor.state.doc.toString(),
        section: sectionPath,
        from,
      });
    };
    // Use all (9.4): this page's edits from the thread, one by one, then the other docs' in main.
    const onUseAll = (e: Event) => {
      const ask = (e as CustomEvent<UseAllAsk>).detail;
      const { thread } = ask;
      ask.taken = true;
      void (async () => {
        const before = editor.state.doc.toString();
        const used: string[][] = [];
        // Edits to a section and to its subsections overlap: one landing changes the text
        // another was made against. So go round again over what is left, while any lands;
        // each lands in one click, and only a real clash stays a proposal.
        for (let pass = 0; pass < 8; pass++) {
          const left =
            editor.state.field(previewState).previews.find((p) => p.thread === thread)?.parts ?? [];
          let landed = false;
          for (const part of left)
            if (await applyPreviewPart(thread, part, false, false, true)) {
              used.push(part.path);
              landed = true;
            }
          if (!landed) break;
        }
        const after = editor.state.doc.toString();
        const r = await anur
          .call("thread:use-all", {
            thread,
            open: { path: doc.path, before, after, sections: used },
          })
          .finally(() => {
            window.dispatchEvent(new CustomEvent("anur:use-all-done", { detail: { thread } }));
          });
        const docs = `${String(r.used)} doc${r.used === 1 ? "" : "s"}`;
        flash(
          r.kept.length > 0
            ? `Used this chat's edits in ${docs}. Kept as proposals, as their sections changed: ${r.kept.join(", ")}.`
            : `Used this chat's edits in ${docs}. Undo is in the chat.`,
          null,
          9000,
        );
      })();
    };
    // ⌘Z or ⇧⌘Z on an Apply: its proposal open again, or used again.
    const onChatStep = (e: Event) => {
      const { act, done } = (e as CustomEvent<ChatStepEvent>).detail;
      if (act.type !== "preview" || act.path !== doc.path) return;
      void savePreview(act.thread, (done ? act.after : act.before) as PreviewPart[]).then(
        loadPreviews,
      );
    };
    // What Think, History and the map ask of the open doc: a page behind another tab isn't it.
    const asked = (
      [
        ["anur:show-preview", onShowPreview],
        ["anur:use-all", onUseAll],
        ["anur:restore-section", onRestore],
        ["anur:use-preview", onUsePreview],
        ["anur:drop-preview", onDropPreview],
        ["anur:use-hunk", onUseHunk],
        ["anur:drop-hunk", onDropHunk],
        ["anur:chat-step", onChatStep],
      ] as const
    ).map(([name, on]) => {
      const inFront = (e: Event) => {
        if (shownNow.current) on(e);
      };
      window.addEventListener(name, inFront);
      return () => {
        window.removeEventListener(name, inFront);
      };
    });
    listenForChatSteps();
    const offPreviews = anur.on("preview:changed", ({ path }) => {
      if (path === doc.path) void loadPreviews();
    });
    /**
     * The doc's chats, whose open options show under their sections (option-row.ts). Listed
     * once, then kept from main's events, as the chat panel keeps its own.
     */
    let chats: ThreadView[] = [];
    const drawOptions = () => {
      if (!closed) editor.dispatch({ effects: setOptionThreads.of(chats) });
    };
    const loadOptions = () => {
      if (!threadsOn) return;
      void anur
        .call("thread:list", { path: doc.path, text: editor.state.doc.toString() })
        .then(({ threads }) => {
          chats = threads.filter((t) => !t.closed);
          drawOptions();
        })
        // A list that can't be read draws no options: nothing else on the page waits on it.
        .catch(() => undefined);
    };
    const offChats = threadsOn
      ? anur.on("thread:event", (e) => {
          if (e.kind !== "thread" || e.path !== doc.path) return;
          const at = chats.findIndex((t) => t.id === e.thread.id);
          const rest = chats.filter((t) => t.id !== e.thread.id);
          chats = e.thread.closed
            ? rest
            : at < 0
              ? [...rest, e.thread]
              : chats.map((t) => (t.id === e.thread.id ? e.thread : t));
          drawOptions();
        })
      : () => undefined;
    const onChatDeleted = (e: Event) => {
      const { thread } = (e as CustomEvent<{ thread: string }>).detail;
      chats = chats.filter((t) => t.id !== thread);
      drawOptions();
    };
    window.addEventListener("anur:thread-deleted", onChatDeleted);
    // A new map shows as its chat writes it: off the undo stack and never saved, the page
    // held while it shows; when the Write ends the doc goes back, and the edit lands as any does.
    const offDraft = anur.on("preview:draft", ({ path, thread, text }) => {
      if (path !== doc.path || closed || !editable) return;
      if (text === null && drafting?.thread !== thread) return;
      if (text !== null && !drafting && !shownNow.current) return;
      if (text !== null && drafting && drafting.thread !== thread) return;
      const now = editor.state.doc.toString();
      const base = drafting?.base ?? now;
      drafting ??= { thread, base };
      const to = text ?? base;
      const span = diffSpan(now, to);
      if (span)
        editor.dispatch({
          changes: span,
          annotations: Transaction.addToHistory.of(false),
          userEvent: "outside.draft",
        });
      if (text === null) drafting = null;
    });
    // A Revert from a thread (3.11): the page writes it, so ⌘Z takes it back.
    const offReplace = anur.on("doc:replace", ({ path, text }) => {
      if (path !== doc.path || closed || !shownNow.current) return;
      const span = diffSpan(editor.state.doc.toString(), text);
      if (span) editor.dispatch({ changes: span, userEvent: "restore.revert" });
    });

    // Links that a rename or move broke, written again here so ⌘Z takes them back.
    const offRelink = anur.on("links:rewrite", ({ path, was, moves, before, after }) => {
      if (path !== doc.path || closed || editor.state.readOnly || !shownNow.current) return;
      const now = editor.state.doc.toString();
      const { text, changed } = rewriteLinks(now, was, path, moves, before, after);
      const span = changed > 0 ? diffSpan(now, text) : null;
      if (span) editor.dispatch({ changes: span, userEvent: "input.links" });
    });

    /** The headings' marks, read from the text as it is now (they're written at each heading's end). */
    const loadMarks = () => {
      if (!markdownDoc || closed) return;
      editor.dispatch({
        effects: setPageMarks.of(pageMarksOf(editor.state, sectionsOf(editor.state, fileName))),
      });
    };
    loadMarksNow.current = loadMarks;
    const title = titleTyped(fileName, (was, now) => {
      onTitleRef.current?.(doc.path, was, now);
    });

    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: doc.text,
        extensions: [
          EditorState.readOnly.of(!editable),
          editorFilter,
          shownLine,
          // While a chat writes a new map, only its text changes the page.
          EditorState.changeFilter.of(
            (tr) => !drafting || !tr.docChanged || tr.isUserEvent("outside.draft"),
          ),
          EditorView.lineWrapping,
          docHistory(),
          handover.take(doc.path, doc.text),
          ...(markdownDoc && editable ? [title.extension] : []),
          ...(markdownDoc
            ? markdownEditing({
                editable,
                docs: docsNow.current,
                onOpenLink: (link, inNewTab) => {
                  const problem = openLinkNow.current(link, inNewTab);
                  if (problem) {
                    setNotice({ text: problem, undo: null });
                    clearTimeout(noticeTimer);
                    noticeTimer = setTimeout(() => {
                      setNotice(null);
                    }, 6000);
                  }
                },
                notify: (message) => {
                  flash(message, null, 6000);
                },
              })
            : []),
          // ⌘Z takes a step done on the map whole, as the map's own ⌘Z does.
          keymap.of([
            { key: "Mod-z", run: undoStep, preventDefault: true },
            { key: "Mod-y", mac: "Mod-Shift-z", run: redoStep, preventDefault: true },
            ...historyKeymap,
            ...offscreenArrowKeymap,
            ...defaultKeymap,
          ]),
          pageTheme,
          ...(markdownDoc
            ? [
                sectionFolding(doc.path),
                findHighlight(),
                preview.current.of(previewFor(sourceNow.current)),
                known.current.of(knownDocs.of({ docs: docsNow.current, path: doc.path })),
              ]
            : []),
          pagePath.of(doc.path),
          // Widths people dragged its tables' columns to, kept beside the doc.
          ...(markdownDoc ? [tableWidthsOf(doc.path)] : []),
          ...(threadsOn
            ? [
                previewExtension,
                previewActions.of(actions),
                optionExtension,
                optionActions.of(optionActs),
                optionRows.current.of(sourceNow.current ? [] : optionDecorations),
              ]
            : []),
          EditorView.contentAttributes.of({
            "aria-label": `Page: ${fileName}`,
            spellcheck: "true",
          }),
          EditorView.updateListener.of((u) => {
            for (const listen of pageUpdates) listen(u);
            if (u.selectionSet || u.docChanged)
              onCursorRef.current?.(u.state.selection.main.head, u.docChanged);
            if (!u.docChanged) return;
            topLine.current = topLine.current?.map(u.changes) ?? null;
            if (!u.transactions.every((t) => t.isUserEvent("outside.draft"))) saver?.changed();
            // The outline follows the text, a moment after typing; at once
            // after an edit from the map or a used option, which wait to show the new box.
            const fromMap = u.transactions.some(
              (t) =>
                t.isUserEvent("input.map") ||
                t.isUserEvent("delete.map") ||
                t.isUserEvent("input.option"),
            );
            clearTimeout(sectionsTimer);
            sectionsTimer = setTimeout(
              () => {
                if (markdownDoc) onSections(sectionsOf(editor.state, fileName));
                loadMarks();
                setConflicts(conflictsIn(editor.state.doc.toString()).length);
              },
              fromMap ? 0 : 300,
            );
          }),
        ],
      }),
    });
    if (editable) {
      saver = new Autosaver(doc.hash, {
        save: (text, base) => anur.call("doc:save", { path: doc.path, text, base }),
        text: () => drafting?.base ?? editor.state.doc.toString(),
        composing: () => editor.composing,
        onStatus: (status, detail) => {
          lastStatus = [status, detail];
          onSaveStatus(status, detail);
        },
        onConflict: () => {
          void anur.call("doc:open", { path: doc.path }).then((r) => {
            if (r.kind === "doc") fold(r.text, r.hash);
          });
        },
      });
      openSavers.add(saver);
      // Opened behind another tab: it writes nothing until shown.
      if (!shownNow.current) void saver.hold();
    }

    /** The file is now `text`: fold it in, keeping unsaved typing on other lines. */
    const fold = (text: string, hash: string) => {
      const mine = editor.state.doc.toString();
      if (text === mine) {
        saver?.rebase(hash, text);
        return;
      }
      const { text: merged, kept: clashed } = mergeOutside(saver?.saved ?? mine, mine, text);
      const span = diffSpan(mine, merged);
      if (span) {
        // Not on the undo stack: ⌘Z never takes back someone else's change.
        editor.dispatch({
          changes: span,
          annotations: Transaction.addToHistory.of(false),
          userEvent: "outside",
        });
      }
      saver?.rebase(hash, text);
      if (clashed && editable) {
        // The overlapping typing becomes a "your unsaved edit" preview on its
        // section, to apply or reject like any other (3.10). Where that can't
        // be kept, as in a read-only folder, it goes to the journal and a
        // banner, as before (2.18).
        const now = editor.state.doc.toString();
        const back = putBack(now, clashed);
        const proposed = back ? now.slice(0, back.from) + back.insert + now.slice(back.to) : null;
        void (
          proposed && threadsOn
            ? anur.call("preview:unsaved", { path: doc.path, text: now, proposed })
            : Promise.resolve({ ok: false })
        ).then(({ ok }) => {
          if (ok) {
            flash(
              "This doc changed outside Anur where you were typing. The file's version is in; yours is kept as a preview on that section.",
              null,
              12_000,
            );
            return;
          }
          keepInJournal();
        });
        return;
      }
      function keepInJournal() {
        if (!clashed) return;
        void anur.call("journal:keep", { path: doc.path, ...clashed }).then(({ id }) => {
          if (!closed && id) {
            setKept((k) => [
              ...k,
              { ...clashed, id, path: doc.path, at: new Date().toISOString() },
            ]);
          }
        });
      }
      // Only marks changed (an agent's, or an Execute's status): read them again.
      // Any other change made outside Anur just lands, with no notice, as in Obsidian.
      if (onlyMarksDiffer(mine, text)) loadMarks();
    };
    // The page may be rebuilt long after the doc was read, as when the dev
    // server hot-reloads it: read it again, once any save from the page it
    // replaces has landed, and start from what the file has now.
    let closed = false;

    // The crash journal (2.20): every two seconds, typing not yet saved is
    // written to app support; once it's saved, that copy goes.
    let journaled = false;
    let lastJournaled = "";
    const journalTimer = setInterval(() => {
      if (!saver || closed) return;
      if (saver.dirty) {
        const text = editor.state.doc.toString();
        if (text === lastJournaled) return;
        lastJournaled = text;
        journaled = true;
        void anur.call("recovery:write", { path: doc.path, text, saved: saver.saved });
      } else if (journaled) {
        journaled = false;
        lastJournaled = "";
        void anur.call("recovery:clear", { path: doc.path });
      }
    }, 2000);

    /** Typing journaled before Anur closed without saving it: fold it back in. */
    const restore = (entry: { text: string; saved: string }) => {
      if (closed || !saver) return;
      const now = editor.state.doc.toString();
      if (entry.text === now) {
        void anur.call("recovery:clear", { path: doc.path });
        return;
      }
      // The entry is this page's now: once the restored typing saves, it goes.
      journaled = true;
      const { text: merged, kept: clashed } = mergeOutside(entry.saved, entry.text, now);
      const span = diffSpan(now, merged);
      // On the undo stack: the restored typing is the person's own.
      if (span) editor.dispatch({ changes: span, userEvent: "restore.crash" });
      if (clashed) {
        void anur.call("journal:keep", { path: doc.path, ...clashed }).then(({ id }) => {
          if (!closed && id) {
            setKept((k) => [
              ...k,
              { ...clashed, id, path: doc.path, at: new Date().toISOString() },
            ]);
          }
        });
      }
      if (!span) return;
      setNotice({
        text: "Typing from before Anur closed is back on the page.",
        undo: () => {
          const back = diffSpan(editor.state.doc.toString(), now);
          if (back) editor.dispatch({ changes: back, userEvent: "input.restore" });
          setNotice(null);
        },
      });
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        setNotice(null);
      }, 12_000);
    };

    void settled()
      .then(() => anur.call("doc:open", { path: doc.path }))
      .then((r) => {
        if (closed || r.kind !== "doc" || r.hash === doc.hash) return;
        const untouched = editor.state.doc.toString() === doc.text;
        if (untouched && r.text !== doc.text) {
          const span = diffSpan(doc.text, r.text);
          if (span) {
            editor.dispatch({
              changes: span,
              annotations: Transaction.addToHistory.of(false),
              userEvent: "outside",
            });
          }
          saver?.rebase(r.hash, r.text);
        } else if (untouched) saver?.rebase(r.hash, r.text);
        else fold(r.text, r.hash);
      })
      .then(() => (editable ? anur.call("recovery:read", { path: doc.path }) : { entry: null }))
      .then(({ entry }) => {
        if (entry) restore(entry);
      });
    // A run set its box's status (31.6): written into its heading here, as a status
    // set on the map is, so the page's text and the file never disagree on it.
    /** A status set for a run or a held step (38.11), with its line and its parents.  */
    const setStatus = ({
      path: at,
      section,
      status,
      result,
    }: {
      path: string;
      section: string[];
      status: SectionStatus | null;
      result?: string | null | undefined;
    }) => {
      if (at !== doc.path || closed || !shownNow.current) return;
      const s = sectionsOf(editor.state, fileName).sections.find(
        (x, i) =>
          i > 0 && x.path.length === section.length && x.path.every((n, k) => n === section[k]),
      );
      const edit = s ? marksEdit(editor.state.doc.toString(), s, { status }) : null;
      if (edit) {
        // The run's, not the person's: ⌘Z doesn't take it back.
        editor.dispatch({
          changes: edit,
          annotations: Transaction.addToHistory.of(false),
          userEvent: "input.marks",
        });
        // Its parent tasks follow it (38.16), also the run's.
        const tree = sectionsOf(editor.state, fileName);
        const ups = s
          ? rollUpEdits(editor.state.doc.toString(), tree, rollUp(tree, [s.index]))
          : [];
        if (ups.length)
          editor.dispatch({
            changes: ups,
            annotations: Transaction.addToHistory.of(false),
            userEvent: "input.rollup",
          });
      }
      // Its result line (38.13), in place of the last one, also the run's.
      if (result) {
        const text = editor.state.doc.toString();
        const tree = sectionsOf(editor.state, fileName);
        const box = tree.sections.find(
          (x, i) =>
            i > 0 && x.path.length === section.length && x.path.every((n, k) => n === section[k]),
        );
        const line = box ? next.resultEdit(text, tree, box, result) : null;
        if (line)
          editor.dispatch({
            changes: line,
            annotations: Transaction.addToHistory.of(false),
            userEvent: "input.result",
          });
      }
      if (!edit && !result) return;
      loadMarks();
      window.dispatchEvent(new CustomEvent("anur:marks-changed", { detail: { path: doc.path } }));
    };
    const offStatus = anur.on("map:set-status", setStatus);
    const offOutside = anur.on("doc:changed", (change) => {
      if (change.path !== doc.path) return;
      if (change.kind === "changed") fold(change.text, change.hash);
      else if (change.kind === "gone") {
        // Deleted or moved outside Anur: its tab closes, as in Obsidian.
        window.dispatchEvent(new CustomEvent("anur:doc-gone", { detail: { path: doc.path } }));
      } else saver?.stop(change.reason);
    });
    onSaveStatus(editable ? "saved" : null, null);
    // Closing the window with unsaved typing waits for the save, then closes.
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!saver?.dirty || saver.failed) return;
      e.preventDefault();
      void saver.flush().then(() => {
        window.close();
      });
    };
    window.addEventListener("beforeunload", beforeUnload);
    // The status Retry: a save that failed tries again now, not at the next keystroke.
    const retry = () => {
      if (saver?.failed) void saver.flush();
    };
    window.addEventListener(SAVE_RETRY_EVENT, retry);
    // Unsaved typing holds a quiet restart into an update until it's saved.
    const dropHold = holdsWork(() => !!saver?.dirty && !saver.holding);
    // Back where this tab left this doc: cursor, then the line at the top, once laid out.
    // The key is the one the page opened with: by the time it closes, the
    // app may already have moved on to another tab.
    shownKey.current = viewKeyNow.current;
    const back = savedViewNow.current;
    // Kept as it changes: once the page closes, or hides behind the map, its scroller reads 0.
    topLine.current = back?.top ?? null;
    const onScroll = () => {
      if (editor.scrollDOM.clientHeight > 0) topLine.current = editor.scrollSnapshot();
    };
    editor.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    if (back) {
      const len = editor.state.doc.length;
      editor.dispatch({
        selection: { anchor: Math.min(back.anchor, len), head: Math.min(back.head, len) },
      });
      const { anchor } = editor.state.selection.main;
      requestAnimationFrame(() => {
        // A link, a search hit or a bookmark that moved the cursor since asked for its own place.
        if (closed || editor.state.selection.main.anchor !== anchor) return;
        if (topLine.current) editor.dispatch({ effects: topLine.current });
      });
    }
    view.current = editor;
    if (markdownDoc) restoreFolds(editor, doc.path);
    void loadPreviews();
    loadOptions();
    setConflicts(markdownDoc ? conflictsIn(doc.text).length : 0);
    onView(editor);
    startupMark("page shown");
    onSections(markdownDoc ? sectionsOf(editor.state, fileName) : null);
    loadMarks();

    // The page's side of the camera: a box asked for is its section, by the ID the map keeps for
    // it. The map's own camera answers while the map is up (layout/map-camera.ts).
    let pageCamera: Camera | null = null;
    const scrolledByHand = (e: Event) => {
      if (e instanceof KeyboardEvent && !/^(Page(Up|Down)|Home|End)$/.test(e.key)) return;
      followOff = true;
    };
    if (markdownDoc) {
      for (const kind of ["wheel", "touchmove", "keydown"] as const)
        editor.scrollDOM.addEventListener(kind, scrolledByHand, { passive: true });
      pageCamera = {
        focus: (boxes, go, tone) => {
          void anur
            .call("map:read", { path: doc.path, text: editor.state.doc.toString() })
            .then(({ ids }) => {
              if (closed) return;
              // The first of them down the page: the rest are near it or below.
              const first = sectionsOf(editor.state, fileName).sections.find((x) =>
                boxes.includes(ids[x.index] ?? ""),
              );
              if (first) showSection(first.headingRange?.from ?? first.ownRange.from, go, tone);
            })
            .catch(() => undefined);
        },
        resume: () => {
          followOff = false;
        },
      };
    }
    /** Back in front after standing behind another tab: it was left where it was, not rebuilt. */
    let behind = !shownNow.current;
    standing.current = {
      show: () => {
        saver?.release();
        if (pageCamera) provideCamera(pageCamera, "page");
        if (behind && !closed) {
          behind = false;
          // The app hears this page again: its editor, sections, save status and cursor.
          onView(editor);
          onSections(markdownDoc ? sectionsOf(editor.state, fileName) : null);
          onSaveStatus(...lastStatus);
          onCursorRef.current?.(editor.state.selection.main.head, false);
          // Hidden, its scroller read 0: back to the line it showed at the top.
          editor.requestMeasure();
          requestAnimationFrame(() => {
            if (!closed && topLine.current) editor.dispatch({ effects: topLine.current });
          });
          // Edits that came while it was behind land now, as they would have.
          void loadPreviews();
          loadOptions();
          // Main makes it the open doc again; one it stopped watching, as after a move, is read again.
          void anur.call("doc:shown", { path: doc.path }).then(({ kept }) => {
            if (kept || closed) return;
            void anur.call("doc:open", { path: doc.path }).then((r) => {
              if (!closed && r.kind === "doc") fold(r.text, r.hash);
            });
          });
        }
        return () => {
          if (closed) return;
          behind = true;
          title.finish(editor.state);
          if (pageCamera) dropCamera(pageCamera, "page");
          if (saver) track(saver.hold());
        };
      },
    };

    return () => {
      clearTimeout(shownTimer);
      standing.current = null;
      if (pageCamera) dropCamera(pageCamera, "page");
      if (markdownDoc) {
        for (const kind of ["wheel", "touchmove", "keydown"] as const)
          editor.scrollDOM.removeEventListener(kind, scrolledByHand);
      }
      loadMarksNow.current = () => undefined;
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener(SAVE_RETRY_EVENT, retry);
      dropHold();
      for (const off of asked) off();
      offPreviews();
      offChats();
      window.removeEventListener("anur:thread-deleted", onChatDeleted);
      offDraft();
      offReplace();
      offRelink();
      offOutside();
      offStatus();
      clearTimeout(sectionsTimer);
      clearTimeout(noticeTimer);
      clearInterval(journalTimer);
      // Switching docs saves what was typed in this one; the next page waits for it.
      closed = true;
      landedUndo.dropDoc(doc.path);
      if (saver) {
        const s = saver;
        openSavers.delete(s);
        track(
          s.flush().then(() => {
            if (journaled && !s.dirty) void anur.call("recovery:clear", { path: doc.path });
          }),
        );
      }
      const sel = editor.state.selection.main;
      editor.scrollDOM.removeEventListener("scroll", onScroll);
      // Under the tab it shows now: the app may already have moved on to another.
      onLeaveNow.current(shownKey.current, {
        top: topLine.current,
        anchor: sel.anchor,
        head: sel.head,
      });
      handover.leave(doc.path, editor.state);
      title.finish(editor.state);
      view.current = null;
      onView(null);
      editor.destroy();
    };
  }, [doc, onSections, onView, onSaveStatus]);

  // In front, the page saves, answers the camera and lands edits; behind another tab it
  // stands down (doc-alive.ts). After the editor's own effect, so it acts on this editor.
  useEffect(() => {
    if (!shown) return;
    return standing.current?.show();
  }, [shown, doc, onSections, onView, onSaveStatus]);

  // Another tab on this same doc: this editor serves both, so where the one left
  // is kept for it, and the other's own place comes back. A tab new to the doc
  // (a duplicate, a link opened beside) starts where the doc already is.
  useEffect(() => {
    const editor = view.current;
    const was = shownKey.current;
    // A new doc has just opened an editor of its own, which put back its own place.
    if (!editor || was === viewKey) return;
    // Same tab, new path: the doc was renamed, and stays where it is.
    const tabOf = (key: string) => key.slice(0, key.indexOf("|"));
    if (tabOf(was) === tabOf(viewKey)) {
      shownKey.current = viewKey;
      return;
    }
    const sel = editor.state.selection.main;
    onLeaveNow.current(was, { top: topLine.current, anchor: sel.anchor, head: sel.head });
    shownKey.current = viewKey;
    const back = savedViewNow.current;
    if (!back) return;
    const len = editor.state.doc.length;
    editor.dispatch({
      selection: { anchor: Math.min(back.anchor, len), head: Math.min(back.head, len) },
    });
    topLine.current = back.top;
    const { anchor } = editor.state.selection.main;
    requestAnimationFrame(() => {
      if (view.current !== editor || editor.state.selection.main.anchor !== anchor) return;
      if (topLine.current) editor.dispatch({ effects: topLine.current });
    });
  }, [viewKey]);

  // ⌘E: switch between live preview and source without reopening the doc.
  useEffect(() => {
    view.current?.dispatch({
      effects: [
        preview.current.reconfigure(previewFor(source, lines)),
        optionRows.current.reconfigure(source ? [] : optionDecorations),
      ],
    });
    // Back from source, the marks are read again.
    if (!source) loadMarksNow.current();
  }, [source, lines]);
  useEffect(() => {
    // A doc added, renamed or deleted can mend or break a link: refade them.
    view.current?.dispatch({
      effects: known.current.reconfigure(knownDocs.of({ docs, path: doc.path })),
    });
  }, [docs, doc.path]);

  /** The conflict Next last went to: the map, picking its box, puts the cursor back above it. */
  const lastConflict = useRef<number | null>(null);
  /** Put the cursor on the next conflict after it, or the first. */
  const nextConflict = () => {
    const editor = view.current;
    if (!editor) return;
    const all = conflictsIn(editor.state.doc.toString());
    const head = editor.state.selection.main.head;
    const last = lastConflict.current;
    // From the conflict shown last, unless the cursor has been moved on past it since.
    const from = last !== null && head <= last ? last : head;
    const next = all.find((c) => c.from > from) ?? all[0];
    if (!next) return;
    lastConflict.current = next.from;
    editor.dispatch({ selection: { anchor: next.from }, scrollIntoView: true });
    editor.focus();
    // The map, when it shows, picks the box this conflict is in.
    window.dispatchEvent(new CustomEvent("anur:conflict-shown", { detail: { from: next.from } }));
  };

  return (
    <>
      {conflicts > 0 && conflicts !== conflictsClosed ? (
        <NoticeBar
          tone="warn"
          onClose={() => {
            setConflictsClosed(conflicts);
          }}
          actions={
            <button type="button" className="toast-action" onClick={nextConflict}>
              {conflicts === 1 ? "Show it" : "Next conflict"}
            </button>
          }
        >
          {conflicts === 1
            ? "This doc has a merge conflict."
            : `This doc has ${String(conflicts)} merge conflicts.`}{" "}
          Keep one side or both at each one. Typing still saves; matching sections waits until it's
          resolved.
        </NoticeBar>
      ) : null}
      {kept.map((entry) => {
        const canPutBack = view.current
          ? putBack(view.current.state.doc.toString(), entry) !== null
          : false;
        return (
          <NoticeBar
            key={entry.id}
            tone="warn"
            onClose={() => {
              dropKept(entry.id);
            }}
            actions={
              <>
                <button
                  type="button"
                  className="toast-action"
                  disabled={!canPutBack}
                  title={
                    canPutBack ? undefined : "Those lines have changed again; copy yours instead"
                  }
                  onClick={() => {
                    putKeptBack(entry);
                  }}
                >
                  Put yours back
                </button>
                <button
                  type="button"
                  className="toast-action"
                  onClick={() => {
                    void anur.call("clipboard:write", { text: entry.mine });
                  }}
                >
                  Copy yours
                </button>
              </>
            }
          >
            This doc changed outside Anur where you were typing; your version of those lines is
            kept: <q className="kept-text">{firstWords(entry.mine)}</q>
          </NoticeBar>
        );
      })}
      <div ref={host} className="page" />
      {notice ? (
        <div className="toast" role="status">
          <span>{notice.text}</span>
          {notice.undo ? (
            <button type="button" className="toast-action" onClick={notice.undo}>
              Undo
            </button>
          ) : null}
          <button
            type="button"
            className="icon-button"
            aria-label="Dismiss"
            onClick={() => {
              setNotice(null);
            }}
          >
            <CloseIcon />
          </button>
        </div>
      ) : null}
    </>
  );
}
