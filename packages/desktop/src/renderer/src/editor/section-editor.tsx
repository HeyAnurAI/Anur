import { defaultKeymap } from "@codemirror/commands";
import { redoStep, undoStep } from "./map-history.ts";
import { offscreenArrowKeymap } from "./offscreen-arrows.ts";
import { Annotation, EditorState, type Transaction } from "@codemirror/state";
import { EditorView, keymap, placeholder, type ViewUpdate } from "@codemirror/view";
import { bulletBody, isBullet, type BulletBody, type SectionNode } from "@anur/core";
import { useEffect, useRef } from "react";
import { pagePath } from "./bases/base-widget.ts";
import { markdownEditing } from "./editing.ts";
import type { ClickedLink } from "./link-click.ts";
import { knownDocs, livePreview } from "./live-preview/live-preview.ts";
import { livePreviewTheme } from "./live-preview/style.ts";
import { selection } from "./theme.ts";
import { pageUpdates } from "./page-updates.ts";
import { bodyRange, sectionNow as sectionOnPage, type Range } from "./section-range.ts";

/**
 * One section's text, editable where Think shows it. It is a second view of
 * the page, not a copy: every keystroke here is an edit to the page, so the
 * page stays the only thing that writes the file, and ⌘Z here undoes on the
 * page. Edits made on the page, or by Apply, show here as they land.
 *
 * It looks like the text Think showed before: no box, no white field.
 *
 * A bullet's text sits behind its mark on the page (core's bullets.ts) and
 * flush left here: each edit here writes its whole text back set in, where a
 * heading's text is the page's own characters, edit for edit. The place it
 * is written to is kept from edit to edit, never read again from the page
 * while typing: text half typed, such as an open code fence or a list, changes
 * what the page reads as the bullets under it, and they must not be written over.
 */

/** Marks the page's edits that came from here, so they aren't sent back. */
const fromSection = Annotation.define<boolean>();
/** Marks this view's edits that came from the page. */
const fromPage = Annotation.define<boolean>();

const sectionTheme = EditorView.theme({
  "&": { backgroundColor: "transparent", color: "inherit", fontSize: "inherit" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", fontSize: "inherit", lineHeight: "inherit" },
  // Wrap at the panel's width, however narrow.
  ".cm-content": { padding: "0", caretColor: "var(--accent)", flex: "1 1 0", minWidth: "0" },
  ".cm-line": { padding: "0" },
  ".cm-cursor": { borderLeftColor: "var(--accent)" },
  // As on the page, so a selection shows on a callout too.
  ".cm-selectionBackground, ::selection": selection,
  ".cm-placeholder": { color: "var(--graphite)" },
});

export function SectionEditor({
  page,
  docPath,
  section,
  editable,
  onOpenLink,
  notify,
}: {
  /** The page's own view. */
  page: () => EditorView | null;
  docPath: string;
  section: SectionNode;
  editable: boolean;
  /** Opens a clicked link, as on the page; ⌘-click opens it in a new tab. */
  onOpenLink: (link: ClickedLink, inNewTab: boolean) => void;
  /** Says a problem, such as an image that couldn't be added. */
  notify: (message: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const range = useRef<Range | null>(null);
  const fileName = docPath.split("/").pop() ?? docPath;
  const sectionNow = useRef(section);
  const openLinkNow = useRef(onOpenLink);
  openLinkNow.current = onOpenLink;
  const notifyNow = useRef(notify);
  notifyNow.current = notify;

  // Make this view's text match the page's, changing only what differs so the caret stays.
  const deep = isBullet(section);
  /** A bullet: how its text is written on the page, behind its mark. */
  const how = useRef<BulletBody | null>(null);
  /** A bullet's place and way of writing, as the page reads it now; false when the bullet is gone. */
  const findBullet = (main: EditorView): boolean => {
    const s = sectionOnPage(main.state, fileName, sectionNow.current);
    const at = s && bulletBody(main.state.doc.toString(), s);
    if (!at) return false;
    how.current = at;
    range.current = { from: at.from, to: at.to };
    return true;
  };
  const sync = () => {
    const main = page();
    const v = view.current;
    const r = range.current;
    if (!main || !v || !r) return;
    const raw = main.state.doc.sliceString(r.from, r.to);
    const want = deep ? (how.current?.read(raw) ?? "") : raw;
    const have = v.state.doc.toString();
    // A bullet's text is kept without the blank lines round it: one just typed here stays.
    if (want === have || (deep && want === have.trim())) return;
    let a = 0;
    while (a < want.length && a < have.length && want[a] === have[a]) a++;
    let b = 0;
    while (
      b < want.length - a &&
      b < have.length - a &&
      want[want.length - 1 - b] === have[have.length - 1 - b]
    )
      b++;
    v.dispatch({
      changes: { from: a, to: have.length - b, insert: want.slice(a, want.length - b) },
      annotations: fromPage.of(true),
    });
  };

  useEffect(() => {
    const main = page();
    if (!host.current || !main) return;
    if (deep) findBullet(main);
    else range.current = bodyRange(main.state, fileName, sectionNow.current);
    const r = range.current;
    const text = r ? main.state.doc.sliceString(r.from, r.to) : "";
    // The page's view of the folder's docs, so a broken link is faded here too (8.5).
    const known = main.state.facet(knownDocs);
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: deep ? (how.current?.read(text) ?? "") : text,
        extensions: [
          EditorState.readOnly.of(!editable || main.state.readOnly),
          EditorView.lineWrapping,
          keymap.of([
            // One history, the page's: ⌘Z here undoes there, and the result shows here.
            { key: "Mod-z", run: () => undoStep(main) },
            { key: "Mod-Shift-z", run: () => redoStep(main) },
            { key: "Mod-y", run: () => redoStep(main) },
          ]),
          // Typed and clicked as on the page (editing.ts).
          ...markdownEditing({
            editable,
            docs: known?.docs ?? [],
            onOpenLink: (link, inNewTab) => {
              openLinkNow.current(link, inNewTab);
            },
            notify: (message) => {
              notifyNow.current(message);
            },
          }),
          keymap.of([...offscreenArrowKeymap, ...defaultKeymap]),
          livePreview,
          livePreviewTheme,
          ...(known ? [knownDocs.of(known)] : []),
          pagePath.of(docPath),
          sectionTheme,
          placeholder("Add notes"),
          EditorView.contentAttributes.of({
            "aria-label": "The section's text",
            spellcheck: "true",
          }),
        ],
      }),
      // Each edit here is made on the page, at the section's place.
      dispatchTransactions: (trs: readonly Transaction[], self: EditorView) => {
        self.update(trs);
        const mine = trs.filter((tr) => tr.docChanged && !tr.annotation(fromPage));
        if (mine.length === 0) return;
        if (deep) {
          const place = how.current;
          const was = range.current;
          if (!place || !was) return;
          const insert = place.write(self.state.doc.toString());
          const fix = place.fix;
          main.dispatch({
            changes: [...(fix ? [fix] : []), { from: was.from, to: was.to, insert }],
            annotations: fromSection.of(true),
            userEvent: "input.think",
          });
          // Its own line, written with spaces the first time, moves where its text starts.
          const from = was.from + (fix ? fix.insert.length - (fix.to - fix.from) : 0);
          range.current = { from, to: from + insert.length };
          how.current = { ...place, fix: null };
          return;
        }
        const at = range.current;
        if (!at) return;
        const first = mine[0];
        if (!first) return;
        const composed = mine.slice(1).reduce((c, tr) => c.compose(tr.changes), first.changes);
        // Text typed into an empty section starts a paragraph under its heading.
        const onHeading =
          at.from === at.to &&
          at.from > 0 &&
          main.state.doc.sliceString(at.from - 1, at.from) !== "\n";
        const lead = onHeading ? "\n\n" : "";
        const changes: { from: number; to?: number; insert: string }[] = lead
          ? [{ from: at.from, insert: lead }]
          : [];
        composed.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
          changes.push({ from: at.from + fromA, to: at.from + toA, insert: inserted.toString() });
        });
        main.dispatch({
          changes,
          annotations: fromSection.of(true),
          userEvent: "input.think",
        });
        const start = at.from + lead.length;
        range.current = { from: start, to: start + self.state.doc.length };
      },
    });
    view.current = v;

    // The page changed: follow the section's place, and show its text as it is now.
    const onPage = (u: ViewUpdate) => {
      if (!u.docChanged || !range.current) return;
      if (u.transactions.some((t) => t.annotation(fromSection))) return;
      // A change made on the page, or an undo: a bullet's place is read again from it.
      if (deep && findBullet(u.view)) {
        sync();
        return;
      }
      const was = range.current;
      let from = was.from;
      let to = was.to;
      for (const t of u.transactions) {
        from = t.changes.mapPos(from, -1);
        to = t.changes.mapPos(to, 1);
      }
      range.current = { from, to };
      sync();
    };
    pageUpdates.add(onPage);
    return () => {
      pageUpdates.delete(onPage);
      v.destroy();
      view.current = null;
    };
    // A new editor per section: the parent keys this component by section.
    // Its place is found once, here, then followed through every edit; it is
    // never taken again from the outline, which would trim away a space or a
    // new line just typed at the end.
  }, []);

  return <div ref={host} className="think-editor" />;
}
