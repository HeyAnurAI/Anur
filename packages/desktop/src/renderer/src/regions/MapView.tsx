import { personSaid, whoseSays } from "../layout/person-said.ts";
import { openWebLink } from "./open-link.ts";
import { canExecute, going, planLines, plans, planSays, usePlans } from "../layout/task-run.ts";
import { executeAfter, withPlan } from "../layout/plan-control.ts";
import { type RunNow, runNews, runsLine, runsSince } from "../layout/voice-runs.ts";
import { voicePicksNow } from "../layout/voice-picks.ts";
import { loadVoiceStyle } from "./voice-pref.ts";
import { mapLegend, setMapLegend } from "../layout/map-legend-pref.ts";
import { ServiceIcon, serviceByKey, servicesUsed, taskService } from "../icons/services/index.tsx";
import { docHtml, docTitle, mapPicture, printable, shareableMarkdown } from "./map-share.ts";
import { ChevronDownIcon, DocIcon, RedoIcon, TrashIcon, UndoIcon } from "./Icons.tsx";
import { DuePicker } from "./DuePicker.tsx";
import { workingOnMap } from "../layout/working.ts";
import {
  type CSSProperties,
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { StylePanel } from "./StylePanel.tsx";
import { ViewPanel, type TaskRow } from "./ViewPanel.tsx";
import { filterCount, filtering, NO_FILTER, shownBy } from "../layout/map-filter.ts";
import { panelSlot, setPanelFace } from "../layout/panel-face.ts";
import { BoxPicture, PictureFull } from "./BoxPicture.tsx";
import { newDrawing, openDrawing } from "../editor/drawings/new-drawing.ts";
import { pictureEmbed } from "../layout/box-picture.ts";
import { toBase64 } from "../editor/images/image-widget.ts";
import { tintsOf, tintStyle } from "../layout/box-tint.ts";
import { surfaceShown } from "../layout/map-surface.ts";
import { frameOf, presentSteps, presentText, type PresentLine } from "../layout/present.ts";
import {
  DEEPEST_HEADING,
  FOLDER_DOC,
  MARK_KEYS,
  samePath,
  webLinks,
  type MarkKey,
  type PersonIcon,
  type SectionNode,
  type SectionTree,
  conflictsIn,
  dueLabel,
  resolution,
  type Conflict,
  tasksUnder,
  next,
} from "@anur/core";
import type {
  InkStroke,
  MenuEntry,
  PreviewView,
  ThreadView,
} from "../../../shared/ipc-contract.ts";
import {
  issueKey,
  keysOf,
  landingAt,
  type HexColor,
  type Landing,
  type SectionStatus,
} from "@anur/core";
import { anur } from "../bridge.ts";
import { useFeatures } from "../features.ts";
import { onCanvas } from "../layout/map-canvas.ts";
import { marksInText } from "../layout/text-marks.ts";
import {
  STATUSES,
  StatusIcon,
  IconMark,
  ownerOf,
  personKey,
  markPicked,
  DueMark,
  PriorityMark,
  PRIORITIES,
  isProgress,
  statusLabel,
  type Marks,
  type Person,
} from "../layout/marks.tsx";
import { OwnerPicker } from "./OwnerPicker.tsx";
import {
  IssueCard,
  IssuePicker,
  IssueTag,
  connectTracker,
  rememberPlace,
  rememberedPlace,
  trackerStatus,
  useTrackers,
} from "./IssueOnMap.tsx";
import { choiceActs, taskExecutes } from "../layout/map-acts.ts";
import { popPlace, type PopPlace } from "../layout/map-popover.ts";
import { MapPopover } from "./MapPopover.tsx";
import { waitsOn } from "../layout/run-waits.ts";
import { checkState } from "../layout/check-state.ts";
import { sourceLabel } from "../layout/check-fixes.ts";
import { cardPlace, type Rect } from "../layout/card-place.ts";
import { CORNER, MapCard } from "./MapCard.tsx";
import { KINDS, kindOf } from "../layout/map-kinds.ts";
import { deletable, deleteAct, nextSuggestion } from "../layout/map-delete.ts";
import {
  focusIndex,
  keepFocus,
  keptFocus,
  sameChoice,
  useMapClosedHidden,
  useMapFilter,
  useMapViewSet,
  type Focus,
} from "../layout/map-view-state.ts";
import { FOLD_AT, lineY, sideways, type Shape } from "../layout/map-lines.ts";
import { noteAction, recordLayout } from "../layout/map-steps.ts";
import {
  cutCommand,
  dropUnfinished,
  commandsFor,
  typingCommand,
  commandWord,
  type NameCommand,
  ACTION_NAME,
} from "../layout/name-command.ts";
import { useTweened } from "../layout/use-tweened.ts";
import { mapPlaces, titleAt, viewAgain } from "../layout/map-place.ts";
import { branches, pickAfter, shiftClicked, tops, touched } from "../layout/map-group.ts";
import { provideSeen, type Seen } from "../layout/action-match.ts";
import { camera, provideCamera, SHOWN_MS, type CameraTone } from "../layout/map-camera.ts";
import { flight, focusView, zoomedView, ZOOM_STEP } from "../layout/map-focus.ts";
import { VoiceBar } from "./VoiceBar.tsx";
import { voiceAnswering } from "../layout/voice-session.ts";
import { ideasSeen } from "../layout/voice-seen.ts";
import { newFromVoiceChat, voiceChat } from "../layout/voice-chat.ts";
import {
  provideActions,
  provideBoxPath,
  provideOneStep,
  type ActionCall,
  type ActionResult,
} from "../layout/actions.ts";
import {
  branchOf,
  HAND_FONT,
  closedChip,
  isClosed,
  mapBoxes,
  runMark,
  type ActionState,
  type Box,
  type Pos,
} from "../layout/map-boxes.ts";
import { mapSkeleton } from "../layout/map-drawing.ts";
import { dotsAt } from "../layout/map-dots.ts";
import { zoomAfter } from "../layout/map-zoom.ts";
import { BoxSketch, sketchLine } from "./MapSketch.tsx";
import { useMapStyle } from "./map-style-pref.ts";
import { loadMapKeys, saveMapKeys, useMapKeys } from "./map-keys-pref.ts";
import { mapKeys } from "../layout/map-keys.ts";
import "../editor/drawings/assets.ts";
import { EditorView } from "@codemirror/view";
import { asOneStep, changeMap, chatDid, type MapStep } from "../editor/map-history.ts";
import { SectionEditor } from "../editor/section-editor.tsx";
import type { ClickedLink } from "../editor/link-click.ts";
import { appendToSection, sectionNow } from "../editor/section-range.ts";
import { CardLinks } from "./BoxLink.tsx";
import { Markdown, bodyOf } from "./Markdown.tsx";
import { EXECUTE_TIP, FACT_TIP, PURPOSE, ThreadName } from "./ThreadList.tsx";
import { startupMark } from "../startup.ts";
import { ClashPick } from "./MapClashPick.tsx";
import { when } from "./thread-time.ts";
import { track } from "../usage.ts";
import { IS_MAC, keyLabel, modHeld } from "../keys.ts";
import { waitingEdits } from "../layout/waiting-edits.ts";

/**
 * The map (task 7; Mock 3): the doc's sections as boxes, the title in the
 * middle, threads hanging off their sections. It is drawn from the
 * headings, so editing the page redraws it.
 *
 * Drag the background or scroll to pan, pinch or ⌘-scroll to zoom. A section
 * dragged onto another goes under it, and just above or below one goes
 * beside it, in the doc too; let go anywhere else, it is back where it was
 * (as Living Map's mind map does it; see docs/maps.md). Drag from a box's
 * handle onto empty space for a new box under it; a double-click on empty
 * space adds nothing. A click on a box shows its section in Think. Arrow
 * keys move between boxes; Shift+arrow nudges the selected box.
 */

type View = { x: number; y: number; z: number };

/** The smallest zoom a map opens at, where a box's name still reads. */
const READABLE = 0.75;
/** Fit never goes below this: past it, a box's name can't be read (30.27). */
const FIT_MIN = 0.6;

/** At most this many service marks on a thread's chip. */
const MARKS_SHOWN = 3;

/** Where each map was left, by tab and doc and by doc alone (its latest), while the window is open. */
const places = mapPlaces;
/** Boxes already brought into view when asked: a map returned to doesn't go back to one. */
const answered = new Set<number>();
/** After a map returned to is in, how long the title is held as fonts and sizes settle. */
const HELD_MS = 600;
/** A task closed under View's Hide stays this long, fading, before its parent's chip takes it. */
const CLOSED_LEAVE_MS = 1500;
/** Executes asked for this close together are one request for several: they run in order. */
const EXECUTE_TOGETHER_MS = 5000;
/** A delete that takes this many boxes with it is asked for twice. */
const BIG_DELETE = 3;

/** Marks as `map:read` sends them, without the fields that aren't set. */
const marksOf = (
  raw: Record<string, { [K in MarkKey]?: Marks[K] | undefined }>,
): Record<string, Marks> =>
  Object.fromEntries(
    Object.entries(raw).map(([id, m]) => [
      id,
      Object.fromEntries(MARK_KEYS.flatMap((k) => (m[k] ? [[k, m[k]]] : []))) as Marks,
    ]),
  );

/** How long the pointer rests on a box before its card opens: a rest, not a pass or a click. */
const HOVER_MS = 700;

/** The key held with Z to undo, as this computer names it. */
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
/** The hover card's width with its edge, as `.map-peek` draws it. */
const PEEK_W = 342;

/** A change to a heading's marks; null clears one, one left out stays. */
type MarkPatch = { [K in MarkKey]?: Marks[K] | null };

/** What a mark change says in the map's note, as Undo would name it. */
const markSays = (patch: MarkPatch) => {
  const [k, v] = Object.entries(patch)[0] ?? ["status", null];
  const name = {
    status: "Status",
    owner: "Owner",
    priority: "Priority",
    issue: "Issue",
    due: "Due",
    color: "Color",
    together: "Together",
  }[k as MarkKey];
  if (k === "together") return `${name}: ${v ? "on" : "off"}`;
  return `${name}: ${typeof v === "string" ? v.replace(/[-_]/g, " ") : "none"}`;
};

/** Items a host adds to a box's right-click menu, and what picking one does. */
export type BoxMenuExtras = { items: MenuEntry[]; pick: (id: string) => void };

/**
 * What each action on the map is called, and does (31.5): one name wherever it shows,
 * in its pill, the `/` list, the right-click menu and its chat (docs/ux.md).
 */
const COMMAND: Record<NameCommand, { name: string; tip: string }> = {
  build: { name: ACTION_NAME.build, tip: EXECUTE_TIP },
  check: { name: ACTION_NAME.check, tip: FACT_TIP },
  deeper: { name: ACTION_NAME.deeper, tip: "Break it into smaller ideas" },
  plan: { name: ACTION_NAME.plan, tip: "List the tasks to get it done" },
};

/** No command offered: one list for every render, so the state holds still. */
const NO_COMMANDS: readonly NameCommand[] = [];

export function MapView({
  docPath,
  tree,
  docText,
  selected,
  onSelect,
  onAddSection: addSection,
  onDelete: deleteSection,
  onRename: renameSection,
  onMoveSection: moveSection,
  onMoveUnder: moveUnder,
  onCopyBranch: copyBranch,
  onPasteBranch: pasteBranch,
  onOwnPage,
  page,
  onOpenLink,
  notify,
  onUndo: undoEdit,
  onRedo: redoEdit,
  writable,
  docs,
  childOnOpen = false,
  onMenu,
  boxMenuExtras,
  find = null,
  copyLinks = true,
  drawings = true,
  show = null,
  placeKey = docPath,
  shown = true,
}: {
  docPath: string;
  /**
   * Whose place this map keeps: the tab and doc, so two tabs on one doc each
   * keep their own pan and zoom. A tab new to the doc starts where it was last left.
   */
  placeKey?: string;
  tree: SectionTree;
  docText: () => string;
  /** The section shown in Think, by index. */
  selected: number;
  onSelect: (index: number) => void;
  /** Add a section named `name` under `parent`, last or by a sibling; returns its heading path. */
  onAddSection: (
    parent: number,
    name: string,
    by?: { sibling: number; before: boolean },
  ) => string[] | null;
  /** Delete the section at `index` with everything under it, as one undoable edit. */
  onDelete: (index: number) => "deleted" | "failed";
  /** Rename the section at `index`: its heading in the doc changes, so the page follows. */
  onRename: (index: number, name: string) => void;
  /** Move the section at `index` among its siblings, so the page reads as the map does. */
  onMoveSection: (index: number, place: { before: number | null; after: number | null }) => void;
  /** Move the section at `index` with everything under it to be `parent`'s last child; why not, if refused. */
  onMoveUnder: (
    index: number,
    parent: number,
    place?: { before: number | null; after: number | null },
  ) => string | null;
  /** The section at `index` with everything under it, as Markdown. */
  onCopyBranch: (index: number) => string;
  /** Paste Markdown or text under the section at `parent`; why not, if refused. */
  onPasteBranch: (parent: number, md: string) => string | null;
  /** Move the section at `index` with everything under it to a new doc of its own; why not, if refused. */
  onOwnPage?: (index: number) => Promise<{ moved: string; undo: () => void } | { refused: string }>;
  /** The page's editor: a section's text typed in its hover card is typed there. */
  page: () => EditorView | null;
  /** Opens a link clicked in a hover card's text; ⌘-click opens it in a new tab. */
  onOpenLink: (link: ClickedLink, inNewTab: boolean) => void;
  /** Says a problem with an edit in a hover card. */
  notify: (message: string) => void;
  /** Undo and redo the page's last edit. */
  onUndo: () => void;
  onRedo: () => void;
  /** False when the doc can't be edited: boxes still move, but none can be added. */
  writable: boolean;
  /** The folder's docs, to place links to other docs (8.6). */
  docs: readonly string[];
  /** A map just named with Tab: a box under its title, open for a name. */
  childOnOpen?: boolean;
  /** Right-click on the empty canvas: the doc's menu, as the path row's ⋯ has. */
  onMenu?: () => void;
  /** What a box's right-click menu adds here, as the Mac's bookmark. `id` is null until the box has one. */
  boxMenuExtras?: (index: number, id: string | null) => BoxMenuExtras | null;
  /** ⌘F: sections that match, by index, by name or only in their text, and the one on now. */
  find?: {
    query: string;
    hits: ReadonlyMap<number, "name" | "text">;
    current: number | null;
  } | null;
  /** Whether a box's menu offers Copy link: a wiki link means nothing outside the folder. */
  copyLinks?: boolean;
  /** Whether a box's menu offers Add sketch: the web keeps no drawing files. */
  drawings?: boolean;
  /** Asked for from outside, as by a bookmark: this box is brought into view. */
  show?: { index: number; n: number } | null;
  /**
   * In front. False while kept behind another tab (layout/doc-alive.ts), under a hidden
   * <Activity>, which takes its listeners away: it puts nothing in the path row or the panel.
   */
  shown?: boolean;
}) {
  const features = useFeatures();
  // Usage events: what was done on the map, never what its boxes say.
  const onAddSection = useCallback<typeof addSection>(
    (...a) => {
      const path = addSection(...a);
      if (path) track("map.edited", { action: "add" });
      return path;
    },
    [addSection],
  );
  const onDelete: typeof deleteSection = (i) => {
    const r = deleteSection(i);
    if (r === "deleted") track("map.edited", { action: "delete" });
    return r;
  };
  const onRename: typeof renameSection = (i, name) => {
    renameSection(i, name);
    track("map.edited", { action: "rename" });
  };
  const onMoveSection: typeof moveSection = (i, place) => {
    moveSection(i, place);
    track("map.edited", { action: "move" });
  };
  const onMoveUnder: typeof moveUnder = (...a) => {
    const why = moveUnder(...a);
    if (why === null) track("map.edited", { action: "move" });
    return why;
  };
  const onCopyBranch: typeof copyBranch = (i) => {
    track("map.tool_used", { tool: "copy_branch" });
    return copyBranch(i);
  };
  const onPasteBranch: typeof pasteBranch = (parent, md) => {
    const why = pasteBranch(parent, md);
    if (why === null) track("map.edited", { action: "paste" });
    return why;
  };
  const onUndo = () => {
    undoEdit();
    track("map.tool_used", { tool: "undo" });
  };
  const onRedo = () => {
    redoEdit();
    track("map.tool_used", { tool: "redo" });
  };
  const host = useRef<HTMLDivElement>(null);
  /** How this map was left, when it's one returned to. */
  const [came] = useState(() => places.get(placeKey) ?? places.get(docPath));
  // Where VoiceBar puts its button: the end of the map's toolbar.
  const [voiceSlot, setVoiceSlot] = useState<HTMLSpanElement | null>(null);
  /** The section whose list of links is open (8.6). */
  const [openLinks, setOpenLinks] = useState<string | null>(null);
  /** The box last clicked: a choice shows its Use and Explore while picked (30.32). */
  const [focusBox, setFocusBox] = useState<string | null>(null);
  /** The section box last clicked: Execute and Fact-check float above it until a click elsewhere. */
  const [toolsOn, setToolsOn] = useState<string | null>(null);
  /** The list opens upward from a box low in the view, so it stays on screen. */
  const [linksUp, setLinksUp] = useState(false);
  // An open list of links closes on any click outside it, a box's included, and on Esc (30.44).
  useEffect(() => {
    if (!openLinks) return;
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest(".map-linklist, .map-linkcount")) setOpenLinks(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenLinks(null);
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [openLinks]);
  /** Section IDs by heading path, so a heading added above can't hand a box another's ID. */
  const [ids, setIds] = useState<Map<string, string>>(new Map());
  const [moved, setMoved] = useState<Record<string, Pos>>({});
  /** Each heading's status and its owner; null where marks aren't kept (the web map). */
  const [marks, setMarks] = useState<Record<string, Marks> | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  /** The folder's task trackers, such as Linear, and the issues boxes here are linked to. */
  const issues = useTrackers(Object.values(marks ?? {}).flatMap((m) => (m.issue ? [m.issue] : [])));
  /** The box whose issue's card is open, by section ID. */
  const [issueOpen, setIssueOpen] = useState<string | null>(null);
  /** Boxes whose issue is being made, by section ID, with the tracker making it: a faint tag shows where its number will go. */
  const [issueMaking, setIssueMaking] = useState<ReadonlyMap<string, string>>(new Map());
  /**
   * Marks as drawn: a link no tracker that's on owns is kept in the heading
   * but not drawn, as with its plugin off. A linked heading's status is its
   * issue's: main writes it into the heading itself (`main/trackers`).
   */
  const marksShown = useMemo(() => {
    if (!marks) return marks;
    let changed = false;
    const out: Record<string, Marks> = {};
    for (const [id, m] of Object.entries(marks)) {
      if (m.issue && !issues.links.has(m.issue)) {
        const { issue: _hidden, ...rest } = m;
        out[id] = rest;
        changed = true;
      } else out[id] = m;
    }
    return changed ? out : marks;
  }, [marks, issues.links]);
  /** A mark's picker, open beside a box: status or owner. */
  const [markPick, setMarkPick] = useState<{
    kind: "status" | "owner" | "priority" | "due" | "issue";
    id: string;
    /** For "issue": the tracker whose issues are searched. */
    plugin?: string;
  } | null>(null);
  // Folds of made choices opened, and branches folded: this person's view (map-view-state.ts).
  const [unfolded, setUnfolded] = useMapViewSet("unfolded", docPath);
  // Done and cancelled kept hidden: a chip opened to look starts shut each time the doc opens.
  const chipsShutFor = useRef<string | null>(null);
  useEffect(() => {
    if (chipsShutFor.current === docPath) return;
    chipsShutFor.current = docPath;
    setUnfolded((u) => new Set([...u].filter((id) => !id.startsWith("c:"))));
  });
  /** Chips opened because a hidden box was chosen: they shut once the choice moves to an open one. */
  const chipsOpenedForChoice = useRef<string[]>([]);
  const [folded, setFolded, followFolded] = useMapViewSet("folded", docPath);
  const [filter, setFilter] = useMapFilter(docPath);
  // View's icon on the rail says how many marks the map is filtered by.
  const [closedHidden, setClosedHidden] = useMapClosedHidden(docPath);
  /** Closed a moment ago: they stay, fading, for a beat, so a tick doesn't make a box jump away. */
  const [closedKept, setClosedKept] = useState<ReadonlySet<string>>(new Set());
  const leaveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = leaveTimers.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
    };
  }, []);
  const statusWas = useRef<Readonly<Record<string, Marks>> | null>(null);
  useEffect(() => {
    const was = statusWas.current;
    statusWas.current = marksShown;
    if (!closedHidden || !was || !marksShown) return;
    const now = Object.entries(marksShown)
      .filter(([id, m]) => isClosed(m.status) && id in was && !isClosed(was[id]?.status))
      .map(([id]) => id);
    if (!now.length) return;
    setClosedKept((k) => new Set([...k, ...now]));
    // Each its own beat: closed again after a reopen, it starts over.
    for (const id of now) {
      clearTimeout(leaveTimers.current.get(id));
      leaveTimers.current.set(
        id,
        setTimeout(() => {
          leaveTimers.current.delete(id);
          setClosedKept((k) => new Set([...k].filter((x) => x !== id)));
        }, CLOSED_LEAVE_MS),
      );
    }
  }, [marksShown, closedHidden]);
  const hideClosed = (hide: boolean) => {
    noteAction(hide ? "Hide done and cancelled" : "Show done and cancelled");
    setClosedHidden(hide);
    setClosedKept(new Set());
    // The chips opened under the last Hide start shut again.
    setUnfolded((u) => new Set([...u].filter((id) => !id.startsWith("c:"))));
    // Off the map, they can't also be asked for.
    if (hide && filter.status.some(isClosed))
      setFilter({ ...filter, status: filter.status.filter((s) => !isClosed(s)) });
  };
  const filteredBy = filterCount(filter) + Number(closedHidden);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("anur:map-filter", { detail: { count: filteredBy } }));
    return () => {
      window.dispatchEvent(new CustomEvent("anur:map-filter", { detail: { count: 0 } }));
    };
  }, [filteredBy]);
  const fold = (next: ReadonlySet<string>) => {
    noteAction(next.size > folded.size ? "Fold a branch" : "Open a branch");
    setFolded(next);
  };
  // The folder's people, who own headings (owners): read again when someone's added.
  const [peopleN, setPeopleN] = useState(0);
  useEffect(() => {
    if (marks === null) return;
    let current = true;
    void anur.call("people:list", {}).then((r) => {
      if (current) setPeople(r.people);
    });
    return () => {
      current = false;
    };
  }, [marks === null, peopleN]);
  useEffect(
    () =>
      anur.on("people:changed", () => {
        setPeopleN((n) => n + 1);
      }),
    [],
  );
  /** Someone new, by name and icon, made the owner of the box `id`. */
  const addOwner = (id: string, name: string, icon: PersonIcon) => {
    setMarkPick(null);
    // A name the folder already has is that person, not someone new.
    const known = people.find(
      (p) =>
        p.name.toLowerCase() === name.toLowerCase() ||
        p.handle?.toLowerCase() === name.toLowerCase(),
    );
    if (known) {
      setMark(id, { owner: personKey(known) });
      return;
    }
    setPeople((ps) => [...ps, { handle: null, name, icon }]);
    void anur.call("people:set", { key: name, icon });
    setMark(id, { owner: name });
  };
  /** Someone's new name and icon (owners): shown at once, kept in .anur by their key. */
  const editPerson = (key: string, name: string, icon: PersonIcon) => {
    setPeople((ps) => ps.map((p) => (personKey(p) === key ? { ...p, key, name, icon } : p)));
    void anur.call("people:set", { key, icon, name });
  };
  /** A heading's status or owner, set: shown at once, kept in .anur by its section ID. */
  /** Marks as drawn now, for the undo step a change records. */
  const marksNow = useRef(marks);
  marksNow.current = marks;
  /** A status or owner, changed and kept, as one step ⌘Z takes back. */
  /** One change to the marks of one box or several, as one step for ⌘Z. */
  const setMarksOn = (ids: readonly string[], patch: MarkPatch) => {
    // A linked box's status is its issue's: its tracker is told even when the kept mark
    // already says so, and the person is told when the tracker doesn't take it.
    if (patch.status) {
      const status = patch.status;
      for (const id of ids) {
        const url = marksNow.current?.[id]?.issue;
        const link = url ? issues.links.get(url) : undefined;
        if (!url || !link || link.issue?.status === trackerStatus(status)) continue;
        const name = issues.trackerOf(url)?.name ?? "The tracker";
        const was = marksNow.current?.[id]?.status ?? null;
        void issues.setStatus(url, status).then((why) => {
          if (!why) return;
          setNote(`${name} didn’t take the status. ${why}`);
          // The issue kept its status, so the box goes back to it, unless it was set again since.
          if (marksNow.current?.[id]?.status !== status) return;
          const back = link.issue?.status ?? was;
          changeMap(page(), {
            kind: "marks",
            path: docPath,
            items: [{ id, before: { status }, after: { status: back } }],
          });
        });
      }
    }
    const keys = MARK_KEYS.filter((k) => patch[k] !== undefined);
    const items = ids.flatMap((id) => {
      const was = marksNow.current?.[id] ?? {};
      const before = Object.fromEntries(keys.map((k) => [k, was[k] ?? null])) as MarkPatch;
      return keys.some((k) => (patch[k] ?? null) !== before[k])
        ? [{ id, before, after: patch }]
        : [];
    });
    if (!items.length) return;
    noteAction(markSays(patch));
    changeMap(page(), { kind: "marks", path: docPath, items });
  };
  const setMark = (id: string, patch: MarkPatch) => {
    setMarksOn([id], patch);
  };
  const applyMark = useCallback((id: string, patch: MarkPatch) => {
    setMarks((all) => {
      const next = { ...(all ?? {}) };
      const was: Partial<Record<MarkKey, string>> = next[id] ?? {};
      next[id] = Object.fromEntries(
        MARK_KEYS.flatMap((k) => {
          const v = patch[k] === undefined ? was[k] : patch[k];
          return v ? [[k, v]] : [];
        }),
      );
      return next;
    });
  }, []);
  // A line for the map's note from the panel, as "Nothing left to run" (31.8).
  useEffect(() => {
    const on = (e: Event) => {
      setNote((e as CustomEvent<string>).detail);
    };
    window.addEventListener("anur:map-note", on);
    return () => {
      window.removeEventListener("anur:map-note", on);
    };
  }, []);
  // A map step done, undone or redone, here or from the page: drawn at once (map-history keeps it).
  useEffect(() => {
    const on = (e: Event) => {
      const step = (e as CustomEvent<MapStep>).detail;
      if (step.path !== docPath) return;
      if (step.kind === "marks") for (const it of step.items) applyMark(it.id, it.after);
      else if (step.kind === "places") placeHere.current(step.after);
    };
    window.addEventListener("anur:map-step", on);
    return () => {
      window.removeEventListener("anur:map-step", on);
    };
  }, [docPath, applyMark]);
  /** The sections as drawn now, for a read to be matched to. */
  const headingsNow = useRef({ key: "", keys: [] as string[], levels: "" });
  useLayoutEffect(() => {
    const keys = keysOf(tree);
    const levels = tree.sections.map((x) => x.level).join(",");
    headingsNow.current = { key: `${keys.join("\u0002")}\u0003${levels}`, keys, levels };
  }, [tree]);
  // A mark an agent (anur_set_mark) or the page set: read the doc's marks again.
  const reread = useCallback(
    (path: string) => {
      if (path !== docPath) return;
      const asked = headingsNow.current;
      void anur.call("map:read", { path: docPath, text: textNow.current() }).then((r) => {
        // The headings changed since: the read that follows them brings their marks.
        if (!r.marks || headingsNow.current.key !== asked.key) return;
        // The boxes' IDs come from the same read as the marks filed under them: marks alone,
        // beside IDs read earlier, could find no box and vanish from the map (2027-01-01).
        if (r.ids.length === asked.keys.length) {
          setIds(new Map(r.ids.map((id, i) => [asked.keys[i] ?? id, id])));
          readFor.current = { keys: asked.keys, levels: asked.levels };
        }
        setMarks(marksOf(r.marks));
      });
    },
    [docPath],
  );
  // And when the marks in the doc's text change: one written to the file from the
  // terminal is told before the page has the new text, so the read that tells it
  // finds the old marks; this one, once the text arrives, finds the new.
  const textMarks = marksInText(tree);
  const marksRead = useRef(textMarks);
  useEffect(() => {
    if (marksRead.current === textMarks) return;
    marksRead.current = textMarks;
    reread(docPath);
  }, [textMarks, docPath, reread]);
  useEffect(() => {
    const onPage = (e: Event) => {
      reread((e as CustomEvent<{ path: string }>).detail.path);
    };
    window.addEventListener("anur:marks-changed", onPage);
    const off = anur.on("map:marks-changed", ({ path }) => {
      reread(path);
    });
    return () => {
      window.removeEventListener("anur:marks-changed", onPage);
      off();
    };
  }, [reread]);
  /** The status picker's highlighted row (0 is No status), moved by ↑↓; null: the box's own. */
  const [statusAt, setStatusAt] = useState<number | null>(null);
  useEffect(() => {
    setStatusAt(null);
  }, [markPick]);
  const statusLit =
    statusAt ??
    (markPick ? STATUSES.findIndex((x) => x.id === marksShown?.[markPick.id]?.status) + 1 : 0);
  // A picker that would run past the map's bottom, or under its tools, opens upward.
  const [markUp, setMarkUp] = useState(false);
  useLayoutEffect(() => {
    if (!markPick) {
      setMarkUp(false);
      return;
    }
    const pick = host.current?.querySelector<HTMLElement>(".map-mark-pick");
    const view = host.current?.getBoundingClientRect();
    if (!pick || !view) return;
    const box = pick.parentElement?.getBoundingClientRect();
    if (!box) return;
    // Room for it below the box, clear of the zoom and Fit bar.
    setMarkUp(box.bottom + 6 + pick.getBoundingClientRect().height > view.bottom - 64);
  }, [markPick]);
  // An issue's card that would run past the map's bottom opens upward; a click elsewhere closes it.
  const [issueUp, setIssueUp] = useState(false);
  useLayoutEffect(() => {
    const card = host.current?.querySelector<HTMLElement>(".map-issue-card");
    const view = host.current?.getBoundingClientRect();
    const box = card?.parentElement?.getBoundingClientRect();
    if (!card || !view || !box) {
      setIssueUp(false);
      return;
    }
    setIssueUp(box.bottom + 6 + card.getBoundingClientRect().height > view.bottom - 64);
  }, [issueOpen]);
  useEffect(() => {
    if (!issueOpen) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest(".map-issue-card, .map-issue")) setIssueOpen(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIssueOpen(null);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [issueOpen]);
  /** The box whose conflict's choices are open, by ID. */
  const [clashAt, setClashAt] = useState<string | null>(null);
  useEffect(() => {
    if (!clashAt) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest(".map-clash-pick, .map-mark.conflict"))
        setClashAt(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setClashAt(null);
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc, true);
    };
  }, [clashAt]);
  // A click anywhere else closes a mark's picker.
  useEffect(() => {
    if (!markPick) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest(".map-mark-pick")) setMarkPick(null);
    };
    document.addEventListener("pointerdown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
    };
  }, [markPick]);

  /** A section that is done or cancelled, or sits under one that is. */
  const closedAt = (index: number): boolean => {
    for (let at: number | null = index; at !== null; at = tree.sections[at]?.parent ?? null)
      if (isClosed(marksShown?.[idOf(at)]?.status)) return true;
    return false;
  };
  // A section chosen elsewhere, such as the outline, opens the branches it's folded in.
  /** The section last chosen, by its ID and its place: the same one at a new index isn't a new choice. */
  const chosen = useRef<{ id: string; key: string } | null>(null);
  useEffect(() => {
    // A heading added above, as a teammate's sync does, moves the chosen section's index
    // and nothing else: the branch it's folded in stays folded.
    const now = { id: idOf(selected), key: keys[selected] ?? "" };
    const same = sameChoice(chosen.current, now);
    chosen.current = now;
    if (same) return;
    // Hidden as done or cancelled, it shows: the chips it may be behind open.
    if (closedHidden && !laid.some((b) => b.kind === "section" && b.index === selected)) {
      const chips: string[] = [];
      for (let at = tree.sections[selected]?.parent ?? null; at !== null;) {
        chips.push(closedChip(idOf(at)));
        at = tree.sections[at]?.parent ?? null;
      }
      chipsOpenedForChoice.current = chips;
      setUnfolded((u) => new Set([...u, ...chips]));
    } else if (chipsOpenedForChoice.current.length > 0 && !closedAt(selected)) {
      const opened = chipsOpenedForChoice.current;
      chipsOpenedForChoice.current = [];
      setUnfolded((u) => new Set([...u].filter((id) => !opened.includes(id))));
    }
    if (folded.size === 0) return;
    const shut: string[] = [];
    for (let at = tree.sections[selected]?.parent ?? null; at !== null;) {
      const id = idOf(at);
      if (folded.has(id)) shut.push(id);
      at = tree.sections[at]?.parent ?? null;
    }
    if (shut.length) fold(new Set([...folded].filter((id) => !shut.includes(id))));
    // Only a new selection opens a branch: folding the selected one's parent stays folded.
  }, [selected]);
  /** Threads and proposals are in: what hangs off the sections is part of the first frame. */
  const [threadsIn, setThreadsIn] = useState(false);
  const [previewsIn, setPreviewsIn] = useState(false);
  /** Saved positions have arrived: only then is the first fit right. */
  const [loaded, setLoaded] = useState(false);
  /** Saved positions are late: frame the map without them, and move boxes when they come. */
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      setWaited(true);
    }, 1200);
    return () => {
      window.clearTimeout(t);
    };
  }, []);
  const [threads, setThreads] = useState<ThreadView[]>([]);
  /** The thread box last clicked: Delete or Backspace deletes that thread, as Think's Delete does. */
  const picked = useRef<string | null>(null);
  /** The step last clicked, while its section stays selected: Delete or Backspace takes it off the map. */
  /** A faint option clicked: `/` acts on it, not on the box its chat hangs from. */
  const [optPick, setOptPick] = useState<string | null>(null);
  const [previews, setPreviews] = useState<PreviewView[]>([]);
  /** When to read the proposed edits again, once one landing by itself should be in. */
  const landingTimer = useRef<number | undefined>(undefined);
  const previewed = useMemo(() => new Set(previews.map((p) => p.thread)), [previews]);
  const [view, setView] = useState<View | null>(null);
  /** The view as last drawn, for a drag already under way: a scroll mid-drag moves the map under it. */
  const viewNow = useRef(view);
  /** A drag under way, done again at its last pointer: the map scrolled or zoomed under a held box. */
  const following = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    viewNow.current = view;
    following.current?.();
  }, [view]);
  /** The person panned or zoomed: the map stays where they put it. Until then it fits itself. */
  const userMoved = useRef(came?.userMoved ?? false);
  /** Returned to and still drawing: the title is held where it was left. */
  const [held, setHeld] = useState(came !== undefined);
  /** The selection the map was left with, until another is picked: it isn't panned to. */
  const leftOn = useRef(came?.selected ?? null);
  /** The pointer is over the map: nothing moves the view on its own while it is (30.40). */
  const pointerIn = useRef(false);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  /**
   * A section being dragged: it stays where it is, a copy follows the pointer
   * (its middle at x, y), and `landing` is where a drop would put it.
   */
  const [carry, setCarry] = useState<{
    id: string;
    /** The sections that move: the one dragged, or each of several picked together. */
    ids: readonly string[];
    x: number;
    y: number;
    landing: Landing | null;
  } | null>(null);
  /**
   * No box picked (as a click on empty map or Escape leaves it, as on Miro or Figma): the
   * picked box's highlight goes, Style shows the map's own look and a box's
   * keys wait, while the chat beside it stays on the section it was on. A click on a box,
   * an arrow key or a section picked from elsewhere picks again.
   */
  const [unpicked, setUnpicked] = useState(false);
  useEffect(() => {
    setUnpicked(false);
  }, [selected]);
  /** Things picked together, by box id, with a box dragged out on empty map: they go together, and the sections among them move together. */
  const [group, setGroup] = useState<ReadonlySet<string>>(() => new Set());
  /**
   * Let go of everything picked, whatever kind of box: a section, a group, a choice or an
   * edit, a chat's label, and the Execute bar over a task. The one way an empty click and
   * Escape clear the map, so no kind of box is left looking picked (each kept its own).
   */
  const letGo = () => {
    setUnpicked(true);
    setGroup(new Set());
    setOptPick(null);
    setFocusBox(null);
    setToolsOn(null);
    picked.current = null;
  };
  /** That box while it is dragged out, in the map's own units. */
  const [marquee, setMarquee] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  /** Space held: a drag on empty map moves the map, as the trackpad does. */
  const spaceDown = useRef(false);
  const [spacePan, setSpacePan] = useState(false);
  /** A section cut with ⌘X: it moves, threads and all, where ⌘V is pressed. */
  const [cutId, setCutId] = useState<string | null>(null);
  /** Naming a new box: where it goes, and its parent when it was drawn from a box. */
  const [makingDrawing, setMakingDrawing] = useState(false);
  /** Hand-drawn, as Excalidraw draws, when picked in Settings → Appearance. */
  const hand = useMapStyle() === "hand";
  // The handwriting loads when first asked for: boxes are measured again once it's in.
  const [handFont, setHandFont] = useState(false);
  useEffect(() => {
    if (!hand || handFont) return;
    let on = true;
    void document.fonts.load(`15px ${HAND_FONT}`).then(() => {
      if (on) setHandFont(true);
    });
    return () => {
      on = false;
    };
  }, [hand, handFont]);
  const keysShown = useMapKeys();
  /** A line as the map style draws it: one path, or its sketched strokes. */
  const line = (
    key: string,
    className: string,
    d: string,
    marker?: string,
    /** A colored branch's line (36.3): its color's line shade. */
    style?: CSSProperties,
  ) =>
    hand
      ? sketchLine(key, d, className.includes("thread")).map((sd, i, all) => (
          <path
            key={`${key}:${String(i)}`}
            className={className}
            d={sd}
            style={style}
            {...(marker && i === all.length - 1 ? { markerEnd: marker } : {})}
          />
        ))
      : [
          <path
            key={key}
            className={className}
            d={d}
            style={style}
            {...(marker ? { markerEnd: marker } : {})}
          />,
        ];
  /** The map as an Excalidraw drawing beside the doc, opened in a tab. */
  const openAsDrawing = async (newTab: boolean) => {
    const skeleton = mapSkeleton(
      boxes.map((b) => ({
        id: b.id,
        kind: b.kind,
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        heading: b.kind === "link" ? `→ ${b.heading}` : b.heading,
        sub: b.sub,
        parent: b.parent,
      })),
      [],
    );
    // Excalidraw's own types don't resolve here: the calls used, typed.
    const ex = (await import("@excalidraw/excalidraw")) as unknown as {
      convertToExcalidrawElements: (s: unknown[], o: { regenerateIds: boolean }) => unknown[];
      serializeAsJSON: (e: unknown[], a: Record<string, unknown>, f: unknown, t: "local") => string;
      exportToSvg: (o: Record<string, unknown>) => Promise<SVGSVGElement>;
    };
    // Labels are sized as they're made: draw them once first, so Excalidraw has
    // its hand-drawn font loaded and measures with it, not a narrower stand-in.
    // The picture carries Excalifont as a data URL: in the page a moment, the
    // window has the font, and the labels below are measured with it.
    const probe = await ex.exportToSvg({
      elements: ex.convertToExcalidrawElements(skeleton, { regenerateIds: false }),
      appState: {},
      files: {},
    });
    probe.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden";
    document.body.appendChild(probe);
    await document.fonts.load('18px "Excalifont"').catch(() => undefined);
    await document.fonts.ready;
    probe.remove();
    const elements = ex.convertToExcalidrawElements(skeleton, { regenerateIds: false });
    const scene = ex.serializeAsJSON(elements, { viewBackgroundColor: "#ffffff" }, {}, "local");
    const name = `${(docPath.split("/").pop() ?? docPath).replace(/\.md$/i, "")} - Map`;
    const r = await anur.call("drawing:create", { near: docPath, name, scene });
    if (r.kind === "created")
      window.dispatchEvent(new CustomEvent("anur:open-path", { detail: { path: r.path, newTab } }));
  };
  /** The section being renamed in its box, by index. */
  const [renaming, setRenaming] = useState<number | null>(null);
  const [adding, setAdding] = useState<{ at: Pos; screen: Pos; parent: number } | null>(null);
  /** An arrow being drawn from a box's handle. */
  const [linking, setLinking] = useState<{ from: string; to: Pos; over: number | null } | null>(
    null,
  );
  /** The box under the pointer, after a moment: its section's text shows beside it. */
  /** What the pointer rests on: a section, "s:<index>", or an option, "o:<id>". */
  const [peek, setPeek] = useState<string | null>(null);
  /** The pop-ups last seen on the box whose card is open, on screen. */
  const ownPops = useRef<{ key: string | null; rects: Rect[] }>({ key: null, rects: [] });
  const peekTimer = useRef(0);
  const peekWant = useRef<string | null>(null);
  const peekClose = useRef(0);
  /** A card asked for with ⌘-click, ⌘I or the box's menu: it stays until Escape or a click elsewhere. */
  const peekHeld = useRef(false);
  const showCard = (index: number) => {
    peekWant.current = null;
    window.clearTimeout(peekTimer.current);
    window.clearTimeout(peekClose.current);
    peekHeld.current = true;
    setPeek(`s:${String(index)}`);
  };
  const closeCard = () => {
    if (!peekHeld.current) return;
    peekHeld.current = false;
    setPeek(null);
  };
  /** A box as the page has it now, with its link: the last one in its own text. */
  const boxOnPage = (index: number) => {
    const main = page();
    const s = tree.sections[index];
    const node = main && s ? sectionNow(main.state, docPath.split("/").pop() ?? docPath, s) : null;
    if (!main || !node) return null;
    const from = node.headingRange?.to ?? node.ownRange.from;
    const link = webLinks(main.state.doc.sliceString(from, node.ownRange.to)).at(-1);
    return {
      main,
      node,
      link: link ? { ...link, from: from + link.from, to: from + link.to } : null,
    };
  };
  /** A line of its own at the end of a section's own text: a picture's embed. */
  const addToSection = (
    at: NonNullable<ReturnType<typeof boxOnPage>>,
    md: string,
    userEvent: string,
  ) => {
    const end = at.node.ownRange.to;
    const doc = at.main.state.doc;
    // A bullet, or the doc's last section, as a reply is added.
    if (at.node.level > DEEPEST_HEADING || end >= doc.length) {
      appendToSection(at.main, at.node, md);
      return;
    }
    // Its own paragraph, with a blank line before the next heading.
    const before = doc.sliceString(Math.max(0, end - 2), end);
    const lead = before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    at.main.dispatch({ changes: { from: end, insert: `${lead}${md}\n\n` }, userEvent });
  };
  /**
   * Pictures dropped or pasted on a box (36.4): each kept where Obsidian keeps
   * attachments, then embedded in the box's text, so the first shows in the box.
   */
  const putPictures = async (
    index: number,
    files: { name: string; type: string; data: string }[],
  ) => {
    if (!writable || index <= 0) return;
    const embeds: string[] = [];
    for (const f of files) {
      const r = await anur.call("image:save", { from: docPath, ...f });
      if (r.kind === "saved") embeds.push(pictureEmbed(r.name));
      else setNote(r.reason);
    }
    const at = boxOnPage(index);
    if (!at || !embeds.length) return;
    noteAction(embeds.length === 1 ? "Add picture" : "Add pictures");
    addToSection(at, embeds.join("\n"), "input.image");
    track("map.edited", { action: "picture" });
  };
  /**
   * Add sketch on a box: a blank drawing named for it, embedded in its text so it
   * shows in the box, and opened beside to draw on, as / → Drawing does on the page.
   */
  const sketchBox = async (index: number) => {
    const name = tree.sections[index]?.path.at(-1);
    if (!writable || index <= 0 || !name) return;
    const r = await newDrawing(docPath, name);
    if ("reason" in r) {
      setNote(r.reason);
      return;
    }
    const at = boxOnPage(index);
    if (!at) return;
    noteAction("Add sketch");
    addToSection(at, r.embed, "input.drawing");
    track("map.edited", { action: "sketch" });
    openDrawing(r.path);
  };
  /** A picture opened full size from its box, over the map. */
  const [bigPicture, setBigPicture] = useState<{
    targets: string[];
    at: number;
    /** A diagram, already drawn: shown as it is. */
    url?: string;
  } | null>(null);
  /** The box a picture is dragged over, marked to take it. */
  const [dropOn, setDropOn] = useState<string | null>(null);
  /**
   * The box the pointer just left, kept raised with its + showing for as long as
   * the + lingers (styles/map.css), so the way out to the + across the fold circle keeps it.
   */
  const [lingering, setLingering] = useState<string | null>(null);
  const lingerTimer = useRef(0);
  /** The section whose text is being typed in its hover card, by keyOf: the card stays put. */
  const [editing, setEditing] = useState<string | null>(null);
  const editingNow = useRef(editing);
  editingNow.current = editing;
  /** Pointer on a box opens its text after a moment; the text stays while the pointer is on it. */
  // The − of the box under the pointer shows, as its + does (Miro's mind map does the same).
  // A rule in its own style element: a redraw of the circle (folded, opened) can't drop it,
  // and a hover over boxes needn't redraw the map.
  const nearStyle = useRef<HTMLStyleElement>(null);
  const nearFold = useRef<string | undefined>(undefined);
  const foldNear = (id: string | undefined) => {
    if (id === nearFold.current || !nearStyle.current) return;
    nearFold.current = id;
    nearStyle.current.textContent = id
      ? `.map-branch-fold[data-fold="${CSS.escape(id)}"] { opacity: 1 !important; }`
      : "";
  };
  const onHover = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (!target.closest(".map-branch-fold"))
      foldNear(target.closest<HTMLElement>("[data-box]")?.dataset.box);
    if (editingNow.current || peekHeld.current) return;
    if (target.closest(".map-peek")) {
      window.clearTimeout(peekClose.current);
      return;
    }
    // A conflict's picker shows its own card, never the box's text.
    if (target.closest(".map-clash-pick")) {
      peekWant.current = null;
      window.clearTimeout(peekTimer.current);
      window.clearTimeout(peekClose.current);
      setPeek(null);
      return;
    }
    // The + beside a box is a button of its own: resting on it isn't resting on the box.
    const i = target.closest(".map-handle")
      ? null
      : (target.closest<HTMLElement>("[data-peek]")?.dataset.peek ?? null);
    if (i === null) {
      // A moment to cross the gap from the box to its text.
      peekWant.current = null;
      window.clearTimeout(peekTimer.current);
      window.clearTimeout(peekClose.current);
      peekClose.current = window.setTimeout(() => {
        setPeek(null);
      }, 300);
      return;
    }
    window.clearTimeout(peekClose.current);
    if (i === peekWant.current) return;
    peekWant.current = i;
    window.clearTimeout(peekTimer.current);
    peekTimer.current = window.setTimeout(() => {
      setPeek(i);
    }, HOVER_MS);
  };
  const placeNew = useRef<{ path: string[]; at: Pos } | null>(null);
  /** The side each box under the title sits on in the mind map, so adding one moves no other. */
  const sidesKept = useRef(new Map<string, -1 | 1>(came?.sides));
  /** Each Tidy: the layout runs again with no sides kept. */
  const [tidied, setTidied] = useState(0);
  /** When the person last clicked a box: the map doesn't then pan away to boxes that reappear. */
  const clickedAt = useRef(0);
  /** Fit was pressed: the next framing shows the whole map, however small. */
  const fitAll = useRef(false);
  /** A section just made by Tab or Enter: picked once it is in the tree. */
  const freshNew = useRef<{ path: string[]; armed: boolean } | null>(null);
  /** That section's heading path while it still has the name it was made with: typing names it. */
  const freshPath = useRef<string[] | null>(null);
  /** The key that opened a name for typing: the name starts as it, in place of the old one. */
  const typedFirst = useRef<string | null>(null);
  /** Tab pressed while naming: the child to add next, once the name has landed. */
  const nextAdd = useRef<{ key: "Tab"; at: number; wait: boolean } | null>(null);
  /** ⌘S or ⌘A pressed while naming: the picker to open once the name has landed. */
  const nextPick = useRef<{ kind: "status" | "owner"; until: number } | null>(null);
  const [freshIndex, setFreshIndex] = useState<number | null>(null);
  /** A command typed in full in the line being edited: it stays as typed, tinted, and the line's Enter runs it. */
  const [runNamed, setRunNamed] = useState<NameCommand | null>(null);
  /** That line as it stands, while it holds a command: for its tint and the line under the box. */
  const [typedNow, setTypedNow] = useState("");
  /** `/` or the start of a command is at the caret in that name: the commands a list under the box offers. */
  const [runOffer, setRunOffer] = useState<readonly NameCommand[]>(NO_COMMANDS);
  /** The one of them Enter or Tab picks; the arrows move it. */
  const [runPick, setRunPick] = useState(0);
  /** Escape closed that list: it stays closed until the slash word is gone. */
  const runOfferOff = useRef(false);
  const nameBox = useRef<HTMLInputElement>(null);
  /** What to run on a box once its new name is in the doc, with the note typed after the command. */
  const runAfter = useRef<{ at: number; run: NameCommand; note: string; until: number } | null>(
    null,
  );
  /** `/` on a picked box: its commands, what's typed after the slash, and the one picked. */
  const [boxMenu, setBoxMenu] = useState<{
    index: number;
    typed: string;
    pick: number;
    /** On a faint option: only Deeper, which explores it in its own chat. */
    option?: string;
  } | null>(null);
  /** A command's note on the title (31.20), whose line is the file's name: ⇥ on it in the `/` list. A section's is typed in its line. */
  const [noting, setNoting] = useState<{ index: number; run: NameCommand; text: string } | null>(
    null,
  );
  /** Where a box's chat offers Execute: a doc Anur can write to, with Execute and Fact-check on. */
  const canRunNamed = features.actions && writable && docPath !== FOLDER_DOC;
  /** Set by Escape so the blur that follows doesn't save the name. */
  const cancelRename = useRef(false);
  /** A short note on the map: what a key just did to the doc, or why it didn't. */
  const [note, setNote] = useState<string | null>(null);
  /** A branch just moved to its own page: the note says where, with Undo. */
  const [movedOut, setMovedOut] = useState<{ says: string; undo: () => void } | null>(null);
  useEffect(() => {
    if (!movedOut) return;
    const t = window.setTimeout(() => {
      setMovedOut(null);
    }, 8000);
    return () => {
      window.clearTimeout(t);
    };
  }, [movedOut]);
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => {
      setNote(null);
    }, 3200);
    return () => {
      window.clearTimeout(t);
    };
  }, [note]);
  const textNow = useRef(docText);
  textNow.current = docText;
  /**
   * The run order on the tasks of the box picked or pointed at, when it has tasks under it
   * (38.21): numbers only then, none at rest; a Together box's lanes share numbers.
   */
  const runOrder = useMemo(() => {
    // The box pointed at when it has tasks under it, else the one picked: pointing at a
    // numbered task keeps its plan's numbers. A click on empty map picks none.
    const plan = (i: number) => {
      const n = tree.sections[i];
      return n && i !== 0 && tasksUnder(tree.sections, n).length > 0 ? n : undefined;
    };
    const node =
      (peek?.startsWith("s:") ? plan(Number(peek.slice(2))) : undefined) ??
      (unpicked ? undefined : plan(selected));
    if (!node) return new Map<number, number>();
    return next.order(textNow.current(), tree, node.path);
  }, [peek, selected, unpicked, tree]);
  /** The doc's plans running now, and how far on each is, on its box only while it runs (38.23). */
  const allPlans = usePlans();
  const docPlans = useMemo(() => going(allPlans, docPath), [allPlans, docPath]);
  const planCounts = useMemo(
    () =>
      docPlans.flatMap((p) => {
        if (!p.box) return [];
        const steps = planLines(p, tree.sections, threads).filter((l) => l.state !== "section");
        const ended = steps.filter((l) => l.state === "done" || l.state === "skipped").length;
        return [{ box: p.box, says: `${String(ended)} of ${String(steps.length)}` }];
      }),
    [docPlans, tree, threads],
  );
  /** Counts each move, Tidy or undo of places, so a read asked before one is stale. */
  const placedN = useRef(0);

  /** Pen strokes on this map (every device's), and what the pen is doing. */
  const [ink, setInk] = useState<InkStroke[]>([]);
  const [pen, setPen] = useState<"off" | "draw" | "erase">("off");
  const [inkNow, setInkNow] = useState<[number, number][] | null>(null);
  useEffect(() => {
    let current = true;
    setInk([]);
    void anur.call("map:ink", { path: docPath, text: textNow.current() }).then((r) => {
      if (current) setInk(r.strokes);
    });
    return () => {
      current = false;
    };
  }, [docPath]);

  // Section IDs and saved positions, read again when the headings change.
  const headings = tree.sections.map((s) => s.path.join("\u0000")).join("\u0001");
  /** The sections' keys and levels as the IDs were last read for them. */
  const readFor = useRef<{ keys: string[]; levels: string }>({ keys: [], levels: "" });
  useEffect(() => {
    let current = true;
    const keys = keysOf(tree);
    const levels = tree.sections.map((x) => x.level).join(",");
    startupMark("map asked for its IDs");
    const asked = placedN.current;
    void anur.call("map:read", { path: docPath, text: textNow.current() }).then((r) => {
      startupMark("map got its IDs");
      if (!current) return;
      const read = new Map(r.ids.map((id, i) => [keys[i] ?? id, id]));
      setIds(read);
      // A folded box whose ID changed since it was folded is found again by its place.
      if (read.size > 0) followFolded(read);
      readFor.current = { keys, levels };
      // A section drawn before its ID was read keeps the side it was drawn on:
      // one just made, or one moved to a new place, whose ID still carries
      // the side of the branch it came from.
      r.ids.forEach((id, i) => {
        const temp = `new:${keys[i] ?? ""}`;
        const side = sidesKept.current.get(temp);
        if (side === undefined) return;
        sidesKept.current.delete(temp);
        sidesKept.current.set(id, side);
      });
      // A move or Tidy since it was asked is newer than what it read.
      if (placedN.current === asked) setMoved(r.positions);
      setMarks(r.marks ? marksOf(r.marks) : null);
      setLoaded(true);
    });
    return () => {
      current = false;
    };
  }, [docPath, headings]);

  // Threads hang off their sections; a dot marks one with a preview waiting.
  useEffect(() => {
    let current = true;
    const load = () => {
      const text = textNow.current();
      void anur.call("thread:list", { path: docPath, text }).then((r) => {
        if (!current) return;
        setThreads(r.threads.filter((t) => !t.closed));
        setThreadsIn(true);
      });
      void anur.call("preview:list", { path: docPath, text }).then((r) => {
        if (!current) return;
        // Only what waits on the person: an edit landing by itself is held back (waiting-edits.ts).
        const { shown, recheckIn } = waitingEdits(r.previews);
        window.clearTimeout(landingTimer.current);
        if (recheckIn !== null) landingTimer.current = window.setTimeout(load, recheckIn + 50);
        setPreviews(shown);
        setPreviewsIn(true);
      });
    };
    load();
    const off = anur.on("thread:event", (e) => {
      if (e.kind === "thread" && e.path === docPath) load();
    });
    // Deleted in Think, or here: its box goes.
    const onDeleted = (e: Event) => {
      const { thread } = (e as CustomEvent<{ thread: string }>).detail;
      setThreads((ts) => ts.filter((t) => t.id !== thread));
    };
    window.addEventListener("anur:thread-deleted", onDeleted);
    const offPreviews = anur.on("preview:changed", ({ path }) => {
      if (path === docPath) load();
    });
    return () => {
      current = false;
      window.clearTimeout(landingTimer.current);
      off();
      offPreviews();
      window.removeEventListener("anur:thread-deleted", onDeleted);
    };
  }, [docPath, headings]);

  const keys = useMemo(() => keysOf(tree), [tree]);
  // Only renamed since the IDs were read (same sections, same levels): each
  // keeps its ID by place until the next read, so no box is new for a moment.
  const renamedOnly = useMemo(
    () => tree.sections.map((x) => x.level).join(",") === readFor.current.levels,
    [tree, ids],
  );
  const idOf = useCallback(
    (index: number) => {
      const key = keys[index] ?? String(index);
      const byPlace = renamedOnly ? ids.get(readFor.current.keys[index] ?? "") : undefined;
      return ids.get(key) ?? byPlace ?? `new:${key}`;
    },
    [ids, keys, renamedOnly],
  );
  /** Owners on this map, in the doc's order: the picker lists them first. */
  const ownersOnMap = useMemo(() => {
    const out: string[] = [];
    for (const sec of tree.sections) {
      const o = marks?.[idOf(sec.index)]?.owner;
      if (o && !out.includes(o)) out.push(o);
    }
    return out;
  }, [tree, marks, idOf]);

  // Focus (2026-12-11): the map shows one branch, its top as the centre, and the
  // path row leads back. Kept per doc on this Mac, as folds are.
  const [focusKept, setFocusKept] = useState<Focus | null>(() => keptFocus(docPath));
  const focus = useMemo(
    () =>
      focusIndex(
        keys,
        keys.map((_, i) => idOf(i)),
        focusKept,
      ),
    [keys, idOf, focusKept],
  );
  /** Focus on a section's branch, or on null for the whole map; framed afresh either way. */
  const focusBranch = (index: number | null) => {
    const place = index === null ? undefined : keys[index];
    const next =
      index === null || index === 0 || place === undefined ? null : { id: idOf(index), place };
    setFocusKept(next);
    keepFocus(docPath, next);
    userMoved.current = false;
    fitAll.current = true;
    setView(null);
    if (index !== null) onSelect(index);
    track("map.tool_used", { tool: next ? "focus" : "whole_map" });
  };
  /** Up one level: the focused branch's parent, or the whole map. */
  const focusUp = () => {
    const up = focus === null ? null : (tree.sections[focus]?.parent ?? null);
    const was = focus;
    focusBranch(up === null || up === 0 ? null : up);
    if (was !== null) onSelect(was);
  };
  // The focused section renamed or its ID read: followed quietly. Deleted: the map
  // goes up to the nearest heading left, and says so once.
  useEffect(() => {
    if (!focusKept) return;
    const now = focus === null ? null : { id: idOf(focus), place: keys[focus] ?? "" };
    if (now && now.id === focusKept.id && now.place === focusKept.place) return;
    setFocusKept(now);
    keepFocus(docPath, now);
    if (now && (now.id === focusKept.id || now.place === focusKept.place)) return;
    const gone = focusKept.place.split("\u0001")[0]?.split("\u0000").at(-1) ?? "That branch";
    const shown = now ? (tree.sections[focus ?? 0]?.path.at(-1) ?? "") : "the whole map";
    notify(`${gone} isn't in the doc any more. Showing ${shown}.`);
  }, [focus, keys, idOf]);
  /** Where the path row keeps the focused branch's names: Regions draws it, the map fills it. */
  const [crumbSlot, setCrumbSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setCrumbSlot(document.getElementById("map-branch-crumbs"));
    const whole = () => {
      focusBranch(null);
    };
    window.addEventListener("anur:map-whole", whole);
    return () => {
      window.removeEventListener("anur:map-whole", whole);
    };
  });

  // The layout: sections, with each section's threads as its nearest children.
  // Labels are measured in the page's font: once it has loaded, the map lays out again.
  const [fontsIn, setFontsIn] = useState(0);
  useEffect(() => {
    const again = () => {
      setFontsIn((n) => n + 1);
    };
    // "Ready" can come before the serif has even started loading: ask for it by name too.
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-doc").trim();
    void document.fonts.load(`italic 13px ${font || "serif"}`).then(again, () => undefined);
    document.fonts.addEventListener("loadingdone", again);
    return () => {
      document.fonts.removeEventListener("loadingdone", again);
    };
  }, []);
  const laid = useMemo(
    () =>
      mapBoxes({
        tree,
        threads,
        previews,
        idOf,
        docs,
        docPath,
        links: features.links,
        unfolded,
        writable,
        docText,
        sidesKept: sidesKept.current,
        moved,
        drag,
        keepSides: (sides) => {
          // Added to what's known, never replacing it: a box missing for a moment keeps its side.
          sidesKept.current = new Map([...sidesKept.current, ...sides]);
        },
        folded,
        marks: marksShown ?? {},
        hand,
        hideClosed: closedHidden,
        closedKept,
        focus,
      }),
    // docText and writable are read as they are when something else changes, as before.
    [
      tree,
      threads,
      previews,
      idOf,
      moved,
      drag,
      docs,
      docPath,
      features.links,
      unfolded,
      fontsIn,
      tidied,
      folded,
      marksShown,
      hand,
      handFont,
      closedHidden,
      closedKept,
      focus,
    ],
  );

  // Each change to what's drawn is a step a bug report can replay; a drag counts once it lands.
  useEffect(() => {
    if (!drag) recordLayout(docPath, laid);
  }, [laid, drag, docPath]);

  // Collapse all folds the title's sections that have anything under them.
  const titleId = laid.find((x) => x.side === 0)?.id;
  const firstLevel = laid.filter((b) => b.branch && b.parent === titleId).map((b) => b.id);
  const allFolded = firstLevel.length > 0 && firstLevel.every((id) => folded.has(id));

  // Drawn sliding to their places, except under a drag or as the map first draws.
  const ready = loaded && threadsIn && previewsIn;
  const tweened = useTweened(laid, drag !== null || !loaded || held || !view);
  const boxes = tweened;
  const byId = useMemo(() => new Map(boxes.map((b) => [b.id, b])), [boxes]);
  // Each section box's color, its own or its branch's (36.3).
  // A color being tried in Style's picker: drawn on its boxes at once, written only when the picker closes.
  const [colorTry, setColorTry] = useState<{ ids: readonly string[]; color: HexColor } | null>(
    null,
  );
  /** Boxes as the picker's color being tried draws them. */
  const tried = useCallback(
    (list: readonly Box[]) =>
      colorTry
        ? list.map((b) =>
            colorTry.ids.includes(b.id)
              ? { ...b, marks: { ...b.marks, color: colorTry.color } }
              : b,
          )
        : list,
    [colorTry],
  );
  // Focused, the branch keeps the color it has on the whole map (Harshit, 2026-12-11).
  // A branch's own color comes from the order the title's branches are laid out in, so
  // the whole map is laid out again, still, without a drag, while a branch is focused.
  const focusTint = useMemo(() => {
    if (focus === null) return undefined;
    const whole = mapBoxes({
      tree,
      threads,
      previews,
      idOf,
      docs,
      docPath,
      links: features.links,
      unfolded,
      writable,
      docText,
      sidesKept: sidesKept.current,
      moved,
      drag: null,
      keepSides: () => undefined,
      folded,
      marks: marksShown ?? {},
      hand,
      hideClosed: closedHidden,
      closedKept,
      focus: null,
    });
    return tintsOf(tried(whole)).get(idOf(focus));
    // Read as they are when the branch, the doc or the colors change, as the layout's are.
  }, [focus, tree, threads, previews, idOf, folded, marksShown, closedHidden, tried]);
  const tints = useMemo(() => tintsOf(tried(laid), focusTint), [laid, tried, focusTint]);
  /** The focused branch's top, drawn as the centre, and the name one level up from it. */
  const focusTop = focus === null ? undefined : boxes.find((b) => b.side === 0);
  const upAt = focus === null ? null : (tree.sections[focus]?.parent ?? null);
  const upName = tree.sections[upAt ?? 0]?.path.at(-1) ?? "";
  useEffect(() => {
    if (loaded && boxes.length > 0) startupMark("map drawn");
  }, [loaded, boxes.length]);

  const startChild = useRef(childOnOpen);
  useEffect(() => {
    if (!startChild.current || !writable || !tree.sections[0]) return;
    startChild.current = false;
    const path = onAddSection(0, "New section");
    if (path) {
      freshNew.current = { path, armed: true };
    }
  }, [tree, writable, onAddSection]);

  // A section made by a key is picked once it's in the tree, not opened: typing then names it.
  useEffect(() => {
    const want = freshNew.current;
    if (!want?.armed) return;
    const at = tree.sections.find((x) => samePath(x.path, want.path));
    if (!at) return;
    want.armed = false;
    freshPath.current = at.path;
    onSelect(at.index);
    host.current?.focus();
  }, [tree, onSelect]);

  // The key that opened a name is its start only for that naming.
  useEffect(() => {
    if (renaming === null) typedFirst.current = null;
  }, [renaming]);

  // A section dropped somewhere new stays the one picked, once the doc has it there.
  const movedTo = useRef<{ path: string[]; from: SectionTree; until: number } | null>(null);
  useEffect(() => {
    const want = movedTo.current;
    // Only the doc as the drop changed it: not the one before, nor a later edit.
    if (!want || want.from === tree) return;
    movedTo.current = null;
    const at = tree.sections.find((x) => samePath(x.path, want.path));
    if (at && Date.now() < want.until) onSelect(at.index);
  }, [tree, onSelect]);

  // A section drawn from a box's handle is put where it was let go, once it has an ID.
  useEffect(() => {
    const want = placeNew.current;
    if (!want) return;
    const s = tree.sections.find((x) => samePath(x.path, want.path));
    const id = s ? ids.get(keys[s.index] ?? "") : undefined;
    const laidAt = laid.find((b) => b.id === id);
    if (!s || !id || !laidAt) return;
    placeNew.current = null;
    // Kept as how far from where the layout puts it, as a drag is.
    const off = { x: want.at.x - laidAt.x, y: want.at.y - laidAt.y };
    setMoved((m) => ({ ...m, [id]: off }));
    void anur.call("map:save", {
      path: docPath,
      text: textNow.current(),
      positions: { [id]: off },
      why: "move",
    });
    onSelect(s.index);
  }, [tree, ids, keys, docPath, onSelect, laid]);

  // Start with the title in the middle, everything in view.
  useEffect(() => {
    const el = host.current;
    if (!el || held || view || (!ready && !waited) || boxes.length === 0) return;
    // Not on last commit's boxes: those just in are part of what's framed.
    if (ready && !drag && boxes !== laid) return;
    const r = el.getBoundingClientRect();
    // Fit frames what matters (30.27): the sections, and the choices waiting
    // on the person. Choices found exploring one, and the options passed
    // over, stay out of the frame; panning still reaches them.
    const byId = new Map(boxes.map((b) => [b.id, b] as const));
    const underOption = (b: Box) => {
      for (let p = b.parent; p; p = byId.get(p)?.parent ?? null)
        if (p.startsWith("o:")) return true;
      return false;
    };
    const framed = fitAll.current
      ? boxes.filter(
          (b) =>
            b.kind === "section" ||
            ((b.kind === "option" || b.kind === "edit") && !b.notPicked && !underOption(b)),
        )
      : boxes;
    const xs = framed.flatMap((b) => [b.x - b.w / 2, b.x + b.w / 2]);
    const ys = framed.flatMap((b) => [b.y - b.h / 2, b.y + b.h / 2]);
    const w = Math.max(...xs) - Math.min(...xs) + 120;
    const h = Math.max(...ys) - Math.min(...ys) + 120;
    const all = Math.min(1, r.width / w, r.height / h);
    // Never so small the names can't be read: a wide map opens on its title,
    // at the top, and Fit shows the whole of it.
    // Fit pressed shows all of it; opening, never so small the names can't be read.
    const fitting = fitAll.current;
    const z = fitting ? Math.max(FIT_MIN, all) : Math.max(READABLE, all);
    fitAll.current = false;
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const title = boxes.find((b) => b.side === 0);
    // In the mind map the title is in the middle, so the view centres on it.
    // Fit centres on what it frames; opening centres on the title.
    if (fitting) setView({ x: r.width / 2 - cx * z, y: r.height / 2 - cy * z, z });
    else if (z > all && title)
      setView({ x: r.width / 2 - title.x * z, y: r.height / 2 - title.y * z, z });
    else setView({ x: r.width / 2 - cx * z, y: r.height / 2 - cy * z, z });
  }, [boxes, laid, view, ready, waited, held, drag]);

  // Returned to: the title where it was, until what hangs off it is in and drawn.
  useLayoutEffect(() => {
    if (!held || !came || (!loaded && !waited)) return;
    const title = boxes.find((b) => b.side === 0);
    if (title) setView(viewAgain(came, title));
  }, [held, came, boxes, loaded, waited]);
  useEffect(() => {
    if (!held || !ready) return;
    const t = window.setTimeout(() => {
      setHeld(false);
    }, HELD_MS);
    return () => {
      window.clearTimeout(t);
    };
  }, [held, ready]);
  // The person's hand on it ends the hold at once.
  useEffect(() => {
    const el = host.current;
    if (!held || !el) return;
    const free = () => {
      setHeld(false);
    };
    el.addEventListener("pointerdown", free, true);
    el.addEventListener("wheel", free, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", free, true);
      el.removeEventListener("wheel", free);
    };
  }, [held]);

  // New boxes, such as a thread's options, come into view: the map fits
  // itself again, unless the person has panned or zoomed it.
  const count = boxes.length;
  /** Where a Keep will land (smart map 31.1): followed into view and marked once it's there. */
  const followKeep = useRef<{ path: string[]; until: number } | null>(null);
  /** The boxes the camera has just come to, marked for a moment (`SHOWN_MS`), and how. */
  const [shownBoxes, setShownBoxes] = useState<{
    ids: ReadonlySet<string>;
    tone: CameraTone;
  } | null>(null);
  const shownTimer = useRef<number | undefined>(undefined);
  const [gliding, setGliding] = useState(false);
  useEffect(() => {
    const want = followKeep.current;
    if (!want) return;
    if (Date.now() > want.until) {
      followKeep.current = null;
      return;
    }
    const at = tree.sections.find((x) => samePath(x.path, want.path));
    const b = at ? boxes.find((x) => x.id === idOf(at.index)) : undefined;
    const r = host.current?.getBoundingClientRect();
    // Not until it has its own ID: a new box's first one changes a moment later.
    if (!b || b.id.startsWith("new:") || !r || !view) return;
    followKeep.current = null;
    // The person's own move: no other rule pans the view meanwhile.
    ownMoveUntil.current = Date.now() + 900;
    // The camera goes to it and marks it, as it does any box asked for (layout/map-camera.ts):
    // a Keep is something new asked for, so it follows though the map was moved by hand.
    followOff.current = false;
    focusNow.current([b.id], false, "kept");
  }, [boxes, tree, view, idOf]);
  // A box something else asked the map to go to once it's drawn: tasks voice mode's chat added.
  useEffect(() => {
    const on = (e: Event) => {
      const { path } = (e as CustomEvent<{ path: string[] }>).detail;
      followKeep.current = { path, until: Date.now() + 6000 };
    };
    window.addEventListener("anur:follow-box", on);
    return () => {
      window.removeEventListener("anur:follow-box", on);
    };
  }, []);
  const lastCount = useRef(count);
  const lastIds = useRef(new Set(boxes.map((b) => b.id)));
  useEffect(() => {
    const fresh = boxes.filter((b) => !lastIds.current.has(b.id));
    lastIds.current = new Set(boxes.map((b) => b.id));
    // Only a map already framed is framed again: while the first fit is
    // pending, clearing the view here would undo it in the same commit.
    // Boxes that appear just after a click came from opening a thread, not from new work:
    // the map holds still where the person clicked.
    const justClicked = Date.now() - clickedAt.current < 2000;
    // The map following a Keep is the person's own move, too.
    const ownMove = Date.now() < ownMoveUntil.current;
    if (count > lastCount.current && view !== null && !justClicked && !ownMove && !held) {
      const el = host.current;
      const r = el?.getBoundingClientRect();
      // After a pan the map holds still, unless every new box landed out of
      // sight, as a whole new outline does: then it fits again.
      const unseen =
        !!r &&
        fresh.length > 0 &&
        fresh.every((b) => {
          const left = (b.x + b.w / 2) * view.z + view.x;
          const right = (b.x - b.w / 2) * view.z + view.x;
          const top = (b.y + b.h / 2) * view.z + view.y;
          const bottom = (b.y - b.h / 2) * view.z + view.y;
          return left < 0 || right > r.width || top < 0 || bottom > r.height;
        });
      // Never while the pointer is on the map: it would move under the person's hand (30.40).
      if (unseen && !pointerIn.current) {
        // Bring the new boxes into view where they are, as one group, keeping
        // the zoom unless they need less of it: refitting on the title would
        // leave a mind map's far branches out of sight.
        const xs = fresh.flatMap((b) => [b.x - b.w / 2, b.x + b.w / 2]);
        const ys = fresh.flatMap((b) => [b.y - b.h / 2, b.y + b.h / 2]);
        const w = Math.max(...xs) - Math.min(...xs) + 120;
        const h = Math.max(...ys) - Math.min(...ys) + 120;
        const z = Math.min(view.z, r.width / w, r.height / h);
        const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
        const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
        setView({ x: r.width / 2 - cx * z, y: r.height / 2 - cy * z, z });
      } else if (!userMoved.current && !pointerIn.current) setView(null);
      // A map the person moved never refits, and none does while the pointer is on it (30.40).
    }
    lastCount.current = count;
  }, [count]);

  // When the layout shifts, as when an edit lands and boxes are added, removed
  // or renamed, the box the person has selected stays where it is on screen:
  // the map moves around it, never it under the pointer (30.40).
  const anchorAt = useRef<{ id: string; x: number; y: number } | null>(null);
  /** Until when the layout moves because of what the person just did: the view holds still. */
  const ownMoveUntil = useRef(0);
  /**
   * A click on one of the map's own buttons (a fold circle, a tool) leaves the keys with
   * the map. The button would keep them, and the next Enter or Space the map doesn't take
   * would press it again: a fold opening while the person is on another box. Heard once
   * at the root, so a new button needs nothing; a part that takes its own keys says
   * `data-own-keys`, and a part of the map drawn outside it (Style, in the right
   * panel) says `data-map-keys`, so a mark set there leaves Tab and Return with the map.
   */
  const keysBackToMap = (e: React.MouseEvent) => {
    // A click made with the keys (Tab to a tool, then Return) keeps its place.
    if (e.detail === 0) return;
    queueMicrotask(() => {
      const el = host.current;
      const at = document.activeElement;
      if (!el || !(at instanceof HTMLElement) || at === el) return;
      // On the map, or in a part of it drawn elsewhere, as Style is in the right panel.
      if (!el.contains(at) && !at.closest("[data-map-keys]")) return;
      if (at.matches("input, textarea, select, [contenteditable]")) return;
      if (at.closest("[data-own-keys]")) return;
      el.focus({ preventScroll: true });
    });
  };
  /** The person panned or zoomed by hand: a flight stops, and the camera follows nothing until asked anew. */
  const followOff = useRef(false);
  const handMoved = () => {
    followOff.current = true;
    flying.current += 1;
  };
  /** A press or a key on the map, heard once at its root: no feature has to say so itself. */
  const acted = () => {
    ownMoveUntil.current = Math.max(ownMoveUntil.current, Date.now() + 800);
  };

  // Presenting the map (36.2): the whole map, then each branch of the title, framed
  // in turn with the rest faded, full screen; nothing is edited meanwhile.
  const [present, setPresent] = useState<number | null>(null);
  const presentSteps_ = useMemo(
    () => presentSteps(laid, (b) => tree.sections[b.index]?.path.at(-1) ?? ""),
    [laid, tree],
  );
  const step =
    present === null ? null : (presentSteps_[Math.min(present, presentSteps_.length - 1)] ?? null);
  /** The step's own text, for the card at the top right: its branch's, or the title's. */
  const stepLines = useMemo((): PresentLine[] => {
    if (!step) return [];
    const b = step.id ? laid.find((x) => x.id === step.id) : laid.find((x) => x.side === 0);
    const sec = b ? tree.sections[b.index] : undefined;
    if (!sec) return [];
    const from = sec.headingRange ? sec.headingRange.to : sec.ownRange.from;
    // A branch shows all under it, its tasks too; the whole map shows the title's own words.
    return presentText(docText().slice(from, step.id ? sec.subtreeRange.to : sec.ownRange.to));
  }, [step?.id, tree]);
  /** Room the card takes on the right, kept clear when a step is framed. */
  const cardRoom = stepLines.length ? 400 : 0;
  /** Whether presenting took the screen, so leaving full screen ends it. */
  const presentFull = useRef(false);
  const startPresenting = () => {
    // Pressed again while presenting, the key ends it.
    if (present !== null) {
      endPresenting();
      return;
    }
    if (!presentSteps_.length) return;
    setBoxMenu(null);
    setRenaming(null);
    userMoved.current = true;
    setPresent(0);
    track("map.tool_used", { tool: "present" });
    const el = host.current;
    // Full screen where the browser allows it; else presenting fills the window as it is.
    if (el && !document.fullscreenElement) el.requestFullscreen().catch(() => undefined);
    el?.focus();
  };
  const endPresenting = () => {
    setPresent(null);
    presentFull.current = false;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    userMoved.current = false;
    fitAll.current = true;
    setView(null);
  };
  const endRef = useRef(endPresenting);
  endRef.current = endPresenting;
  // ⌥⌘P presents the map, as Keynote plays a deck: anywhere while the map shows.
  const startRef = useRef(startPresenting);
  startRef.current = startPresenting;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      // ⌥ turns P into π on a Mac keyboard, so the key's code is read.
      if (e.code !== "KeyP" || !e.altKey || !(e.metaKey || e.ctrlKey) || e.shiftKey) return;
      e.preventDefault();
      startRef.current();
    };
    window.addEventListener("keydown", on);
    return () => {
      window.removeEventListener("keydown", on);
    };
  }, []);
  useEffect(() => {
    const on = () => {
      if (document.fullscreenElement) presentFull.current = true;
      // Esc in full screen leaves it: that ends presenting too.
      else if (presentFull.current) endRef.current();
    };
    document.addEventListener("fullscreenchange", on);
    return () => {
      document.removeEventListener("fullscreenchange", on);
    };
  }, []);
  // Each step framed, gliding there; again when the screen changes size.
  const [presentSize, setPresentSize] = useState(0);
  useEffect(() => {
    if (present === null) return;
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setPresentSize((n) => n + 1);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [present !== null]);
  useEffect(() => {
    if (!step) return;
    const r = host.current?.getBoundingClientRect();
    if (!r) return;
    const f = frameOf(laid, step.shown, r.width - cardRoom, r.height);
    if (!f) return;
    ownMoveUntil.current = Date.now() + 900;
    setGliding(true);
    setView(f);
    const t = window.setTimeout(() => {
      setGliding(false);
    }, 500);
    return () => {
      window.clearTimeout(t);
    };
  }, [step?.id, present, presentSize, cardRoom]);
  useLayoutEffect(() => {
    const id = idOf(selected);
    const b = boxes.find((x) => x.id === id) ?? boxes.find((x) => x.side === 0);
    // A box held in a drag is not where it lives: let go with nothing changed, the map stays put.
    if (drag) return;
    const was = anchorAt.current;
    anchorAt.current = b ? { id: b.id, x: b.x, y: b.y } : null;
    if (!b || !was || was.id !== b.id || held || Date.now() < ownMoveUntil.current) return;
    const dx = b.x - was.x;
    const dy = b.y - was.y;
    if (dx === 0 && dy === 0) return;
    setView((v) => (v ? { ...v, x: v.x - dx * v.z, y: v.y - dy * v.z } : v));
  }, [boxes]);

  // The selected box stays in view: arrow keys and new sections pan to it.
  const selectedId = idOf(selected);
  useEffect(() => {
    const el = host.current;
    const b = boxes.find((x) => x.id === selectedId);
    // A click selects where the person is already looking: only keys and new sections pan.
    if (!el || !b || drag || held || Date.now() - clickedAt.current < 2000) return;
    if (leftOn.current !== null) {
      if (leftOn.current === (keys[selected] ?? "")) return;
      leftOn.current = null;
    }
    const r = el.getBoundingClientRect();
    setView((v) => {
      if (!v) return v;
      const pad = 40;
      const left = (b.x - b.w / 2) * v.z + v.x;
      const right = (b.x + b.w / 2) * v.z + v.x;
      const top = (b.y - b.h / 2) * v.z + v.y;
      const bottom = (b.y + b.h / 2) * v.z + v.y;
      const dx = left < pad ? pad - left : right > r.width - pad ? r.width - pad - right : 0;
      const dy = top < pad ? pad - top : bottom > r.height - 60 ? r.height - 60 - bottom : 0;
      return dx === 0 && dy === 0 ? v : { ...v, x: v.x + dx, y: v.y + dy };
    });
    // Only when the selection or the boxes change, not on every pan.
  }, [selectedId, boxes, held]);

  // The map narrowed, as the chat panel opening makes it: the selected box stays in view
  // rather than going under the panel.
  const inView = useRef({ boxes, selectedId });
  inView.current = { boxes, selectedId };
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let width = el.getBoundingClientRect().width;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const narrower = r.width < width - 1;
      width = r.width;
      const b = inView.current.boxes.find((x) => x.id === inView.current.selectedId);
      if (!narrower || !b) return;
      setView((v) => {
        if (!v) return v;
        const pad = 40;
        const right = (b.x + b.w / 2) * v.z + v.x;
        const left = (b.x - b.w / 2) * v.z + v.x;
        if (right <= r.width - pad) return v;
        const dx = Math.max(r.width - pad - right, pad - left);
        return { ...v, x: v.x + dx };
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  // How it is now, for when it's returned to.
  useLayoutEffect(() => {
    const title = boxes.find((b) => b.side === 0);
    if (!view || !title || held) return;
    const place = {
      z: view.z,
      title: titleAt(view, title),
      userMoved: userMoved.current,
      selected: keys[selected] ?? "",
      sides: sidesKept.current,
    };
    places.set(placeKey, place);
    // And as the doc's latest, for a tab that hasn't shown it yet.
    places.set(docPath, place);
  }, [view, boxes, held, docPath, placeKey, keys, selected]);

  // A box asked for is brought to the middle if it's out of sight, even one already selected.
  useEffect(() => {
    if (!show || !view || !loaded || answered.has(show.n) || show.index !== selected) return;
    const el = host.current;
    const b = boxes.find((x) => x.id === selectedId);
    if (!el || !b) return;
    answered.add(show.n);
    setHeld(false);
    const r = el.getBoundingClientRect();
    const x = b.x * view.z + view.x;
    const y = b.y * view.z + view.y;
    const halfW = (b.w / 2) * view.z;
    const halfH = (b.h / 2) * view.z;
    // Held there: a refit as threads load would take it out of sight again.
    userMoved.current = true;
    if (x - halfW >= 0 && x + halfW <= r.width && y - halfH >= 0 && y + halfH <= r.height) return;
    setView({ ...view, x: r.width / 2 - b.x * view.z, y: r.height / 2 - b.y * view.z });
  }, [show, view, loaded, selected, selectedId, boxes]);

  // Read from the view now, not as it was when a drag began: a scroll mid-drag moves the map.
  const toWorld = useCallback((clientX: number, clientY: number): Pos => {
    const r = host.current?.getBoundingClientRect();
    const v = viewNow.current ?? { x: 0, y: 0, z: 1 };
    return {
      x: (clientX - (r?.left ?? 0) - v.x) / v.z,
      y: (clientY - (r?.top ?? 0) - v.y) / v.z,
    };
  }, []);

  /** A stroke's points on the map now: with its box, wherever that box has moved. */
  const inkPoints = (st: InkStroke): [number, number][] | null => {
    const at = st.anchor ? byId.get(st.anchor) : undefined;
    if (st.anchor && !at) return null;
    const ox = at?.x ?? 0;
    const oy = at?.y ?? 0;
    return st.pts.map(([x, y]) => [x + ox, y + oy]);
  };
  const inkPath = (pts: [number, number][]) =>
    pts.map(([x, y], i) => `${i ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  /** A stroke drawn on the map: anchored to the box nearest its middle, then kept. */
  const onPenDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || pen !== "draw") return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is already gone.
    }
    const z = view?.z ?? 1;
    const first = toWorld(e.clientX, e.clientY);
    const pts: [number, number][] = [[first.x, first.y]];
    setInkNow([...pts]);
    const move = (ev: PointerEvent) => {
      const p = toWorld(ev.clientX, ev.clientY);
      const last = pts[pts.length - 1];
      if (last && Math.hypot(p.x - last[0], p.y - last[1]) < 1.5 / z) return;
      pts.push([p.x, p.y]);
      setInkNow([...pts]);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      setInkNow(null);
      if (pts.length < 2) return;
      const cx = pts.reduce((a, [x]) => a + x, 0) / pts.length;
      const cy = pts.reduce((a, [, y]) => a + y, 0) / pts.length;
      let near: Box | null = null;
      let best = Infinity;
      for (const b of byId.values()) {
        if (b.kind !== "section" && b.kind !== "thread") continue;
        const d = Math.hypot(b.x - cx, b.y - cy);
        if (d < best) {
          best = d;
          near = b;
        }
      }
      const stroke: InkStroke = {
        id: `k${Math.random().toString(36).slice(2, 12)}`,
        anchor: near?.id ?? null,
        pts: pts.map(([x, y]) => [x - (near?.x ?? 0), y - (near?.y ?? 0)]),
        color: "red",
      };
      setInk((all) => [...all, stroke]);
      void anur.call("map:ink-change", {
        path: docPath,
        text: textNow.current(),
        add: [stroke],
        erase: [],
      });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };
  const eraseInk = (id: string) => {
    setInk((all) => all.filter((s) => s.id !== id));
    void anur.call("map:ink-change", {
      path: docPath,
      text: textNow.current(),
      add: [],
      erase: [id],
    });
  };

  // The map's less used tools, from the doc's ⋯ menu (30.44).
  const [legendOn, setLegendOn] = useState(mapLegend);
  const toolRef = useRef<(tool: string) => void>(() => undefined);
  toolRef.current = (tool: string) => {
    if (tool === "legend") {
      setMapLegend(!legendOn);
      setLegendOn(!legendOn);
    } else if (tool === "keys") {
      saveMapKeys(window.localStorage, !loadMapKeys(window.localStorage));
    } else if (tool === "sketch" && writable && !makingDrawing) {
      setMakingDrawing(true);
      void openAsDrawing(false).finally(() => {
        setMakingDrawing(false);
      });
    } else if (tool === "pen" && writable) setPen((p) => (p === "draw" ? "off" : "draw"));
    else if (tool === "copy-image" || tool === "export-pdf") void shareMap(tool);
    else if (tool === "present") startPresenting();
    else if (tool === "copy-rich") {
      const text = textNow.current();
      void anur.call("clipboard:write", { text: shareableMarkdown(text), html: docHtml(text) });
      track("map.tool_used", { tool: "copy_rich" });
    }
  };
  /** The map to people without Anur (35.3): its picture on the clipboard, or a PDF of it and the doc. */
  const shareMap = async (how: "copy-image" | "export-pdf") => {
    const at = host.current;
    if (!at) return;
    const picture = await mapPicture(at).catch(() => null);
    const text = textNow.current();
    if (how === "copy-image") {
      if (picture) await anur.call("clipboard:write-image", { dataUrl: picture });
      track("map.tool_used", { tool: "copy_image" });
      return;
    }
    const title = docTitle(text, "Map");
    await anur.call("doc:export-pdf", { name: title, html: printable(title, text, picture) });
    track("map.tool_used", { tool: "export_pdf" });
  };
  useEffect(() => {
    const on = (e: Event) => {
      toolRef.current((e as CustomEvent<{ tool: string }>).detail.tool);
    };
    window.addEventListener("anur:map-tool", on);
    return () => {
      window.removeEventListener("anur:map-tool", on);
    };
  }, []);

  /** Draw boxes at `positions` (null: back in the layout); map-history keeps them. */
  const place = (positions: Readonly<Record<string, Pos | null>>) => {
    placedN.current++;
    // Boxes slide to their new places; the view stays where the person left it.
    ownMoveUntil.current = Date.now() + 800;
    setMoved((m) => {
      const next = { ...m };
      for (const [id, p] of Object.entries(positions)) {
        if (p) next[id] = p;
        else Reflect.deleteProperty(next, id);
      }
      return next;
    });
  };
  const placeHere = useRef(place);
  placeHere.current = place;
  const moveBoxes = (
    positions: Record<string, Pos | null>,
    doc: boolean | number = false,
    tidy = false,
  ) => {
    noteAction(
      tidy
        ? "Tidy"
        : doc
          ? "Move among its siblings"
          : `Move ${String(Object.keys(positions).length)} box(es)`,
    );
    const before = Object.fromEntries(Object.keys(positions).map((id) => [id, moved[id] ?? null]));
    changeMap(page(), {
      kind: "places",
      path: docPath,
      before,
      after: positions,
      why: tidy ? "tidy" : "move",
    });
  };
  const undo = () => {
    noteAction("Undo");
    // The person's own step back: the map holds still while the boxes return.
    ownMoveUntil.current = Date.now() + 800;
    onUndo();
  };
  const redo = () => {
    noteAction("Redo");
    ownMoveUntil.current = Date.now() + 800;
    onRedo();
  };
  /** A chat deleted, asked first: its messages and proposed edits go for good. */
  /** What shows as picked on the map: a suggestion, an edit or a chat's label, else its section. */
  const shownPick = (): Box | null => {
    // A suggestion kept or dropped meanwhile isn't on the map: it isn't what's picked.
    const opt = optPick ? laid.find((b) => b.id === optPick) : undefined;
    if (opt) return opt;
    const focused = focusBox ? laid.find((b) => b.id === focusBox) : undefined;
    if (focused && focused.kind !== "section") return focused;
    if (picked.current)
      return laid.find((b) => b.kind === "thread" && b.thread?.id === picked.current) ?? null;
    if (unpicked) return null;
    return laid.find((b) => b.kind === "section" && b.index === selected) ?? null;
  };

  /** What is picked that more can join, by box id: those picked together, else the one; never the title. */
  const pickedNow = (): string[] => {
    if (group.size > 1) return [...group];
    const lone = shownPick();
    return lone && deletable(lone) ? [lone.id] : [];
  };

  /** A proposed edit set aside: a check's fix, that one change; any other, the whole proposal. */
  const dropEdit = (b: Box, path: readonly string[]) => {
    if (!b.thread) return;
    window.dispatchEvent(
      b.fix
        ? new CustomEvent("anur:drop-hunk", {
            detail: { thread: b.thread.id, path, hunk: b.fix.hunk },
          })
        : new CustomEvent("anur:drop-preview", { detail: { thread: b.thread.id, path } }),
    );
  };
  /** A chat closes, in the page's history so ⌘Z opens it again. */
  const closeChat = (thread: ThreadView) => {
    page()?.dispatch({ effects: chatDid({ type: "closed", thread: thread.id, path: docPath }) });
    void anur
      .call("thread:close", { thread: thread.id, path: docPath, text: docText(), closed: true })
      .then((r) => {
        if (!r.ok) setNote("That chat couldn't be closed.");
      });
    setThreads((ts) => ts.filter((t) => t.id !== thread.id));
  };

  /** Delete, from the key or a menu: what it does is map-delete.ts's one rule. */
  const deleteNow = (pick: Box | null, these: ReadonlySet<string> = group) => {
    const act = deleteAct(laid, these, pick);
    if (act.kind === "none") {
      if (act.why) setNote(act.why);
      return;
    }
    noteAction("Delete");
    if (act.kind === "many") {
      const back = tree.sections[act.boxes[0]?.index ?? 0]?.parent ?? 0;
      const next = act.boxes.length
        ? pickAfter(
            laid,
            act.boxes.map((m) => m.id),
          )
        : null;
      // Where each edit's section is, read before any section goes; a later change of one proposal first.
      const edits = act.drops
        .filter((b) => b.kind === "edit")
        .map((b) => ({ b, path: tree.sections[b.index]?.path }))
        .sort((x, y) => (y.b.fix?.hunk ?? 0) - (x.b.fix?.hunk ?? 0));
      let gone = 0;
      // Every kind in one step: ⌘Z brings them all back.
      asOneStep(page(), () => {
        for (const m of [...act.boxes].reverse()) if (onDelete(m.index) === "deleted") gone++;
        for (const b of act.drops)
          if (b.kind === "option" && b.thread && b.option)
            window.dispatchEvent(
              new CustomEvent("anur:map-choice", {
                detail: { thread: b.thread.id, option: b.option.id, act: "skip" },
              }),
            );
        for (const e of edits) if (e.path) dropEdit(e.b, e.path);
        for (const t of act.chats) closeChat(t);
      });
      setGroup(new Set());
      setOptPick(null);
      setFocusBox(null);
      picked.current = null;
      if (gone) pickOnceGone(next, back);
      if (act.why) setNote(act.why);
      host.current?.focus();
      return;
    }
    if (act.kind === "remove") {
      const back = tree.sections[act.boxes[0]?.index ?? 0]?.parent ?? 0;
      const next = pickAfter(
        laid,
        act.boxes.map((m) => m.id),
      );
      let gone = 0;
      // From the end of the page, so those before keep their place.
      asOneStep(page(), () => {
        for (const m of [...act.boxes].reverse()) if (onDelete(m.index) === "deleted") gone++;
      });
      setGroup(new Set());
      if (gone) {
        pickOnceGone(next, back);
        // The focused box is gone: the map keeps the keys, so ⌘Z brings it back.
        host.current?.focus();
      }
      return;
    }
    if (act.kind === "drop") {
      const b = act.box;
      const path = tree.sections[b.index]?.path;
      if (b.kind === "edit" && b.thread && path) {
        // A check's fix: that one change; any other edit: the whole proposal, set aside.
        const next = nextSuggestion(laid, b);
        setFocusBox(next?.id ?? null);
        dropEdit(b, path);
      } else mapChoice(b, "skip");
      host.current?.focus();
      return;
    }
    closeChat(act.thread);
    picked.current = null;
    setFocusBox(null);
    host.current?.focus();
  };

  // Empty map: a drag draws a selection box, and what it touches that Delete can act on
  // (sections, ideas, proposed edits, chats' labels) is picked together (as on Living Map). The map itself moves with the trackpad,
  // or with a drag while Space is held.
  const onBackgroundDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.target !== e.currentTarget || !view) return;
    host.current?.focus();
    closeCard();
    setToolsOn(null);
    const start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is already gone.
    }
    if (spaceDown.current) {
      const move = (ev: PointerEvent) => {
        userMoved.current = true;
        handMoved();
        setView((v) =>
          v ? { ...v, x: start.vx + ev.clientX - start.x, y: start.vy + ev.clientY - start.y } : v,
        );
      };
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
      return;
    }
    const from = toWorld(start.x, start.y);
    // Shift held: what the box touches joins what was picked, as on Miro and Figma.
    const adding = e.shiftKey;
    const base = adding ? pickedNow() : [];
    let far = false;
    let hit: string[] = [];
    const move = (ev: PointerEvent) => {
      // Within four pixels on screen it is still a click, at any zoom.
      if (!far && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
      far = true;
      const to = toWorld(ev.clientX, ev.clientY);
      const box = { x0: from.x, y0: from.y, x1: to.x, y1: to.y };
      hit = [...new Set([...base, ...touched(boxes.filter(deletable), box)])];
      setMarquee(box);
      setGroup(new Set(hit));
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      setMarquee(null);
      // A Shift-click on empty map changes nothing: it is not the click that lets go.
      if (adding && !far) return;
      // A click on empty map lets go of them all; one box in the selection box is picked the usual way.
      const one = hit.length === 1 ? boxes.find((b) => b.id === hit[0]) : undefined;
      // A plain click on empty map lets go of every picked box; a selection box picks.
      if (!far || hit.length === 0) letGo();
      else setUnpicked(false);
      if (far && one) {
        clickedAt.current = Date.now();
        if (one.kind === "section") {
          picked.current = null;
          onSelect(one.index);
        } else {
          // An idea, an edit or a chat's label: picked as a click picks it, for Delete.
          picked.current = one.kind === "thread" ? (one.thread?.id ?? null) : null;
          setFocusBox(one.id);
        }
      }
      if (!far || hit.length < 2) setGroup(new Set());
      else if (adding) {
        // Several now: none of them is the one thing picked by itself.
        setOptPick(null);
        setFocusBox(null);
        picked.current = null;
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  /** A menu on a right-click: only a menu, never a drag of the map (Harshit, 2026-12-03). */
  const menuOr = (open: () => void) => {
    open();
  };

  // Style and View, in the right-hand panel: each filled through a portal while it shows (panel-face.ts).
  const [styleSlot, setStyleSlot] = useState<HTMLElement | null>(null);
  const [viewSlot, setViewSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const find = () => {
      setStyleSlot(document.getElementById(panelSlot("style")));
      setViewSlot(document.getElementById(panelSlot("view")));
    };
    find();
    window.addEventListener("anur:panel-tab", find);
    return () => {
      window.removeEventListener("anur:panel-tab", find);
    };
  }, []);

  // Help > Map Shortcuts: a click does what its key does on the map.
  useEffect(() => {
    const keys: Record<string, { key: string; mod?: boolean; alt?: boolean }> = {
      "map-add-under": { key: "Tab" },
      "map-add-below": { key: "Enter" },
      "map-rename": { key: "Enter", mod: true },
      "map-delete": { key: "Backspace" },
      "map-focus": { key: "ArrowDown", mod: true, alt: true },
      "map-focus-up": { key: "ArrowUp", mod: true, alt: true },
    };
    const on = (e: Event) => {
      const k = keys[(e as CustomEvent<string>).detail];
      const el = host.current;
      if (!k || !el) return;
      el.focus();
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: k.key,
          metaKey: Boolean(k.mod),
          altKey: Boolean(k.alt),
          bubbles: true,
        }),
      );
    };
    window.addEventListener("anur:map-key", on);
    return () => {
      window.removeEventListener("anur:map-key", on);
    };
  }, []);

  // Space held on the map: the pointer drags the map, not a selection box.
  useEffect(() => {
    const set = (on: boolean) => {
      spaceDown.current = on;
      setSpacePan(on);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.target !== host.current) return;
      e.preventDefault();
      if (!spaceDown.current) set(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && spaceDown.current) set(false);
    };
    const away = () => {
      if (spaceDown.current) set(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
    };
  }, []);

  // Scroll pans; pinch or ⌘-scroll zooms around the pointer.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      // The section's text under the pointer scrolls itself.
      if (!(e.ctrlKey || e.metaKey) && (e.target as HTMLElement).closest(".map-peek")) return;
      e.preventDefault();
      userMoved.current = true;
      handMoved();
      setView((v) => {
        if (!v) return v;
        if (e.ctrlKey || e.metaKey) {
          const r = el.getBoundingClientRect();
          const px = e.clientX - r.left;
          const py = e.clientY - r.top;
          const z = zoomAfter(v.z, e.deltaY, e.ctrlKey);
          return { x: px - ((px - v.x) / v.z) * z, y: py - ((py - v.y) / v.z) * z, z };
        }
        return { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
    };
  }, []);

  /** Use or Explore on a choice's box: Think does what its card's buttons do (30.32). */
  const mapChoice = (b: Box, act: "use" | "explore" | "skip") => {
    clickedAt.current = Date.now();
    noteAction(`${act[0]?.toUpperCase() ?? ""}${act.slice(1)} “${b.heading}”`);
    if (!b.thread || !b.option) return;
    // Kept, the map follows it to where it lands and marks it once (Harshit, 2026-12-03):
    // its decision's box, its own part, or the box whose text it became.
    if (act === "use") {
      const option = b.option;
      const set = b.thread.items.find(
        (x): x is Extract<ThreadView["items"][number], { kind: "options" }> =>
          x.kind === "options" && x.options.some((o) => o.id === option.id),
      );
      const s = tree.sections[b.index];
      const name = set?.several ? (set.heading ?? option.title) : (set?.heading ?? null);
      if (s)
        followKeep.current = { path: name ? [...s.path, name] : s.path, until: Date.now() + 6000 };
    }
    // Kept or dropped, the next suggestion is picked: going down the list stays in it (map-delete.ts).
    if (act !== "explore") {
      const next = nextSuggestion(laid, b);
      setOptPick(next && !next.explored && !next.fold ? next.id : null);
      setFocusBox(next?.id ?? null);
    }
    window.dispatchEvent(
      new CustomEvent("anur:map-choice", {
        detail: { thread: b.thread.id, option: b.option.id, act },
      }),
    );
  };

  // A box: click selects it. A section dragged lands under or beside another; a choice goes anywhere.
  /** Right-click on anything on the map: what its row of KINDS says it opens. */
  const onItemMenu = (e: React.MouseEvent, b: Box) => {
    const spec = KINDS[kindOf(b)];
    if (!spec.menu) return;
    if (spec.menu === "commands" && (!writable || b.explored || !b.thread || !b.option)) return;
    e.preventDefault();
    e.stopPropagation();
    if (spec.menu === "box") {
      if (renaming === b.index) return;
      menuOr(() => {
        openBoxMenu(b);
      });
    } else
      void anur
        .call("menu:popup", {
          items: spec.commands.map((r) => ({ id: r, label: COMMAND[r].name })),
        })
        .then(({ id }) => {
          // On a faint option, Deeper explores it in its own chat.
          if (id === "deeper") mapChoice(b, "explore");
          host.current?.focus();
        });
  };
  /** A faint option in the panel, as a box's view: its why, its chats, and Ask (31.12). */
  const openOption = (b: Box) => {
    const thread = b.thread;
    if (!thread || !b.option) return;
    const own = thread.path
      ? tree.sections.find((x) => samePath(x.path, thread.path ?? []))?.index
      : undefined;
    onSelect(own ?? b.index);
    window.dispatchEvent(new CustomEvent("anur:open-panel", { detail: { handled: false } }));
    // Once the panel shows the box it hangs from: picking that box draws the panel anew.
    const detail = { thread: thread.id, option: b.option.id };
    requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent("anur:option-home", { detail }));
    });
  };
  const onBoxDown = (e: React.PointerEvent, b: Box) => {
    // Shift-click on the title, which is never one of several picked: what is picked stays as it is.
    if (e.button === 0 && !e.ctrlKey && e.shiftKey && b.parent === null && pickedNow().length) {
      e.stopPropagation();
      return;
    }
    setUnpicked(false);
    if (e.button === 0) setOptPick(b.kind === "option" && !b.fold && !b.explored ? b.id : null);
    // A box clicked: the panel shows it, not an option opened there before.
    if (e.button === 0 && b.kind === "section")
      window.dispatchEvent(new CustomEvent("anur:option-home", { detail: null }));
    // A press isn't a rest, a right-click's included: no card on its way, one from hovering
    // goes, and none opens again until the pointer moves to another box. A right-click
    // shows its menu alone, never the card under it.
    window.clearTimeout(peekTimer.current);
    peekWant.current =
      (e.target as HTMLElement).closest<HTMLElement>("[data-peek]")?.dataset.peek ?? null;
    if (!peekHeld.current) setPeek(null);
    // On a Mac, Control-click is a right-click: its menu, never a drag, of the box or of the
    // map behind it. Elsewhere Ctrl-click is the ⌘-click.
    if (e.button !== 0 || (IS_MAC && e.ctrlKey)) {
      e.stopPropagation();
      // A card a click opened goes too: the menu shows alone.
      closeCard();
      return;
    }
    clickedAt.current = Date.now();
    e.stopPropagation();
    setFocusBox(b.id);
    host.current?.focus();
    // Another box's bar goes, as does this one's for a ⌘-click; a plain click shows it once the press ends without a drag.
    if (modHeld(e) || toolsOn !== b.id) setToolsOn(null);
    // ⌘-click a section: its chats, in the panel beside the map (its card where there's none), never a drag.
    if (modHeld(e) && b.kind === "section") {
      picked.current = null;
      if (group.size) setGroup(new Set());
      onSelect(b.index);
      const ask = { handled: false };
      window.dispatchEvent(new CustomEvent("anur:open-panel", { detail: ask }));
      if (!ask.handled) showCard(b.index);
      return;
    }
    // Shift-click: this one thing joins those picked, or leaves them, as on Miro and Figma;
    // never a drag. Anything Delete can act on, so never the title.
    if (e.shiftKey && deletable(b)) {
      closeCard();
      setToolsOn(null);
      const now = shiftClicked(pickedNow(), b.id);
      picked.current = null;
      setOptPick(null);
      if (now.size > 1) {
        setGroup(now);
        setFocusBox(null);
        if (b.kind === "section" && now.has(b.id)) onSelect(b.index);
        return;
      }
      // One left, or none: picked as a click picks it, or nothing picked.
      setGroup(new Set());
      const one = laid.find((o) => now.has(o.id));
      if (!one) letGo();
      else if (one.kind === "section") {
        setFocusBox(null);
        setUnpicked(false);
        onSelect(one.index);
      } else {
        picked.current = one.kind === "thread" ? (one.thread?.id ?? null) : null;
        setFocusBox(one.id);
      }
      return;
    }
    closeCard();
    if (b.kind === "link") {
      if (b.link?.doc)
        window.dispatchEvent(
          new CustomEvent("anur:open-path", {
            detail: { path: b.link.doc, heading: b.link.heading },
          }),
        );
      return;
    }
    if ((b.kind === "thread" || b.kind === "option" || b.kind === "edit") && b.thread) {
      const thread = b.thread;
      const open = () => {
        picked.current = b.kind === "thread" ? thread.id : null;
        // The thread's own section, wherever this box hangs: a choice under its
        // decision's subsection must not switch Think away from the thread.
        const own = thread.path
          ? tree.sections.find((x) => samePath(x.path, thread.path ?? []))?.index
          : undefined;
        onSelect(own ?? b.index);
        window.dispatchEvent(
          new CustomEvent("anur:open-thread", { detail: { thread: thread.id } }),
        );
        // An option: its card in the thread, once the thread has drawn.
        const option = b.kind === "option" ? b.option?.id : undefined;
        if (option)
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent("anur:show-option", { detail: { option } }));
          }, 250);
      };
      // A choice, a thread or an edit can be dragged anywhere (30.35), and a click
      // that doesn't move opens its thread.
      const z = view?.z ?? 1;
      // In the map's own units, so a scroll mid-drag keeps the box under the pointer.
      const grab = toWorld(e.clientX, e.clientY);
      let moving = false;
      let last: Point | null = null;
      const move = (ev: Point) => {
        last = { clientX: ev.clientX, clientY: ev.clientY };
        const at = toWorld(ev.clientX, ev.clientY);
        const dx = at.x - grab.x;
        const dy = at.y - grab.y;
        if (!moving && Math.hypot(dx, dy) < 3 / z) return;
        moving = true;
        setDrag({ id: b.id, dx, dy });
      };
      following.current = () => {
        if (last) move(last);
      };
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        following.current = null;
        setDrag(null);
        if (!moving) {
          // A click on one thing lets go of those picked together.
          if (group.size) setGroup(new Set());
          // A click on a choice picks it, for Keep · Drop and `/`; ⌘-click opens it in the
          // panel, its chats and a box to ask about it, as on a box (31.12).
          const spec = KINDS[kindOf(b)];
          if (spec.click === "pick") {
            host.current?.focus();
            if (e.metaKey && spec.cmdClick === "panel") openOption(b);
            return;
          }
          open();
          return;
        }
        // Kept as how far it moved from its place in the layout, so it still
        // follows its section, and what hangs off it follows it.
        const was = moved[b.id] ?? { x: 0, y: 0 };
        const at = toWorld(ev.clientX, ev.clientY);
        moveBoxes({
          [b.id]: {
            x: was.x + at.x - grab.x,
            y: was.y + at.y - grab.y,
          },
        });
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    picked.current = null;
    // One of several picked together: they all move with it. Any other box lets go of them.
    const many =
      writable && group.size > 1 && group.has(b.id) ? tops(laid, group) : ([] as typeof laid);
    if (group.size && many.length < 2) setGroup(new Set());
    onSelect(b.index);
    const start = { x: e.clientX, y: e.clientY };
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is already gone.
    }
    let moving = false;
    // Within four pixels on screen it is still a click, at any zoom.
    const far = (ev: Point) =>
      moving || (moving = Math.hypot(ev.clientX - start.x, ev.clientY - start.y) >= 4);
    // The title has nowhere to go, nor has any box of a doc that can't be edited: the map moves.
    if (b.parent === null || !writable) {
      const from = view ? { x: view.x, y: view.y } : null;
      const pan = (ev: PointerEvent) => {
        if (!from || !far(ev)) return;
        userMoved.current = true;
        handMoved();
        setView((v) =>
          v ? { ...v, x: from.x + ev.clientX - start.x, y: from.y + ev.clientY - start.y } : v,
        );
      };
      const done = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", pan);
        window.removeEventListener("pointerup", done);
        window.removeEventListener("pointercancel", done);
        if (ev.type === "pointerup" && !moving) {
          setToolsOn(b.id);
          if (b.kind === "section") showCard(b.index);
        }
      };
      window.addEventListener("pointermove", pan);
      window.addEventListener("pointerup", done);
      window.addEventListener("pointercancel", done);
      return;
    }
    // The section and all under it follow the pointer, held where the pointer took
    // hold of the box. Near a box, a marker shows where it would land in the doc;
    // anywhere else, it stays where it's let go.
    const z = view?.z ?? 1;
    const grab = toWorld(e.clientX, e.clientY);
    const off = { x: b.x - grab.x, y: b.y - grab.y };
    let landing: Landing | null = null;
    // What moves: this section, or each of the picked ones (with all under it), as the page orders them.
    const movers = many.length > 1 ? many : [b];
    // The one that leads: where it would land, they all land.
    const lead = movers.find((m) => branches(laid, [m.id]).has(b.id)) ?? b;
    const rest = branches(
      laid,
      movers.filter((m) => m.id !== lead.id).map((m) => m.id),
    );
    // None of them can take the others in.
    const field = rest.size ? laid.filter((o) => !rest.has(o.id)) : laid;
    const ids = movers.map((m) => m.id);
    /** Where the dragged box was last drawn, by its own anchor: where a free drop leaves it. */
    let dropAt: Pos | null = null;
    let last: Point | null = null;
    const move = (ev: Point) => {
      if (!far(ev)) return;
      last = { clientX: ev.clientX, clientY: ev.clientY };
      const at = toWorld(ev.clientX, ev.clientY);
      dropAt = { x: at.x + off.x, y: at.y + off.y };
      // Read at the pointer across and the held box's own row down: the row is what is lined up by eye.
      landing = landingAt(
        field,
        lead.id,
        at.x,
        at.y + off.y,
        viewNow.current?.z ?? z,
        landing,
        at.x + off.x,
      );
      // One box moves live, with all under it and its lines; several follow as one copy.
      if (movers.length === 1) setDrag({ id: b.id, dx: at.x - grab.x, dy: at.y - grab.y });
      setCarry({ id: b.id, ids, x: at.x + off.x, y: at.y + off.y, landing });
    };
    // The map scrolled under the held box: it stays under the pointer, and its landing is found again.
    following.current = () => {
      if (last) move(last);
    };
    // On the window, as for a handle: a box drawn again mid-drag still hears the let-go.
    const end = () => {
      following.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", esc, true);
      // The person's own drag: the view holds still while the box slides back or to its new place.
      ownMoveUntil.current = Date.now() + 800;
      setCarry(null);
      setDrag(null);
    };
    // Escape puts it back.
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      end();
    };
    const up = () => {
      end();
      // A click, not a drag: its bar shows above it.
      if (!moving) setToolsOn(b.id);
      const land = landing;
      const to = land ? laid.find((o) => o.id === land.parent) : undefined;
      if (!moving) {
        // A click on one of several picked lets go of the rest.
        if (group.size) setGroup(new Set());
        // And opens its card with all its text, until Escape or a click away (Priyanka, 2026-12-09).
        if (b.kind === "section" && !group.size) showCard(b.index);
        return;
      }
      // Let go away from every box: they stay where they were dropped, the doc unchanged.
      if (!land || !to) {
        const at = dropAt;
        if (!at) return;
        const dx = at.x - b.x;
        const dy = at.y - b.y;
        // Let go with the pointer on a box that takes nothing (its own, say): back where it was.
        const going = branches(laid, ids);
        const on = last ? toWorld(last.clientX, last.clientY) : null;
        const over = (o: Box) =>
          on !== null && Math.abs(on.x - o.x) <= o.w / 2 && Math.abs(on.y - o.y) <= o.h / 2;
        if (laid.some((o) => !going.has(o.id) && over(o))) return;
        moveBoxes(
          Object.fromEntries(
            movers.map((m) => {
              const was = moved[m.id] ?? { x: 0, y: 0 };
              return [m.id, { x: was.x + dx, y: was.y + dy }];
            }),
          ),
        );
        setGroup(new Set());
        return;
      }
      // The map keeps the keys as the dropped box is drawn again, so ⌘Z takes it back.
      host.current?.focus({ preventScroll: true });
      // After a box, the last goes in first, so several keep the page's order.
      const order = land.place && land.place.before === null ? [...movers].reverse() : movers;
      const under = tree.sections[to.index]?.path;
      // The page's edits and the boxes' places, as one step for ⌘Z.
      asOneStep(page(), () => {
        let edits = 0;
        let first: string[] | null = null;
        for (const m of order) {
          const was = docText();
          if (to.id === m.parent && land.place) onMoveSection(m.index, land.place);
          else {
            const why = onMoveUnder(m.index, to.index, land.place ?? undefined);
            if (why) {
              setNote(why);
              break;
            }
          }
          if (docText() !== was) edits++;
          // Where its heading now is in the doc.
          const name = tree.sections[m.index]?.path.at(-1);
          const path = name !== undefined && under ? [...under, name] : null;
          if (m.id === lead.id) first = path;
          // Under the title, it takes the side it was dropped on. Come from under
          // another box, its heading has a new path, and until its ID is read
          // again it is known by that path.
          if (land.side) {
            sidesKept.current.set(m.id, land.side);
            if (path) sidesKept.current.set(`new:${path.join("\u0000")}\u00010`, land.side);
          }
        }
        setGroup(new Set());
        if (!edits) return;
        // The one dragged stays the one picked, where it now is.
        movedTo.current = first ? { path: first, from: tree, until: Date.now() + 2000 } : null;
        // Dropped on a folded box, that box opens to show it.
        if (folded.has(to.id)) fold(new Set([...folded].filter((id) => id !== to.id)));
        // One step, however many moved: ⌘Z takes them all back.
        moveBoxes(Object.fromEntries(ids.map((id) => [id, null])), edits);
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", esc, true);
  };

  // A box's handle: drag out an arrow. Dropped on a box, it links the two
  // sections; dropped on empty space, it makes a new box under this one.
  const onHandleDown = (e: React.PointerEvent, b: Box) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect(b.index);
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is already gone.
    }
    const target = (ev: PointerEvent) => {
      const hit = document
        .elementsFromPoint(ev.clientX, ev.clientY)
        .map((x) => x.closest<HTMLElement>("[data-section]"))
        .find(Boolean);
      const i = hit ? Number(hit.dataset.section) : NaN;
      return Number.isNaN(i) || i === b.index ? null : i;
    };
    const sx = e.clientX;
    const sy = e.clientY;
    let last: PointerEvent | null = null;
    const move = (ev: PointerEvent) => {
      last = ev;
      setLinking({ from: b.id, to: toWorld(ev.clientX, ev.clientY), over: target(ev) });
    };
    following.current = () => {
      if (last) move(last);
    };
    // On the window, not the handle: if the box is drawn again mid-drag (its
    // section's ID settling after a save), a let-go is still heard.
    const stop = () => {
      following.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      setLinking(null);
    };
    const cancel = () => {
      stop();
    };
    const up = (ev: PointerEvent) => {
      stop();
      // A click, not a drag: a box under this one, as Tab adds it.
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) {
        if (writable) addFrom("Tab", b.index);
        return;
      }
      // Let go on another box: nothing. A link between sections is written in the text.
      if (target(ev) !== null) return;
      const at = toWorld(ev.clientX, ev.clientY);
      if (Math.hypot(at.x - b.x, at.y - b.y) < Math.max(b.w, b.h) / 2 + 12) return;
      const r = host.current?.getBoundingClientRect();
      setAdding({
        at,
        screen: { x: ev.clientX - (r?.left ?? 0), y: ev.clientY - (r?.top ?? 0) },
        parent: b.index,
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };

  /** ⌘F's look for a box: ringed by name, the current one stronger, the rest faded. */
  const findClass = (b: Box) => {
    if (!find) return "";
    const hit = b.kind === "section" ? find.hits.get(b.index) : undefined;
    if (hit === "name") return "";
    if (hit === "text") return b.index === find.current ? " find-now-text" : "";
    return " find-dim";
  };
  /** A section's name with ⌘F's word marked in it, as the page marks it. */
  const markedName = (b: Box) => {
    if (!find || b.kind !== "section" || find.hits.get(b.index) !== "name") return b.heading;
    const q = find.query.trim().toLowerCase();
    const lower = b.heading.toLowerCase();
    const out: React.ReactNode[] = [];
    let from = 0;
    for (let i = lower.indexOf(q); q && i >= 0; i = lower.indexOf(q, i + q.length)) {
      out.push(b.heading.slice(from, i));
      out.push(
        <mark key={i} className={b.index === find.current ? "map-find-now" : "map-find-hit"}>
          {b.heading.slice(i, i + q.length)}
        </mark>,
      );
      from = i + q.length;
    }
    out.push(b.heading.slice(from));
    return out;
  };
  /** How many of ⌘F's matches a folded box hides, for its count. */
  const findHidden = (b: Box) => {
    if (!find) return 0;
    let n = 0;
    for (const i of find.hits.keys())
      for (
        let at = tree.sections[i]?.parent ?? null;
        at !== null;
        at = tree.sections[at]?.parent ?? null
      )
        if (at === b.index) {
          n++;
          break;
        }
    return n;
  };

  /**
   * After a delete, the box beside the deleted one is picked (the next below,
   * else the one above), so deleting down a list stays in it; with none left,
   * the box it was under. That box is picked at once, as its place in the doc
   * hasn't changed, and the one beside it once the doc has the delete.
   */
  const pickOnceGone = (next: Box | null, parent: number) => {
    // The person's own delete: the map holds still while the boxes beside it close up,
    // rather than moving under the box now picked.
    ownMoveUntil.current = Date.now() + 800;
    onSelect(parent);
    const to = next ? tree.sections[next.index] : undefined;
    if (to && to.index !== parent)
      movedTo.current = { path: to.path, from: tree, until: Date.now() + 2000 };
  };

  /** A box's tracker items: open or unlink its issue, or, on a task, make one or connect the tracker first. */
  const issueItems = (url: string | undefined, task: boolean): MenuEntry[] => {
    if (url) {
      // A link no tracker that's on owns: nothing of it on the map.
      const t = issues.trackerOf(url);
      if (!t) return [];
      return [
        { id: "tracker-open", label: `Open ${issueKey(url) ?? "issue"} in ${t.name}` },
        { id: "tracker-unlink", label: `Unlink from ${t.name}` },
        { separator: true as const },
      ];
    }
    // Only a task, a box with a status, gets an issue (Harshit, 2026-12-09).
    if (!task) return [];
    const items: MenuEntry[] = [];
    issues.trackers.forEach((t, i) => {
      // Its sign-in isn't set up in this build: nothing to offer.
      if (!t.ready) return;
      const home = t.home && t.places.some((p) => p.id === t.home?.id) ? t.home : null;
      if (!t.connected)
        items.push({ id: `tracker-connect:${t.plugin}`, label: `Connect ${t.name}…` });
      // The space has its own place: new issues go there, for everyone in it.
      else if (home)
        items.push({
          id: `tracker-create:${t.plugin}:${home.id}`,
          label: `Create ${t.name} issue`,
          ...(i === 0 ? { key: "CmdOrCtrl+L" } : {}),
        });
      else if (t.places.length <= 1)
        items.push({
          id: `tracker-create:${t.plugin}:${t.places[0]?.id ?? ""}`,
          label: `Create ${t.name} issue`,
          ...(i === 0 ? { key: "CmdOrCtrl+L" } : {}),
          enabled: t.places.length === 1,
        });
      else
        items.push({
          label: `Create ${t.name} issue in`,
          submenu: t.places.map((p) => ({
            id: `tracker-create:${t.plugin}:${p.id}`,
            label: `${p.name} (${p.key})`,
          })),
        });
      if (t.connected && t.search)
        items.push({ id: `tracker-link:${t.plugin}`, label: `Link ${t.name} issue…` });
    });
    return items.length ? [...items, { separator: true }] : [];
  };
  /** A new issue named as the box is, linked to it, its card opened. */
  const issueCreate = (index: number, id: string, plugin: string, place: string) => {
    const name = tree.sections[index]?.path.at(-1) ?? "";
    if (!name || !place || issueMaking.has(id)) return;
    rememberPlace(plugin, place);
    const tracker = issues.trackers.find((t) => t.plugin === plugin)?.name ?? "The tracker";
    setIssueMaking((m) => new Map(m).set(id, plugin));
    const made = () => {
      setIssueMaking((m) => {
        const next = new Map(m);
        next.delete(id);
        return next;
      });
    };
    const text = page()?.state.doc.toString();
    const path = tree.sections[index]?.path;
    const from = text && path ? { doc: docPath, text, path: [...path] } : undefined;
    void issues.create(plugin, name, place, from).then(({ url, error }) => {
      made();
      if (!url) {
        setNote(`${tracker} didn’t make the issue. ${error ?? "Try again."}`);
        return;
      }
      setMark(id, { issue: url });
      // The new issue's card takes the box's card's place, not a spot on top of it.
      closeCard();
      setIssueOpen(id);
    });
  };
  const connect = (plugin: string) => {
    void connectTracker(plugin).then((why) => {
      if (why) setNote(why);
    });
  };
  const issuePicked = (picked: string, index: number, id: string) => {
    const url = marks?.[id]?.issue;
    if (picked === "tracker-open" && url) void openWebLink(url);
    else if (picked === "tracker-unlink") setMark(id, { issue: null });
    // Connecting only connects: an issue is made when Create issue is picked.
    else if (picked.startsWith("tracker-connect:")) connect(picked.slice(16));
    else if (picked.startsWith("tracker-create:")) {
      const [plugin = "", place = ""] = picked.slice(15).split(":");
      issueCreate(index, id, plugin, place);
    } else if (picked.startsWith("tracker-link:"))
      setMarkPick({ kind: "issue", id, plugin: picked.slice(13) });
  };
  /**
   * ⌘L: the first connected tracker, and the place used last or its only one;
   * with several and none used yet, the box's menu picks.
   */
  const issueTarget = (): { plugin: string; place: string | null } | null => {
    const t = issues.trackers.find((x) => x.connected);
    if (!t) return null;
    if (t.home && t.places.some((p) => p.id === t.home?.id))
      return { plugin: t.plugin, place: t.home.id };
    const last = rememberedPlace(t.plugin);
    return {
      plugin: t.plugin,
      place:
        t.places.find((p) => p.id === last)?.id ??
        (t.places.length === 1 ? (t.places[0]?.id ?? null) : null),
    };
  };

  /** ⌘C or ⌘X, or the box's menu: the box with everything under it goes on the clipboard; a cut one moves on Paste. */
  const copyBox = (at: number, cut: boolean) => {
    void anur.call("clipboard:write", { text: onCopyBranch(at) });
    setCutId(cut && at !== 0 ? idOf(at) : null);
  };
  /** ⌘V, or the box's menu: a cut box moves under `at`; otherwise what is on the clipboard goes in under it. */
  const pasteInto = (at: number) => {
    const cut = cutId ? boxes.find((o) => o.id === cutId && o.kind === "section") : undefined;
    if (cut) {
      const why = asOneStep(page(), () => onMoveUnder(cut.index, at));
      if (why) setNote(why);
      else setCutId(null);
      return;
    }
    // A copied picture goes in the box (36.4); otherwise text pastes as boxes under it.
    void anur.call("clipboard:read-image", {}).then((img) => {
      if (img.kind === "image" && at > 0) {
        void putPictures(at, [{ name: "", type: img.type, data: img.data }]);
        return;
      }
      void anur.call("clipboard:read-text", {}).then(({ text }) => {
        const why = asOneStep(page(), () => onPasteBranch(at, text));
        if (why) setNote(why);
      });
    });
  };

  /** A box's right-click menu (mock: Cut, Copy, Paste, Rename, Add, Status, Owner, Copy link, Delete). */
  const openBoxMenu = (b: Box) => {
    const at = tree.sections[b.index];
    if (!at || b.kind !== "section") return;
    onSelect(b.index);
    const id = b.id.startsWith("new:") ? null : b.id;
    const title = b.index === 0;
    const sec = tree.sections[b.index];
    // A chat working in the branch keeps it here: its working copy is of this doc.
    const inBranch = new Set([...branchOf(tree, b.index)].map(idOf));
    const busyIn = threads.some((t) => workingOnMap(t) && inBranch.has(t.section));
    const now = id && marks !== null && writable && !title ? (marks[id] ?? {}) : null;
    const extras = boxMenuExtras?.(b.index, id) ?? null;
    // No line at either end, nor two in a row.
    const tidyUp = (list: MenuEntry[]) =>
      list.filter(
        (x, i) =>
          !("separator" in x) ||
          (i > 0 && i < list.length - 1 && !("separator" in (list[i + 1] ?? {}))),
      );
    // The rarer commands sit under More, so the menu stays short; their keys still work.
    const more = tidyUp([
      ...(writable
        ? [
            ...(title ? [] : [{ id: "cut", label: "Cut", key: "CmdOrCtrl+X" }]),
            { id: "copy", label: "Copy", key: "CmdOrCtrl+C" },
            { id: "paste", label: "Paste", key: "CmdOrCtrl+V" },
            { separator: true as const },
            ...(drawings && !title ? [{ id: "sketch", label: "Add sketch" }] : []),
          ]
        : []),
      ...(now
        ? [
            ...issueItems(now.issue, !!now.status),
            // How a plan runs here (38.18): Together on a box with boxes under it.
            ...(sec?.children.length
              ? [{ id: "together", label: "⇉ Together", checked: !!now.together }]
              : []),
          ]
        : []),
      { separator: true as const },
      ...(title || b.index === focus
        ? []
        : [{ id: "focus", label: "Focus on This Branch", key: "Alt+CmdOrCtrl+Down" }]),
      ...(onOwnPage && writable && !title && sec?.headingRange && sec.children.length
        ? [
            {
              id: "own-page",
              label: busyIn ? "Move to Its Own Page (a chat is working)" : "Move to Its Own Page",
              enabled: !busyIn,
            },
          ]
        : []),
      ...(title || !copyLinks ? [] : [{ id: "copy-link", label: "Copy link" }]),
      ...(extras?.items ?? []),
    ]);
    const items: MenuEntry[] = [
      // The same commands `/` lists on the box, first (Harshit, 2026-12-03).
      ...(canRunNamed && !title
        ? [
            ...runsFor("", { index: b.index }).map((run) => ({
              id: `run:${run}`,
              label: COMMAND[run].name,
            })),
            // A task in a plan runs from here to the plan's end (38.10).
            ...(sec?.marks?.status ? [{ id: "run-from-here", label: "Run from here" }] : []),
            { separator: true as const },
          ]
        : []),
      ...(writable
        ? [
            { id: "rename", label: "Rename", key: "CmdOrCtrl+Enter" },
            { id: "describe", label: "Description", key: "CmdOrCtrl+I" },
            { id: "under", label: "Add under", key: "Tab" },
            ...(title ? [] : [{ id: "beside", label: "Add beside", key: "Enter" }]),
            { separator: true as const },
          ]
        : []),
      ...(now
        ? [
            { id: "pick-status", label: "Status…", key: "CmdOrCtrl+S" },
            { id: "pick-owner", label: "Owner…", key: "CmdOrCtrl+A" },
            { id: "pick-priority", label: "Priority…", key: "CmdOrCtrl+Shift+P" },
            // Only a task takes a date: a box with a status (decided 2026-12-06).
            ...(now.status
              ? [{ id: "pick-due", label: "Due Date…", key: "CmdOrCtrl+Shift+D" }]
              : []),
            { separator: true as const },
          ]
        : []),
      // Out of a focused branch in one step, not under More.
      ...(focus === null
        ? []
        : [{ id: "whole", label: "Show Whole Map", key: "Alt+CmdOrCtrl+Up" }]),
      ...(more.length ? [{ label: "More", submenu: more }] : []),
      ...(writable && !title
        ? [{ separator: true as const }, { id: "delete", label: "Delete", key: "Backspace" }]
        : []),
    ];
    const tidy = tidyUp(items);
    void anur.call("menu:popup", { items: tidy }).then(({ id: picked }) => {
      if (!picked) return;
      const run = commandsFor("").find((r) => picked === `run:${r}`);
      if (run) {
        noteAction(COMMAND[run].name);
        runOn(at, run);
        return;
      }
      if (picked === "run-from-here" && sec) {
        noteAction("Run from here");
        window.dispatchEvent(
          new CustomEvent("anur:run-from-here", { detail: { index: sec.index, path: sec.path } }),
        );
        return;
      }
      const set = markPicked(picked);
      if (set && id) setMark(id, set);
      else if (picked === "together" && id && now)
        setMark(id, { [picked]: now[picked] ? null : "on" });
      else if (
        (picked === "pick-status" ||
          picked === "pick-owner" ||
          picked === "pick-priority" ||
          picked === "pick-due") &&
        id
      ) {
        const kinds = {
          "pick-status": "status",
          "pick-owner": "owner",
          "pick-priority": "priority",
          "pick-due": "due",
        } as const;
        setMarkPick({ kind: kinds[picked], id });
        // Its keys work at once.
        host.current?.focus();
      } else if (picked.startsWith("tracker-") && id) issuePicked(picked, b.index, id);
      else if (picked === "cut" || picked === "copy") copyBox(b.index, picked === "cut");
      else if (picked === "paste") {
        pasteInto(b.index);
        host.current?.focus();
      } else if (picked === "rename") setRenaming(b.index);
      else if (picked === "describe") showCard(b.index);
      else if (picked === "sketch") void sketchBox(b.index);
      else if (picked === "under" || picked === "beside")
        addFrom(picked === "under" ? "Tab" : "Enter", b.index);
      else if (picked === "focus") focusBranch(b.index);
      else if (picked === "whole") focusBranch(null);
      else if (picked === "own-page") void moveOut(b.index);
      else if (picked === "copy-link") {
        const doc = (docPath.split("/").pop() ?? docPath).replace(/\.md$/i, "");
        void anur.call("clipboard:write", { text: `[[${doc}#${at.path.at(-1) ?? ""}]]` });
      } else if (picked === "delete") deleteNow(b);
      else extras?.pick(picked);
    });
  };

  /** The branch at `index` to a new doc of its own; the map keeps its box, which opens it. */
  const moveOut = async (index: number) => {
    if (!onOwnPage) return;
    noteAction("Move to its own page");
    const name = tree.sections[index]?.path.at(-1) ?? "It";
    // A box under it, focused, goes with it: the whole map comes back.
    if (focus !== null && focus !== index && branchOf(tree, index).has(focus)) focusBranch(null);
    const r = await onOwnPage(index);
    if ("refused" in r) {
      setNote(r.refused);
      return;
    }
    setMovedOut({
      says: `${name} moved to its own page, ${r.moved.split("/").pop() ?? r.moved}.`,
      undo: r.undo,
    });
  };

  // Arrow keys move between boxes; Shift+arrow nudges the selected one.
  /** Tab: a section under `at`; Enter: one beside it. Each writes its heading into the doc and is picked; typing names it. */
  const addFrom = (key: "Tab" | "Enter", at: number) => {
    noteAction(key === "Tab" ? "Add under" : "Add beside");
    const here = tree.sections[at];
    if (!here) return;
    // Focused: a box beside the branch's top would land out of sight, so it goes under it.
    const parent = key === "Enter" && here.parent !== null && at !== focus ? here.parent : at;
    const taken = new Set(
      tree.sections.filter((x) => x.parent === parent).map((x) => x.path.at(-1) ?? ""),
    );
    let name = "New section";
    for (let n = 2; taken.has(name); n++) name = `New section ${String(n)}`;
    // Enter: just below the one picked. On the left the title's sections read
    // bottom up (clockwise), so below it there is before it on the page.
    const side = byId.get(idOf(at))?.side ?? 1;
    const titleLevel = here.parent === 0;
    const by =
      key === "Enter" && here.parent !== null
        ? { sibling: at, before: titleLevel && side === -1 }
        : undefined;
    const path = onAddSection(parent, name, by);
    if (path) {
      freshNew.current = { path, armed: true };
      // On the side of the one picked, even where the page turns from one side to the other.
      if (titleLevel && key === "Enter" && side !== 0)
        sidesKept.current.set(`new:${path.join("\u0000")}\u00010`, side);
    }
  };

  // A name typed, then Tab: the child goes in once the name is in the doc.
  useEffect(() => {
    const next = nextAdd.current;
    if (!next?.wait) return;
    nextAdd.current = null;
    addFrom(next.key, next.at);
  }, [tree]);

  // A name typed, then ⌘S or ⌘A: its picker opens once the box has its ID.
  useEffect(() => {
    const next = nextPick.current;
    if (!next || renaming !== null) return;
    if (Date.now() > next.until) {
      nextPick.current = null;
      return;
    }
    // Only with IDs read for these very headings, never one kept by place for a moment.
    if (readFor.current.keys.join("\u0001") !== keys.join("\u0001")) return;
    const id = idOf(selected);
    if (id.startsWith("new:")) return;
    nextPick.current = null;
    setMarkPick({ kind: next.kind, id });
    host.current?.focus();
  }, [tree, ids, keys, renaming, selected, idOf]);

  /** Whether Done floats above this task box: clicked alone, still the one picked, not being named or dragged. */
  /** The bar goes beside a box with nothing drawn under it: its outer side is empty, unlike above and below.
   *  The same for a choice's or a step's buttons. */
  const barBeside = (b: Box) => b.side !== 0 && !boxes.some((x) => x.parent === b.id);
  /** What `/` and right-click offer on a thing, as typed so far: its row of KINDS. */
  const runsFor = (typed: string, on: { option?: string; index: number }, fresh = false) => {
    const kind = on.option
      ? "option"
      : kindOf(
          boxes.find((x) => x.kind === "section" && x.index === on.index) ?? { kind: "section" },
        );
    // Only tasks run (38.30); a line just made may name a task with `/execute`.
    const runs =
      kind !== "box" || fresh || canExecute(tree.sections, tree.sections[on.index]?.path ?? [])
        ? KINDS[kind].commands
        : KINDS[kind].commands.filter((r) => r !== "build");
    return commandsFor(typed).filter((r) => runs.includes(r));
  };

  /** A box as it is on screen now, within the map. */
  const onScreen = (x: Box) => ({
    left: (x.x - x.w / 2) * v.z + v.x,
    top: (x.y - x.h / 2) * v.z + v.y,
    right: (x.x + x.w / 2) * v.z + v.x,
    bottom: (x.y + x.h / 2) * v.z + v.y,
  });
  /** Where a thing's hover card opens: beside it, kept inside the map (layout/card-place.ts). */
  const cardAt = (b: Box, h: number, w = PEEK_W) => {
    const r = host.current?.getBoundingClientRect();
    // And the box's own pop-ups (Execute · Done, Keep · Drop): they take the same empty
    // side the card would, so the card clears them as it clears a box. They show only
    // while the box is hovered, so what was seen is kept for this card, and the card
    // doesn't jump back over them once the pointer moves onto it.
    const seen = r
      ? [
          ...(host.current?.querySelectorAll<HTMLElement>(
            `[data-peek="${CSS.escape(peek ?? "")}"] > .map-pop`,
          ) ?? []),
        ]
          .map((el) => el.getBoundingClientRect())
          .filter((p) => p.width > 0)
          .map((p) => ({
            left: p.left - r.left,
            top: p.top - r.top,
            right: p.right - r.left,
            bottom: p.bottom - r.top,
          }))
      : [];
    if (seen.length || ownPops.current.key !== peek) ownPops.current = { key: peek, rects: seen };
    return cardPlace({
      box: onScreen(b),
      side: b.side === -1 ? -1 : b.side === 0 ? 0 : 1,
      others: [...boxes.filter((x) => x.id !== b.id).map(onScreen), ...ownPops.current.rects],
      width: r?.width ?? 1200,
      height: r?.height ?? 800,
      w,
      h,
    });
  };
  /** Where a pop-up on this thing opens, by the one rule (layout/map-popover.ts). */
  const placeOf = (b: Box, need = 60, wide = need > 100 ? 340 : 150): PopPlace =>
    popPlace({
      side: b.side === -1 ? -1 : b.side === 0 ? 0 : 1,
      nothingPast: barBeside(b),
      top: (b.y - b.h / 2) * v.z + v.y,
      bottom: (b.y + b.h / 2) * v.z + v.y,
      height: host.current?.clientHeight ?? 800,
      need,
      // Room beside it before the map's edge, where the chat panel starts: for the tall `/` list.
      outer: (b.side === -1 ? b.x - b.w / 2 : b.x + b.w / 2) * v.z + v.x,
      width: host.current?.clientWidth ?? 1200,
      wide: wide * v.z,
    });

  /** A task not done yet has Execute and Done: shown on hover, as a choice's Keep · Drop is. */
  const taskTools = (b: Box) =>
    canRunNamed &&
    !!b.marks?.status &&
    b.marks.status !== "done" &&
    b.marks.status !== "cancelled" &&
    group.size <= 1 &&
    renaming !== b.index &&
    carry?.id !== b.id;
  /** What its run made that waits on Send, if anything (31.6). */
  const sendsOf = (b: Box) => {
    const out = b.run?.thread.action?.outcome;
    return out?.kind === "needs_you" ? out.send : undefined;
  };
  /** Whether its bar has Execute too (map-acts.ts). */
  const executes = (b: Box) => {
    const path = tree.sections[b.index]?.path ?? [];
    return taskExecutes({
      status: b.marks?.status,
      running: threads.some((t) => t.purpose === "build" && t.busy && samePath(t.path, path)),
      sends: !!sendsOf(b),
    });
  };
  /** And kept up once it's clicked, till a click elsewhere or Escape. */
  /** The task whose Execute · Done is open, when it would show: picked, and a task that runs. */
  const toolsBox =
    toolsOn !== null && !unpicked
      ? laid.find((x) => x.id === toolsOn && x.index === selected && taskTools(x))
      : undefined;
  /**
   * The one thing floating over the map now (map-surface.ts): a note field, the / list,
   * a mark's picker, a box's links, a task's Execute · Done or the hover card. Each shows
   * only when it's this one, so two never claim the same spot beside a box.
   */
  const surface = surfaceShown(
    {
      note: noting !== null,
      commands: boxMenu !== null,
      marks: markPick !== null,
      links: openLinks !== null,
      // Only when the bar would show: a click on a box with no Execute · Done hides nothing.
      tools: toolsBox !== undefined,
      card: peek !== null || editing !== null,
    },
    peekHeld.current || editing !== null,
  );
  const toolsAt = (b: Box) =>
    taskTools(b) && toolsOn === b.id && selected === b.index && !unpicked && surface === "tools";
  /** Which commands the list under the box being named offers, from what is typed where the caret is. */
  const offerRun = (el: HTMLInputElement, index: number) => {
    const typing =
      canRunNamed && index !== 0 && !runNamed
        ? typingCommand(el.value, el.selectionStart ?? el.value.length)
        : null;
    if (!typing) runOfferOff.current = false;
    // What this kind of box takes, in the order every list has them.
    const offers =
      typing && !runOfferOff.current
        ? runsFor("", { index }, freshIndex === index).filter((r) => typing.offers.includes(r))
        : NO_COMMANDS;
    if (offers.length === 0) setRunPick(0);
    setRunOffer(offers.length ? offers : NO_COMMANDS);
  };
  const closeOffer = () => {
    setRunOffer(NO_COMMANDS);
    setRunPick(0);
  };
  /** The one the list has picked now. */
  const offered = runOffer[Math.min(runPick, runOffer.length - 1)];
  /**
   * A command picked in that list: its word is finished where it was being typed, and
   * stays there. `go` runs it at once (Enter, a click); else the typing goes on after it.
   */
  const pickRun = (run: NameCommand | undefined, go: boolean) => {
    const el = nameBox.current;
    if (!el || !run) return;
    const at = typingCommand(el.value, el.selectionStart ?? el.value.length);
    if (!at) return;
    const head = el.value.slice(0, at.from) + commandWord(run);
    const rest = el.value.slice(at.to).trimStart();
    el.value = go && !rest ? head : `${head} ${rest}`;
    const caret = head.length + (go ? 0 : 1);
    el.setSelectionRange(caret, caret);
    setRunNamed(run);
    setTypedNow(el.value);
    closeOffer();
    if (go) el.blur();
  };
  /** A command's note, asked for on a picked box: its line opens, name then command, to type on after. */
  const openNote = (index: number, run: NameCommand) => {
    const line = `${tree.sections[index]?.path.at(-1) ?? ""} ${commandWord(run)} `;
    typedFirst.current = line;
    setRunNamed(run);
    setTypedNow(line);
    setRenaming(index);
  };
  // The line's tint goes with the naming.
  useEffect(() => {
    if (renaming === null) setTypedNow("");
  }, [renaming]);
  /** What Enter will run from the line being typed, and on what: said under the box. */
  const lineSays = (b: Box) => {
    const cut = cutCommand(typedNow);
    if (!cut.run) return null;
    const above = !cut.before && !cut.after && freshIndex === b.index;
    return {
      run: cut.run,
      on: above
        ? (tree.sections[tree.sections[b.index]?.parent ?? 0]?.path.at(-1) ?? "")
        : cut.before || cut.after || b.heading,
      more: above
        ? " · or type a name for a new box"
        : !cut.before
          ? ""
          : cut.after
            ? ", with your note"
            : " · or type a note first",
    };
  };
  /** Execute or Fact-check on a section's box, as its chat's own does. */
  const runOn = (
    s: SectionNode | undefined,
    run: NameCommand,
    /** What the person added for this run (31.20): the agent reads it as theirs. */
    note = "",
  ) => {
    if (!s) return;
    const adds = note.trim();
    // After this render, so the chat panel has the section under the name just typed.
    window.setTimeout(() => {
      // /plan (31.7): its tasks, landing under it as tasks.
      if (run === "plan") {
        window.dispatchEvent(
          new CustomEvent("anur:map-ask", {
            detail: {
              index: s.index,
              path: s.path,
              question: adds ? `/plan\n${adds}` : "/plan",
              plan: true,
            },
          }),
        );
        return;
      }
      // /deeper (31.5): a question about the box, its narrower ideas growing faint under it.
      if (run === "deeper") {
        const name = s.path.at(-1) ?? "this";
        window.dispatchEvent(
          new CustomEvent("anur:map-ask", {
            detail: {
              index: s.index,
              path: s.path,
              // Its first line names it on the map, as typed; the second says what it asks.
              question: `/deeper\nWhat are the narrower ideas inside “${name}”?${adds ? ` ${adds}` : ""}`,
            },
          }),
        );
        return;
      }
      window.dispatchEvent(
        new CustomEvent("anur:map-section-action", {
          detail: { index: s.index, path: s.path, purpose: run, ...(adds ? { note: adds } : {}) },
        }),
      );
    }, 0);
  };
  /** A command typed alone on a line just made (31.5): it runs on the box above, and the line goes. */
  const runFromLine = (index: number, run: NameCommand) => {
    const parent = tree.sections[tree.sections[index]?.parent ?? 0];
    noteAction(COMMAND[run].name);
    // The line was only ever a place to type: taken back, so ⌘Z goes to what came before it.
    undoEdit();
    if (parent) {
      onSelect(parent.index);
      runOn(parent, run);
    }
  };
  // A name typed with a command: it runs once the name is in the doc.
  useEffect(() => {
    const run = runAfter.current;
    if (!run) return;
    runAfter.current = null;
    if (Date.now() < run.until) runOn(tree.sections[run.at], run.run, run.note);
  }, [tree]);

  // The list `/` opened, or a command's note, goes when another box is picked.
  useEffect(() => {
    setBoxMenu((m) => (m && m.index !== selected ? null : m));
    setNoting((n) => (n && n.index !== selected ? null : n));
  }, [selected]);
  // Something asked for after a click opened a box's card (the `/` list, a mark's picker, the
  // note field, its links) takes over from the card: the newest ask shows, not the card.
  const askedAfter = boxMenu !== null || markPick !== null || noting !== null || openLinks !== null;
  useEffect(() => {
    if (askedAfter && editing === null) closeCard();
  }, [askedAfter]);
  // A press anywhere outside the `/` list puts it away: the map, the panel beside it, a bar.
  const menuOpen = boxMenu !== null;
  useEffect(() => {
    if (!menuOpen) return;
    const away = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest(".map-run-offer")) return;
      setBoxMenu(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
    };
  }, [menuOpen]);
  /** What Execute on a box will run, said before it runs: its planned steps, or a Build of it. */
  const executeSays = (b: Box) => {
    // Tasks under it (31.8): those still ◌ run, in order; none left runs nothing.
    const tasks = boxes.filter(
      (x) => x.kind === "section" && x.parent === b.id && !!x.marks?.status,
    );
    if (tasks.length > 0) {
      const waiting = tasks.filter((x) => x.marks?.status === "pending");
      const first = waiting[0];
      if (!first) return "Its tasks are done or running";
      return waiting.length === 1
        ? `Run its task: “${first.heading}”`
        : `Run its ${String(waiting.length)} tasks, in order`;
    }
    return EXECUTE_TIP;
  };
  /** Merge conflicts in the doc, from a sync: each shown on the boxes whose own text it's in. */
  const clashes = useMemo(() => conflictsIn(docText()), [tree, docText]);
  const clashOf = (index: number): Conflict[] => {
    const s = tree.sections[index];
    if (!s) return [];
    return clashes.filter((c) => c.from < s.ownRange.to && c.to > s.ownRange.from);
  };
  /** One side of a box's first conflict, or both, written on the page as one step for ⌘Z. */
  const keepClash = (index: number, keep: "ours" | "theirs" | "both") => {
    const c = clashOf(index)[0];
    const v = page();
    setClashAt(null);
    if (!c || !v) return;
    v.dispatch({
      changes: { from: c.from, to: c.to, insert: resolution(c, keep) },
      userEvent: "input.resolve",
    });
  };
  /**
   * The box a conflict is in, shown: picked, its folded branch opened (the selection does that),
   * its choices open, and the camera gone to it and marking it (layout/map-camera.ts). Asked of
   * the camera straight away, not through the Keep's follow, which waits for a box's lasting
   * ID: a doc in conflict has none to give, so that follow never ran and the box only edged
   * into the frame.
   */
  const showClash = (at: number) => {
    const s = tree.sections
      .filter((x) => x.ownRange.from <= at && at < Math.max(x.ownRange.to, x.ownRange.from + 1))
      .at(-1);
    if (!s) return;
    const id = idOf(s.index);
    onSelect(s.index);
    setClashAt(id);
    // The showing counts as a click, so the selection's own pan stays out; and it is something
    // new asked for, so the camera follows though the map was moved by hand.
    clickedAt.current = Date.now();
    const show = () => {
      followOff.current = false;
      focusNow.current([id]);
    };
    // A branch the selection has just opened is laid out by the next draw.
    if (laid.some((b) => b.id === id)) show();
    else requestAnimationFrame(() => requestAnimationFrame(show));
  };
  const showClashNow = useRef(showClash);
  showClashNow.current = showClash;
  // The conflict bar's Show it and Next conflict, while the map shows.
  useEffect(() => {
    const on = (e: Event) => {
      showClashNow.current((e as CustomEvent<{ from: number }>).detail.from);
    };
    window.addEventListener("anur:conflict-shown", on);
    return () => {
      window.removeEventListener("anur:conflict-shown", on);
    };
  }, []);
  /** The conflict after this one in the doc, else the first: the picker's Next. */
  const nextClash = (c: Conflict) => clashes.find((x) => x.from > c.from) ?? clashes[0];

  const onKey = (e: React.KeyboardEvent) => {
    // Presenting (36.2): arrows, space and Return step; Escape ends; no other key edits.
    if (present !== null) {
      e.preventDefault();
      const last = presentSteps_.length - 1;
      if (e.key === "Escape") endPresenting();
      else if (["ArrowRight", "ArrowDown", " ", "Enter", "PageDown"].includes(e.key))
        setPresent((p) => Math.min((p ?? 0) + 1, last));
      else if (["ArrowLeft", "ArrowUp", "Backspace", "PageUp"].includes(e.key))
        setPresent((p) => Math.max((p ?? 0) - 1, 0));
      else if (e.key === "Home") setPresent(0);
      else if (e.key === "End") setPresent(last);
      return;
    }
    // The list `/` opened on a box: typing narrows it, arrows pick, Return runs, Escape shuts it.
    if (boxMenu) {
      const runs = runsFor(boxMenu.typed, boxMenu);
      const at = Math.min(boxMenu.pick, Math.max(runs.length - 1, 0));
      const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
      if (e.key === "Escape") {
        e.preventDefault();
        setBoxMenu(null);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setBoxMenu({ ...boxMenu, pick: (at + step + runs.length) % Math.max(runs.length, 1) });
        return;
      }
      // Tab or →, or a space once one command is left: its note, typed on in the box's line before it runs (31.20). Not on an option.
      if (
        !boxMenu.option &&
        runs[at] &&
        ((e.key === "Tab" && !e.shiftKey) ||
          (e.key === "ArrowRight" && plain) ||
          (e.key === " " && plain && runs.length === 1))
      ) {
        e.preventDefault();
        setBoxMenu(null);
        if (boxMenu.index === 0) setNoting({ index: 0, run: runs[at], text: "" });
        else openNote(boxMenu.index, runs[at]);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        setBoxMenu(null);
        const run = runs[at];
        const option = boxMenu.option ? boxes.find((x) => x.id === boxMenu.option) : undefined;
        if (option && run) mapChoice(option, "explore");
        else if (run) {
          noteAction(COMMAND[run].name);
          runOn(tree.sections[boxMenu.index], run);
        }
        return;
      }
      if (e.key === "Backspace" && plain) {
        e.preventDefault();
        setBoxMenu(
          boxMenu.typed === "" ? null : { ...boxMenu, typed: boxMenu.typed.slice(0, -1), pick: 0 },
        );
        return;
      }
      if (e.key.length === 1 && e.key !== " " && plain) {
        e.preventDefault();
        const typed = boxMenu.typed + e.key;
        if (runsFor(typed, boxMenu).length > 0) {
          setBoxMenu({ ...boxMenu, typed, pick: 0 });
          return;
        }
        // An option has no name to type into: the list just goes.
        if (boxMenu.option) {
          setBoxMenu(null);
          return;
        }
        // No command starts so: it was the name being typed, slash and all.
        setBoxMenu(null);
        typedFirst.current = `${tree.sections[boxMenu.index]?.path.at(-1) ?? ""}/${typed}`;
        setRenaming(boxMenu.index);
        return;
      }
      // Anything else (⌘Z, a click's keys): the list goes and the key does what it does.
      setBoxMenu(null);
    }
    // A card asked for stays until Escape; ⌘I asks for the picked box's, or puts it away.
    if (e.key === "Escape" && peekHeld.current) {
      e.preventDefault();
      closeCard();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "i" && !e.shiftKey && !e.altKey) {
      if (!tree.sections[selected] || unpicked) return;
      e.preventDefault();
      if (peekHeld.current) closeCard();
      else showCard(selected);
      return;
    }
    if (e.key === "Escape" && pen !== "off") {
      e.preventDefault();
      setPen("off");
      return;
    }
    // The bar over a picked box goes with the box: Escape lets go of all, as an empty click does.
    if (e.key === "Escape" && toolsOn) {
      e.preventDefault();
      letGo();
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    // ⌥⌘↓ focuses on the picked box's branch; ⌥⌘↑ goes up one level, and so does
    // Escape once nothing is picked (2026-12-11).
    if (e.altKey && mod && e.key === "ArrowDown") {
      e.preventDefault();
      if (!unpicked && selected > 0 && selected !== focus) focusBranch(selected);
      return;
    }
    if (
      focus !== null &&
      ((e.altKey && mod && e.key === "ArrowUp") ||
        (e.key === "Escape" && !mod && unpicked && group.size === 0))
    ) {
      e.preventDefault();
      focusUp();
      return;
    }
    // No box picked: an arrow picks the last one again, and only the map's own keys
    // (undo, redo, zoom, find, space to move it) do anything; a box's keys wait.
    if (unpicked) {
      if (e.key.startsWith("Arrow") && !mod) {
        e.preventDefault();
        setUnpicked(false);
        setOptPick(null);
        setFocusBox(null);
        return;
      }
      if (!(e.key === " " || (mod && ["z", "y", "f", "=", "+", "-", "0"].includes(key)))) return;
    }
    // Typing on the picked box goes into its name: on after what is there, or,
    // on a box just made and still named as it came, in place of that name.
    const typed = tree.sections[selected];
    if (
      writable &&
      typed &&
      !markPick &&
      e.key.length === 1 &&
      e.key !== " " &&
      !mod &&
      !e.altKey &&
      !e.nativeEvent.isComposing
    ) {
      e.preventDefault();
      // A faint option clicked: `/` offers Deeper on it; other keys don't rename the box behind it.
      if (optPick) {
        if (e.key === "/") setBoxMenu({ index: typed.index, typed: "", pick: 0, option: optPick });
        return;
      }
      const made = !!freshPath.current && samePath(typed.path, freshPath.current);
      // `/` on a box already there acts on it: its commands, not its name (Harshit, 2026-12-03).
      // On a line just made it starts a command typed into it, as `/execute Email Arjun`.
      // The title too: its `/` lists what its right-click does (a doc-wide Deeper, Plan, Check).
      if (e.key === "/" && !made && canRunNamed) {
        setBoxMenu({ index: typed.index, typed: "", pick: 0 });
        return;
      }
      typedFirst.current = made ? e.key : `${typed.path.at(-1) ?? ""}${e.key}`;
      if (made) setFreshIndex(selected);
      setRenaming(selected);
      return;
    }
    // Cut, copy and paste a box with everything under it, as in XMind.
    if (mod && (key === "c" || key === "x") && writable) {
      if (!tree.sections[selected]) return;
      e.preventDefault();
      copyBox(selected, key === "x");
      return;
    }
    if (mod && key === "v" && writable) {
      e.preventDefault();
      pasteInto(selected);
      return;
    }
    if (e.key === "Escape" && cutId) {
      e.preventDefault();
      setCutId(null);
      return;
    }
    // ⌘. marks a heading Done; with its status picker open, 0 to 5 set its status.
    // Letters and digits on a picked box are its name being typed, so the pickers
    // open from the box's menu and its marks, not from a key.
    const markable = marks !== null && writable && selected !== 0 && !e.altKey;
    const selId = idOf(selected);
    if (markable && !selId.startsWith("new:")) {
      // ⌘S: the Status list, its keys working at once; ⌘A: the Owner list (S or A alone type the name).
      // ⌘⇧P: the Priority list; ⌘⇧D: the Due date picker, on a task only (35.4).
      const pick =
        mod && !e.shiftKey && (key === "s" || key === "a")
          ? key === "s"
            ? "status"
            : "owner"
          : mod && e.shiftKey && (key === "p" || (key === "d" && marks[selId]?.status))
            ? key === "p"
              ? "priority"
              : "due"
            : null;
      if (pick) {
        e.preventDefault();
        // The same key again closes it, as it opened it.
        setMarkPick((open) =>
          open?.kind === pick && open.id === selId ? null : { kind: pick, id: selId },
        );
        return;
      }
      // ⌘L: an issue in the folder's tracker, made from the box and linked to it.
      const target = mod && key === "l" && !e.shiftKey ? issueTarget() : null;
      if (target && !marks[selId]?.issue && marks[selId]?.status) {
        e.preventDefault();
        const b = laid.find((x) => x.index === selected);
        if (target.place) issueCreate(selected, selId, target.plugin, target.place);
        else if (b) openBoxMenu(b);
        return;
      }
      // ⌘.: Done, or back to no status, as in Linear.
      if (mod && e.key === ".") {
        e.preventDefault();
        setMark(selId, { status: marksShown?.[selId]?.status === "done" ? null : "done" });
        return;
      }
      if (markPick?.kind === "status" && /^[0-5]$/.test(e.key) && !mod) {
        e.preventDefault();
        setMark(selId, { status: STATUSES.find((x) => x.key === e.key)?.id ?? null });
        setMarkPick(null);
        return;
      }
    }
    if (e.key === "Escape" && markPick) {
      setMarkPick(null);
      return;
    }
    // An open picker takes ↑↓ and ↵, not the map.
    if (markPick && (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Enter")) {
      e.preventDefault();
      if (markPick.kind !== "status") return;
      const own = STATUSES.findIndex((x) => x.id === marks?.[markPick.id]?.status) + 1;
      const at = statusAt ?? own;
      const n = STATUSES.length + 1;
      if (e.key === "Enter") {
        setMark(markPick.id, { status: STATUSES[at - 1]?.id ?? null });
        setMarkPick(null);
      } else setStatusAt((at + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
      return;
    }
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
      return;
    }
    // ⌘D: bookmark the selected box, where bookmarks are kept.
    if (mod && e.key.toLowerCase() === "d" && !e.shiftKey) {
      const id = idOf(selected);
      const extras = boxMenuExtras?.(selected, id.startsWith("new:") ? null : id);
      if (extras?.items.some((x) => "id" in x && x.id === "bookmark")) {
        e.preventDefault();
        extras.pick("bookmark");
      }
      return;
    }
    // ⌘↵: rename the selected box, as its menu says.
    if (e.key === "Enter" && mod && writable && tree.sections[selected]) {
      e.preventDefault();
      setRenaming(selected);
      return;
    }
    // Tab: a section under the selected one; Enter: one beside it (mock 8).
    if ((e.key === "Tab" || e.key === "Enter") && !e.shiftKey && !mod && writable) {
      if (!tree.sections[selected]) return;
      e.preventDefault();
      addFrom(e.key, selected);
      return;
    }
    // Several picked together: Escape lets go of them; Backspace or Delete takes them all, as one step.
    if (e.key === "Escape" && group.size) {
      e.preventDefault();
      setGroup(new Set());
      return;
    }
    // Escape with nothing else to cancel lets go of the picked box, as a click on empty map does.
    if (e.key === "Escape" && !mod) {
      e.preventDefault();
      letGo();
      return;
    }
    // Backspace or Delete: what's picked, by map-delete.ts's one rule; ⌘Z brings it back.
    if ((e.key === "Backspace" || e.key === "Delete") && writable) {
      e.preventDefault();
      deleteNow(shownPick());
      return;
    }
    const dirs: Record<string, readonly [number, number]> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowDown: [0, 1],
      ArrowUp: [0, -1],
    };
    const dir = dirs[e.key];
    if (!dir) return;
    const [ux, uy] = dir;
    e.preventDefault();
    // Arrows move between sections: a choice or label picked before lets go.
    setOptPick(null);
    setFocusBox(null);
    const now = byId.get(idOf(selected));
    if (!now) return;
    if (e.shiftKey) {
      const was = moved[now.id] ?? { x: 0, y: 0 };
      moveBoxes({ [now.id]: { x: was.x + ux * 16, y: was.y + uy * 16 } });
      return;
    }
    let best: Box | null = null;
    let bestScore = Infinity;
    for (const b of boxes) {
      if (b.kind !== "section" || b.id === now.id) continue;
      const dx = b.x - now.x;
      const dy = b.y - now.y;
      const along = dx * ux + dy * uy;
      if (along <= 0) continue;
      const across = Math.abs(dx * uy - dy * ux);
      if (across > along * 1.5) continue;
      const score = along + across * 2;
      if (score < bestScore) {
        bestScore = score;
        best = b;
      }
    }
    if (!best) return;
    // Arrows always bring the box into view, even just after a click.
    clickedAt.current = 0;
    onSelect(best.index);
  };

  // Names the box drawn from another's handle: it goes under that box.
  const add = (name: string) => {
    const drawn = adding;
    setAdding(null);
    if (!drawn || !name.trim()) return;
    const path = onAddSection(drawn.parent, name.trim());
    if (path) {
      placeNew.current = { path, at: drawn.at };
    }
  };

  const v = view ?? { x: 0, y: 0, z: 1 };
  /** A soft S from a box's side to a point, as the map's lines run; `inset` stops short of it. */
  const curveTo = (p: Box, to: Pos, inset: number) => {
    // Mostly below or above: from the box's bottom or top, as a child's line runs.
    if (Math.abs(to.y - p.y) > Math.abs(to.x - p.x)) {
      const dir = to.y >= p.y ? 1 : -1;
      const y1 = p.y + (dir * p.h) / 2;
      // The name field is about 36px tall on screen: stop at its near edge.
      const y2 = to.y - dir * (inset ? 16 / (view?.z ?? 1) : 0);
      const mid = (y1 + y2) / 2;
      return `M ${String(p.x)} ${String(y1)} C ${String(p.x)} ${String(mid)}, ${String(to.x)} ${String(mid)}, ${String(to.x)} ${String(y2)}`;
    }
    const side = to.x >= p.x ? 1 : -1;
    const x1 = p.x + (side * p.w) / 2;
    const x2 = to.x - side * inset;
    const mid = (x1 + x2) / 2;
    return `M ${String(x1)} ${String(p.y)} C ${String(mid)} ${String(p.y)}, ${String(mid)} ${String(to.y)}, ${String(x2)} ${String(to.y)}`;
  };
  /** The thread named by the line under the pointer, and where, in the map's own pixels. */
  const [lineTip, setLineTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const tipAt = (e: React.PointerEvent, text: string) => {
    const r = host.current?.getBoundingClientRect();
    if (r) setLineTip({ text, x: e.clientX - r.left, y: e.clientY - r.top });
  };
  /** A thread's line from a decision's own section to its choices: hovered, it names the thread at once; clicked, opens it. */
  const threadHit = (b: Box, p: Box, d: string) => {
    // A choice hanging straight off its decision's own section: that line is the thread's.
    const t = b.kind === "option" && p.kind === "section" ? b.thread : undefined;
    if (!t) return [];
    return [
      <path
        key={`hit:${b.id}`}
        className="map-edge-hit"
        d={d}
        onPointerEnter={(e) => {
          tipAt(e, `from ${t.title}`);
        }}
        onPointerMove={(e) => {
          tipAt(e, `from ${t.title}`);
        }}
        onPointerLeave={() => {
          setLineTip(null);
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          clickedAt.current = Date.now();
          const own = t.path
            ? tree.sections.find((x) => samePath(x.path, t.path ?? []))?.index
            : undefined;
          if (own !== undefined) onSelect(own);
          window.dispatchEvent(new CustomEvent("anur:open-thread", { detail: { thread: t.id } }));
        }}
      ></path>,
    ];
  };
  // The dragged box and all under it, drawn above the rest, lines too, until dropped.
  const lifted = new Set<string>();
  if (drag)
    for (const b of boxes)
      for (let at: Box | undefined = b; at; at = at.parent ? byId.get(at.parent) : undefined)
        if (at.id === drag.id) {
          lifted.add(b.id);
          break;
        }
  /** A line from parent to child: sideways, as the mind map branches; a soft S
   * from the parent's bottom to the child's top when one sits above or below. */
  const pathOf = (p: Shape, b: Shape, fan = false) => {
    const beside = Math.abs(b.x - p.x) > (b.w + p.w) / 2;
    const below = !beside && b.y - b.h / 2 >= p.y + p.h / 2;
    const above = !beside && b.y + b.h / 2 <= p.y - p.h / 2;
    if (below || above) {
      const dir = below ? 1 : -1;
      const y1 = p.y + (dir * p.h) / 2;
      const y2 = b.y - (dir * b.h) / 2;
      const mid = (y1 + y2) / 2;
      return `M ${String(p.x)} ${String(y1)} C ${String(p.x)} ${String(mid)}, ${String(b.x)} ${String(mid)}, ${String(b.x)} ${String(y2)}`;
    }
    return sideways(p, b, fan);
  };
  /** A box with a fold circle on the side `to` is on: its lines part at the circle. */
  const fans = (p: Box, to: Shape) => !!p.branch && p.side !== 0 && (to.x - p.x) * p.side > 0;
  // A section being dragged: its own branch, marked while its copy is out, and
  // the box it would land under.
  const carried = carry ? byId.get(carry.id) : undefined;
  // Several dragged together stay put, faded, while one copy follows; one box moves itself.
  const source = carry && carry.ids.length > 1 ? branches(boxes, carry.ids) : new Set<string>();
  const landing = carry?.landing ?? null;
  const landOn = landing ? byId.get(landing.parent) : undefined;
  /** A section's line in from its parent: in its branch's color when it has one (36.3). */
  const edgeLine = (b: Box, d: string, key = b.id) => {
    const c = tints.get(b.id);
    // Presenting: a line out of the step's boxes fades with them.
    const dim = step && !step.shown.has(b.id) ? " dimmed" : "";
    return c
      ? line(key, `map-edge tinted${dim}`, d, undefined, tintStyle(c) as CSSProperties)
      : line(key, `map-edge${dim}`, d);
  };
  const edgeOf = (b: Box) => {
    const p = b.parent ? byId.get(b.parent) : undefined;
    if (!p) return [];
    let d = pathOf(p, b, fans(p, b));
    // A label's line runs on under its words to its own circle, so the room either side of them is one line.
    if (b.kind === "thread" && Math.abs(b.x - p.x) > (b.w + p.w) / 2) {
      const side = b.x >= p.x ? 1 : -1;
      d += ` L ${String(b.x + (side * b.w) / 2)} ${String(lineY(b))}`;
    }
    return [
      ...(b.kind === "section" ? edgeLine(b, d) : line(b.id, "map-edge thread", d)),
      ...threadHit(b, p, d),
    ];
  };
  const edges = [
    ...boxes.filter((b) => !lifted.has(b.id)).flatMap(edgeOf),
    // A folded branch's count ends a short line from its box, so it reads as that box's.
    ...boxes
      .filter((b) => b.branch?.folded && b.side !== 0 && !lifted.has(b.id))
      .flatMap((b) => {
        const x = b.x + (b.side * b.w) / 2;
        const y = lineY(b);
        return edgeLine(
          b,
          `M ${String(x)} ${String(y)} L ${String(x + b.side * FOLD_AT)} ${String(y)}`,
          `folded:${b.id}`,
        );
      }),
  ];
  const liftedEdges = [
    // The dragged box keeps its line in from its box, until a joining line shows where it would go.
    ...boxes.filter((b) => lifted.has(b.id) && (b.id !== drag?.id || !landing)).flatMap(edgeOf),
    ...(landing && landOn
      ? line(
          "joining",
          "map-edge joining",
          pathOf(landOn, landing.mark, fans(landOn, landing.mark)),
        )
      : []),
  ];

  /** A choice, an edit or a chat's label picked: it alone shows as picked, not the section picked before it. */
  const otherPicked =
    optPick !== null ||
    (focusBox !== null && laid.some((b) => b.id === focusBox && b.kind !== "section"));
  /** Whether a section box shows as picked: one map, one thing picked at a time. */
  const shownPicked = (b: Box) =>
    group.size > 1 ? group.has(b.id) : b.index === selected && !unpicked && !otherPicked;
  // View (map-filter.ts): what this person asked to see; the rest fades, nothing moves.
  const tasksOnMap = laid.filter((b) => b.kind === "section" && !!b.marks?.status);
  // View's list: every task, or those the filter shows; each row is its box, in the page's order.
  const taskRows: TaskRow[] = tasksOnMap
    // With no filter, the ones still open: a done or cancelled task shows once its status is picked.
    .filter((b) =>
      filtering(filter)
        ? shownBy(filter, b.marks)
        : b.marks?.status !== "done" && b.marks?.status !== "cancelled",
    )
    .sort((a, b) => a.index - b.index)
    .map((b) => {
      const path = tree.sections[b.index]?.path ?? [];
      return {
        id: b.id,
        name: path.at(-1) ?? b.heading,
        // The first-level box it sits in: the second name on its path, unless that is itself.
        branch: path.length > 2 ? (path[1] ?? "") : "",
        marks: b.marks ?? {},
        picked: shownPicked(b),
        run:
          b.run && runMark(b.run) ? (
            <RunMark
              state={b.run.purpose === "check" && b.run.issues > 0 ? "needs" : b.run.state}
              title={runSays(b.run)}
              onOpen={() => {
                const t = b.run?.thread.id;
                if (t)
                  window.dispatchEvent(
                    new CustomEvent("anur:open-thread", { detail: { thread: t } }),
                  );
              }}
            />
          ) : null,
      };
    });
  /** The task whose row in View's list the pointer is on: its box is marked on the map. */
  const [listHover, setListHover] = useState<string | null>(null);
  /** Boxes a typed line could have meant, more than one: marked until the next press on the map. */
  const [asked, setAsked] = useState<ReadonlySet<string>>(() => new Set());
  // The list gone (another face shown), nothing is hovered.
  useEffect(() => {
    if (!viewSlot) setListHover(null);
  }, [viewSlot]);
  /** A task picked from View's list: as a click on its box picks it, its bar showing on the box. */
  const pickFromList = (b: Box) => {
    setGroup(new Set());
    setOptPick(null);
    setFocusBox(null);
    picked.current = null;
    setUnpicked(false);
    onSelect(b.index);
    setToolsOn(b.id);
    // The keys are the map's, so Tab, Return and the marks' keys act on the box just picked.
    host.current?.focus({ preventScroll: true });
    // A branch it is folded in opens, so the picked box is there to see.
    const shut: string[] = [];
    for (let at = tree.sections[b.index]?.parent ?? null; at !== null;) {
      const id = idOf(at);
      if (folded.has(id)) shut.push(id);
      at = tree.sections[at]?.parent ?? null;
    }
    if (shut.length) fold(new Set([...folded].filter((id) => !shut.includes(id))));
    // The camera goes to it (layout/map-camera.ts), as it does to a box named by voice: flown to
    // and readable, or left where it is when it is already in sight. Not the selection's own pan,
    // which only edges a box into the frame: the pick counts as a click, so that pan stays out.
    clickedAt.current = Date.now();
    const show = () => {
      camera().resume();
      camera().focus([b.id]);
    };
    // A branch just opened is laid out by the next draw.
    if (shut.length) requestAnimationFrame(() => requestAnimationFrame(show));
    else show();
  };
  // A box the filter doesn't ask for; with a mark picked, ideas and chats' labels too,
  // so only the tasks asked for stand.
  const fades = (b: Box) =>
    b.kind === "section"
      ? filtering(filter) && b.side !== 0 && !shownBy(filter, b.marks)
      : filtering(filter);
  /** The boxes Style styles: those picked together, else the picked one; never the title. */
  const styled = laid.filter(
    (b) => b.kind === "section" && b.side !== 0 && !b.id.startsWith("new:") && shownPicked(b),
  );

  // The map's own actions, for a typed line or an agent (layout/actions.ts): each does what its
  // button or key does, through the same handlers. Kept fresh every draw, provided once.
  /** An idea offered on the map and not yet kept or dropped: an action can name it too. */
  const isIdea = (b: Box) => b.kind === "option" && !!b.thread && !!b.option && !b.notPicked;
  const boxOf = (id: string) =>
    laid.find((x) => x.id === id && (x.kind === "section" || isIdea(x)));
  const namesOf = (bs: readonly Box[]) =>
    bs.length === 1 ? (bs[0]?.heading ?? "") : `${String(bs.length)} boxes`;
  const onBoxes = (
    call: ActionCall,
    act: (bs: Box[]) => ActionResult | undefined,
    ideasToo = false,
  ): ActionResult | undefined => {
    const bs = (call.targets ?? []).flatMap((id) => boxOf(id) ?? []);
    if (!bs.length) return { ok: false, why: "That box isn't on this map." };
    if (!writable) return { ok: false, why: "This doc can't be changed here." };
    // An offered idea is kept, dropped, picked or gone deeper on; the rest need a box of the doc.
    const idea = bs.find(isIdea);
    if (idea && !ideasToo)
      return { ok: false, why: `“${idea.heading}” is an idea not kept yet: keep it first.` };
    return act(bs);
  };
  /** A delete that takes a lot with it, asked for once: asked again in time, it goes. */
  const bigDelete = useRef<{ key: string; until: number } | null>(null);
  /** Whether a box sits anywhere under another. */
  const isUnder = (b: Box, top: string) => {
    for (let at = b.parent; at; at = laid.find((x) => x.id === at)?.parent ?? null)
      if (at === top) return true;
    return false;
  };
  /** The Execute last asked for by name, to tell one request for several from separate requests. */
  const lastExecute = useRef<{ at: number; path: string[]; since: string } | null>(null);
  const runBoxes = (call: ActionCall, run: NameCommand): ActionResult | undefined =>
    onBoxes(call, (asked) => {
      const adds = call.text?.trim() ?? "";
      // Only tasks run (38.30): a plain box is planned first.
      const bs =
        run === "build"
          ? asked.filter((b) => canExecute(tree.sections, tree.sections[b.index]?.path ?? []))
          : asked;
      if (!bs.length)
        return {
          ok: false,
          why: `${namesOf(asked)} isn't a task: plan it first, or give it a status.`,
        };
      if (run === "build") {
        // Several tasks asked for together run one after another, in the doc's order, each given
        // what the ones before it made (task-run.ts): in code, not left to how the agent asks.
        // Of several, only those still to do: "all the tasks under X" isn't the done ones again.
        const todo =
          bs.length > 1
            ? bs.filter((b) => b.marks?.status === "pending" || b.marks?.status === undefined)
            : bs;
        if (bs.length > 1 && !todo.length)
          return { ok: false, why: "None of those is waiting to be done." };
        const paths = [...todo]
          .sort((x, y) => x.index - y.index)
          .flatMap((b) => (tree.sections[b.index] ? [tree.sections[b.index]?.path ?? []] : []));
        // A box with tasks under it gives its plan's steps (38.7); a task, itself.
        const steps = paths.flatMap((p) => {
          const n = tree.sections.find((x) => samePath(x.path, p));
          return n && tasksUnder(tree.sections, n).length > 0
            ? next.plan(textNow.current(), tree, p).map((s) => ({
                path: s.path,
                waits: s.waits,
                ...(s.lane ? { lane: s.lane } : {}),
              }))
            : [{ path: p }];
        });
        const last = lastExecute.current;
        // The one asked for just before, if this comes right after it.
        const before = last && Date.now() - last.at < EXECUTE_TOGETHER_MS ? last : null;
        const first = paths[0];
        if (!first) return { ok: false, why: "That box isn't on this map." };
        lastExecute.current = { at: Date.now(), path: first, since: new Date().toISOString() };
        if (paths.length > 1 || before) {
          // Asked for right after another, as an agent does for "all of these": it waits its
          // turn, in the plan running the one before, else a plan of its own beside the doc's
          // others (Design - Several Plans).
          const run = executeAfter(plans.get(), steps, {
            id: plans.newId(),
            doc: docPath,
            before: before ? { path: before.path, since: before.since } : null,
          });
          if (!run) return { ok: false, why: "Those tasks run in a plan already." };
          plans.set(withPlan(plans.get(), run));
          return {
            ok: true,
            says:
              paths.length > 1
                ? `Running ${String(paths.length)} tasks in order, starting with ${first.at(-1) ?? ""}`
                : `${first.at(-1) ?? ""} runs after the one before it`,
          };
        }
      }
      // One chat a box: several at once would be several agents working unasked.
      const b = bs[0];
      if (!b || bs.length > 1) return { ok: false, why: `${ACTION_NAME[run]} takes one box.` };
      pickFromList(b);
      // What the person added ("only as a draft") goes to the run as theirs, as a note typed after it does.
      runOn(tree.sections[b.index], run, adds);
      return {
        ok: true,
        says:
          run === "build"
            ? `Started ${b.heading}${adds ? ` (${adds})` : ""}`
            : `${ACTION_NAME[run]}: ${b.heading}${adds ? ` (${adds})` : ""}`,
      };
    });
  const setOn = (call: ActionCall, patch: MarkPatch, says: string) =>
    onBoxes(call, (bs) => {
      setMarksOn(
        bs.filter((b) => b.side !== 0).map((b) => b.id),
        patch,
      );
      return { ok: true, says: `${namesOf(bs)}: ${says}` };
    });
  // The camera (layout/map-camera.ts): go to boxes when asked, flying there, and step the zoom.
  // The person's own pan or zoom stops a flight and keeps the camera theirs until something new is asked for.
  const flying = useRef(0);
  const flyTo = (to: View) => {
    const el = host.current;
    const from = viewNow.current;
    if (!el || !from) return;
    const size = { w: el.clientWidth, h: el.clientHeight };
    const mine = ++flying.current;
    // Held there: a refit as chats load would take it away again, and no rule slides it back.
    userMoved.current = true;
    ownMoveUntil.current = Date.now() + 1200;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setView(to);
      return;
    }
    const path = flight(from, to, size);
    const began = performance.now();
    const step = (t: number) => {
      if (mine !== flying.current) return;
      const p = Math.min(1, (t - began) / path.ms);
      setView(path.at(p));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const focusOn = (ids: readonly string[], go = false, tone: CameraTone = "shown") => {
    const el = host.current;
    const from = viewNow.current;
    if (!el || !from || (followOff.current && !go)) return;
    // Flown to or already in sight, the boxes asked for are marked for a moment.
    setShownBoxes({ ids: new Set(ids), tone });
    window.clearTimeout(shownTimer.current);
    shownTimer.current = window.setTimeout(() => {
      setShownBoxes(null);
    }, SHOWN_MS);
    // A box is shown with what sits directly under it.
    const shown = laid.filter(
      (b) =>
        ids.includes(b.id) || (b.parent !== null && ids.includes(b.parent) && b.kind === "section"),
    );
    const to = focusView(shown, { w: el.clientWidth, h: el.clientHeight }, from, go);
    if (to) flyTo(to);
  };
  const focusNow = useRef(focusOn);
  focusNow.current = focusOn;
  /** A task's box asked for from outside the map, as a plan's notification does (38.24): picked. */
  const showBox = (doc: string, path: readonly string[]) => {
    // Only the map in front, on that doc: each open doc keeps a map mounted behind.
    if (doc !== docPath || !shown) return;
    const at = tree.sections.find((x) => samePath(x.path, path));
    const b = at ? laid.find((x) => x.kind === "section" && x.index === at.index) : undefined;
    if (b) pickFromList(b);
  };
  const showBoxNow = useRef(showBox);
  showBoxNow.current = showBox;
  useEffect(() => {
    const on = (e: Event) => {
      const { doc, path } = (e as CustomEvent<{ doc: string; path: string[] }>).detail;
      showBoxNow.current(doc, path);
    };
    window.addEventListener("anur:show-box", on);
    return () => {
      window.removeEventListener("anur:show-box", on);
    };
  }, []);
  // Voice mode: an idea or task its chat proposes, for any box, is gone to as its other work is.
  const ideasBefore = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ideas = laid.filter(isIdea).map((b) => ({ id: b.id, thread: b.thread?.id ?? "" }));
    if (!ideasBefore.current) {
      ideasBefore.current = new Set(ideas.map((i) => i.id));
      return;
    }
    const fresh = newFromVoiceChat(ideas, voiceChat(), ideasBefore.current);
    if (fresh.length) focusNow.current(fresh);
  }, [laid]);
  const actsNow = useRef<Record<string, (c: ActionCall) => ActionResult | undefined>>({});
  actsNow.current = {
    "map.fit": () => {
      userMoved.current = false;
      fitAll.current = true;
      setView(null);
      return undefined;
    },
    "map.tidy": () => {
      sidesKept.current = new Map();
      setTidied((n) => n + 1);
      moveBoxes(Object.fromEntries(Object.keys(moved).map((id) => [id, null])), false, true);
      return undefined;
    },
    // Told to (not pressed): the map is fitted after, as nobody's hand is on it to bring it back.
    "map.fold-all": () => {
      fold(new Set(firstLevel));
      userMoved.current = false;
      fitAll.current = true;
      setView(null);
      return undefined;
    },
    "map.open-all": () => {
      fold(new Set());
      userMoved.current = false;
      fitAll.current = true;
      setView(null);
      return undefined;
    },
    "filter.status": ({ value }) => {
      setFilter({ ...filter, status: value ? [value] : [] });
      setPanelFace("view");
      return { ok: true, says: `Showing ${value?.replace("_", " ") ?? ""} tasks` };
    },
    "filter.priority": ({ value }) => {
      setFilter({ ...filter, priority: value ? [value] : [] });
      setPanelFace("view");
      return { ok: true, says: `Showing ${value?.replace("-", " ") ?? ""} priority tasks` };
    },
    "filter.owner": ({ text }) => {
      const one = personSaid(text ?? "", people);
      if (!one || one === "nobody") return { ok: false, why: whoseSays(people) };
      setFilter({ ...filter, owner: [personKey(one)] });
      setPanelFace("view");
      return { ok: true, says: one.me ? "Showing your tasks" : `Showing ${one.name}'s tasks` };
    },
    "box.owner": (call) =>
      onBoxes(call, (bs) => {
        const one = personSaid(call.text ?? "", people);
        if (!one) return { ok: false, why: whoseSays(people) };
        const ids = bs.filter((b) => b.side !== 0).map((b) => b.id);
        setMarksOn(ids, { owner: one === "nobody" ? null : personKey(one) });
        return {
          ok: true,
          says:
            one === "nobody"
              ? `${namesOf(bs)}: no owner`
              : `${namesOf(bs)} is ${one.me ? "yours" : `${one.name}'s`}`,
        };
      }),
    "filter.clear": () => {
      setFilter(NO_FILTER);
      return undefined;
    },
    "box.pick": (call) => {
      const b = (call.targets ?? []).flatMap((id) => boxOf(id) ?? [])[0];
      if (!b) return { ok: false, why: "That box isn't on this map." };
      if (isIdea(b)) {
        setGroup(new Set());
        setOptPick(b.id);
        setFocusBox(b.id);
      } else pickFromList(b);
      // Asked to go there: the camera goes, wherever it was.
      followOff.current = false;
      focusOn([b.id], true);
      return { ok: true, says: b.heading };
    },
    "map.zoom": ({ value }) => {
      const el = host.current;
      const from = viewNow.current;
      if (!el || !from) return { ok: false, why: "There is no map to zoom." };
      flyTo(
        zoomedView(
          from,
          { w: el.clientWidth, h: el.clientHeight },
          value === "out" ? 1 / ZOOM_STEP : ZOOM_STEP,
        ),
      );
      return { ok: true, says: value === "out" ? "Zoomed out" : "Zoomed in" };
    },
    "box.fold": (call) =>
      onBoxes(call, (bs) => {
        fold(new Set([...folded, ...bs.filter((b) => b.branch).map((b) => b.id)]));
        return { ok: true, says: `Folded ${namesOf(bs)}` };
      }),
    "box.open": (call) =>
      onBoxes(call, (bs) => {
        const ids = new Set(bs.map((b) => b.id));
        fold(new Set([...folded].filter((id) => !ids.has(id))));
        return { ok: true, says: `Opened ${namesOf(bs)}` };
      }),
    "box.deeper": (call) => {
      // On an idea still offered, deeper is its Explore.
      const idea = (call.targets ?? []).flatMap((id) => boxOf(id) ?? []).find(isIdea);
      if (!idea) return runBoxes(call, "deeper");
      mapChoice(idea, "explore");
      return { ok: true, says: `Exploring ${idea.heading}` };
    },
    "box.keep": (call) =>
      onBoxes(
        call,
        (bs) => {
          const ideas = bs.filter(isIdea);
          if (!ideas.length) return { ok: false, why: `${namesOf(bs)} is already in the doc.` };
          for (const b of ideas) mapChoice(b, "use");
          return { ok: true, says: `Kept ${namesOf(ideas)}` };
        },
        true,
      ),
    "map.undo": () => {
      undo();
      return { ok: true, says: "Undone" };
    },
    "map.redo": () => {
      redo();
      return { ok: true, says: "Redone" };
    },
    "box.check": (call) => runBoxes(call, "check"),
    "box.plan": (call) => runBoxes(call, "plan"),
    "box.execute": (call) => runBoxes(call, "build"),
    "box.runFromHere": (call) =>
      onBoxes(call, (bs) => {
        const b = bs[0];
        const s = b ? tree.sections[b.index] : undefined;
        if (!s?.marks?.status || bs.length > 1)
          return { ok: false, why: "Run from here takes one task." };
        window.dispatchEvent(
          new CustomEvent("anur:run-from-here", { detail: { index: s.index, path: s.path } }),
        );
        return { ok: true, says: `Running from ${b?.heading ?? ""}` };
      }),
    "box.status": (call) =>
      setOn(
        call,
        { status: call.value === "none" ? null : (call.value as SectionStatus) },
        call.value === "none" ? "no status" : (call.value ?? "").replace("_", " "),
      ),
    "box.priority": (call) =>
      setOn(
        call,
        { priority: call.value === "none" ? null : (call.value as NonNullable<Marks["priority"]>) },
        call.value === "none" ? "no priority" : `${(call.value ?? "").replace("-", " ")} priority`,
      ),
    "box.together": (call) =>
      setOn(
        call,
        { together: call.value === "off" ? null : "on" },
        call.value === "off" ? "one after another" : "together",
      ),
    "box.color": (call) =>
      setOn(
        call,
        { color: call.value === "none" ? null : (call.value as NonNullable<Marks["color"]>) },
        call.value === "none" ? "no color" : (call.value ?? ""),
      ),
    "box.add-under": (call) =>
      onBoxes(call, (bs) => {
        const b = bs[0];
        if (!b || !call.text) return { ok: false, why: "Add under takes one box and a name." };
        if (!onAddSection(b.index, call.text)) return { ok: false, why: "It couldn't be added." };
        if (folded.has(b.id)) fold(new Set([...folded].filter((id) => id !== b.id)));
        return { ok: true, says: `Added ${call.text} under ${b.heading}` };
      }),
    "box.add-below": (call) =>
      onBoxes(call, (bs) => {
        const b = bs[0];
        const up = b ? tree.sections[b.index]?.parent : undefined;
        if (!b || !call.text || up === null || up === undefined)
          return { ok: false, why: "Add below takes one box, not the title, and a name." };
        if (!onAddSection(up, call.text, { sibling: b.index, before: false }))
          return { ok: false, why: "It couldn't be added." };
        return { ok: true, says: `Added ${call.text} below ${b.heading}` };
      }),
    "box.rename": (call) =>
      onBoxes(call, (bs) => {
        const b = bs[0];
        if (!b || bs.length > 1 || !call.text)
          return { ok: false, why: "Rename takes one box and a name." };
        onRename(b.index, call.text);
        return { ok: true, says: `${b.heading} is now ${call.text}` };
      }),
    // Told in words, a box is never deleted: it is picked, and the person presses Delete.
    // Asked for by name, it goes: ⌘Z, or "undo", brings it back.
    "box.delete": (call) =>
      onBoxes(
        call,
        (bs) => {
          // The title is the doc itself: not removed by a word.
          if (bs.some((b) => b.side === 0)) return { ok: false, why: "The map's title stays." };
          // A lot goes with it: asked once more first. What is said or heard wrong shouldn't take
          // a branch with it; a second asking within the half minute is the yes.
          const ids = bs.map((b) => b.id);
          const under = laid.filter(
            (x) => x.kind === "section" && !ids.includes(x.id) && ids.some((id) => isUnder(x, id)),
          ).length;
          const key = [...ids].sort().join("|");
          const asked = bigDelete.current;
          if (under >= BIG_DELETE && !(asked?.key === key && Date.now() < asked.until)) {
            bigDelete.current = { key, until: Date.now() + 30_000 };
            return {
              ok: false,
              why: `${namesOf(bs)} has ${String(under)} boxes under it. Say "yes, remove it" to remove them all.`,
            };
          }
          bigDelete.current = null;
          const one = bs.length === 1 ? (bs[0] ?? null) : null;
          deleteNow(one, one ? new Set() : new Set(bs.map((b) => b.id)));
          return { ok: true, says: `Removed ${namesOf(bs)}. Undo brings it back.` };
        },
        true,
      ),
  };
  // While voice mode is on, a run that ends is said aloud: each is a chat of its own, and this
  // is how word of it comes back to the one being talked to (layout/voice-runs.ts).
  const voiceSince = useRef<string | null>(null);
  // Maps kept behind stay mounted: only the one shown tells voice of plans, or news comes twice.
  const shownNow = useRef(shown);
  shownNow.current = shown;
  const runStates = useRef(new Map<string, RunNow["state"]>());
  useEffect(() => {
    const on = () => {
      voiceSince.current = new Date().toISOString();
      runStates.current = new Map();
    };
    const off = () => {
      voiceSince.current = null;
    };
    window.addEventListener("anur:voice-on", on);
    window.addEventListener("anur:voice-off", off);
    return () => {
      window.removeEventListener("anur:voice-on", on);
      window.removeEventListener("anur:voice-off", off);
    };
  }, []);
  // Tasks run in order stop at one that needs the person: said, so the rest aren't thought to be running.
  useEffect(() => {
    // Each plan by its ID: several run at once (Design - Several Plans).
    let was = new Map(plans.get().map((p) => [p.id, p]));
    return plans.subscribe(() => {
      const list = plans.get();
      for (const now of list) {
        // A step held for the person, with more behind it (38.11).
        const left = now.left.length;
        // A plan on another doc is told of, with where, by the effect below.
        if (!shownNow.current || now.doc !== docPath) continue;
        if (voiceSince.current && now.held && !was.get(now.id)?.held && left > 0)
          window.dispatchEvent(
            new CustomEvent("anur:voice-news", {
              detail: `${left === 1 ? "One more task is" : `${String(left)} more tasks are`} waiting behind it.`,
            }),
          );
      }
      was = new Map(list.map((p) => [p.id, p]));
    });
  }, [docPath]);
  // A plan on another doc (Design - Several Plans): its chats aren't this map's, so voice is
  // told from the plans' own lines when one needs the person, or is done.
  useEffect(() => {
    let was = new Map(planSays.get().map((p) => [p.id, p]));
    return planSays.subscribe(() => {
      const now = planSays.get();
      for (const p of now) {
        const before = was.get(p.id);
        if (!shownNow.current || !voiceSince.current || !before || !p.doc || p.doc === docPath)
          continue;
        const where = p.doc.split("/").at(-1)?.replace(/\.md$/i, "") ?? p.doc;
        const line =
          p.needsYou && !before.needsYou
            ? `${p.step?.at(-1) ?? p.name} needs you, in ${where}.`
            : p.ended && !before.ended
              ? `${p.name} is done, in ${where}.`
              : null;
        if (line) window.dispatchEvent(new CustomEvent("anur:voice-news", { detail: line }));
      }
      was = new Map(now.map((p) => [p.id, p]));
    });
  }, [docPath]);
  useEffect(() => {
    if (!voiceSince.current) return;
    for (const line of runNews(runStates.current, runsSince(threads, voiceSince.current)))
      window.dispatchEvent(new CustomEvent("anur:voice-news", { detail: line }));
  }, [threads]);
  const seenBoxes = useRef<Seen>({ boxes: [], picked: [] });
  seenBoxes.current = {
    boxes: laid
      .filter((b) => b.kind === "section" || isIdea(b))
      .map((b) => ({
        id: b.id,
        name: b.heading,
        parent: b.parent,
        status: b.marks?.status,
        priority: b.marks?.priority,
        ...(isIdea(b) ? { offered: true as const } : {}),
      })),
    picked: laid.filter((b) => b.kind === "section" && shownPicked(b)).map((b) => b.id),
  };
  const pageNow = useRef(page);
  pageNow.current = page;
  const boxPathNow = useRef<(id: string) => string[] | null>(() => null);
  boxPathNow.current = (id) => {
    const b = boxOf(id);
    return b?.kind === "section" ? (tree.sections[b.index]?.path ?? null) : null;
  };
  useEffect(() => {
    const off = provideActions(
      Object.fromEntries(
        Object.keys(actsNow.current).map((id) => [id, (c: ActionCall) => actsNow.current[id]?.(c)]),
      ),
    );
    provideSeen(() => seenBoxes.current);
    // A box named for a plan's action: its heading path, for the plan it names (Design - Several Plans).
    const offPath = provideBoxPath((id) => boxPathNow.current(id));
    provideOneStep((run) => {
      asOneStep(pageNow.current(), run);
    });
    provideCamera({
      focus: (ids, go, tone) => {
        focusNow.current(ids, go, tone);
      },
      resume: () => {
        followOff.current = false;
      },
    });
    // An action that didn't happen says why in the map's own note; one that did shows on the map
    // itself. Boxes asked about are marked till the next press.
    const said = (e: Event) => {
      const d = (e as CustomEvent<{ says: string; ok: boolean; ask?: string[] }>).detail;
      // While voice mode answers, its bar says this: the note would say it twice.
      if (!d.ok && !voiceAnswering()) setNote(d.says);
      setAsked(new Set(d.ask ?? []));
    };
    window.addEventListener("anur:action-said", said);
    return () => {
      offPath();
      off();
      provideSeen(null);
      provideOneStep(null);
      provideCamera(null);
      window.removeEventListener("anur:action-said", said);
    };
  }, []);

  return (
    <div
      ref={host}
      className={`map${spacePan ? " space-pan" : ""}${step ? " presenting" : ""}`}
      data-style={hand ? "hand" : "clean"}
      data-shape="pills"
      style={dotsAt(v)}
      tabIndex={0}
      role="application"
      aria-label="Map of the doc's sections"
      onPointerDownCapture={acted}
      onPointerUpCapture={acted}
      onKeyDownCapture={acted}
      onClickCapture={keysBackToMap}
      onPointerDown={(e) => {
        setOptPick(null);
        if (asked.size) setAsked(new Set());
        onBackgroundDown(e);
      }}
      onContextMenu={(e) => {
        // The map's own menus, never the browser's, on the web as on the Mac.
        e.preventDefault();
        if (onCanvas(e.target, e.currentTarget) && onMenu) menuOr(onMenu);
      }}
      onPointerOver={onHover}
      onPointerEnter={() => {
        pointerIn.current = true;
      }}
      onPointerLeave={() => {
        pointerIn.current = false;
        foldNear(undefined);
        if (editingNow.current || peekHeld.current) return;
        peekWant.current = null;
        window.clearTimeout(peekTimer.current);
        setPeek(null);
      }}
      onKeyDown={onKey}
    >
      <div
        className="map-world"
        style={{
          transform: `translate(${String(v.x)}px, ${String(v.y)}px) scale(${String(v.z)})`,
          // Following a Keep, the view glides, so the eye goes with it.
          ...(gliding ? { transition: "transform 450ms ease" } : {}),
          // Unseen until framed, so boxes never jump from the corner as a map opens.
          visibility: view ? "visible" : "hidden",
        }}
      >
        {liftedEdges.length ? <svg className="map-edges lifted">{liftedEdges}</svg> : null}
        {landing ? (
          <div
            className={`map-landing${landing.mark.slot ? " slot" : ""}`}
            aria-hidden="true"
            style={{
              left: landing.mark.x - landing.mark.w / 2,
              top: landing.mark.y - landing.mark.h / 2,
              width: landing.mark.w,
              height: landing.mark.h,
            }}
          />
        ) : null}
        {carry && carried && carry.ids.length > 1 ? (
          <div
            className={`map-box carried${carried.textual ? " textual" : ""}${landing ? " landing" : ""}`}
            aria-hidden="true"
            style={{
              left: carry.x - carried.w / 2,
              top: carry.y,
              width: carried.w,
              transform: "translateY(-50%)",
            }}
          >
            <span className="map-box-name">{carried.heading}</span>
            {/* Several move together: how many. */}
            {carry.ids.length > 1 ? (
              <span className="map-carried-count">{carry.ids.length}</span>
            ) : null}
          </div>
        ) : null}
        {marquee ? (
          <div
            className="map-marquee"
            aria-hidden="true"
            style={{
              left: Math.min(marquee.x0, marquee.x1),
              top: Math.min(marquee.y0, marquee.y1),
              width: Math.abs(marquee.x1 - marquee.x0),
              height: Math.abs(marquee.y1 - marquee.y0),
            }}
          />
        ) : null}
        <svg className="map-edges">
          {edges}
          {/* A new section on its way: the same soft line as the rest, dashed until it's named. */}
          {linking
            ? (() => {
                const a = byId.get(linking.from);
                return a ? (
                  <path className="map-edge thread" d={curveTo(a, linking.to, 0)} />
                ) : null;
              })()
            : null}
          {adding
            ? (() => {
                const a = boxes.find((x) => x.kind === "section" && x.index === adding.parent);
                // To the near edge of the name field, which is 200px wide on screen.
                return a ? (
                  <path
                    className="map-edge thread"
                    d={curveTo(a, adding.at, 100 / (view?.z ?? 1))}
                  />
                ) : null;
              })()
            : null}
        </svg>
        {boxes.map((b) =>
          b.fold ? (
            <button
              key={b.id}
              type="button"
              className={`${b.closed ? "map-closed" : "map-fold"}${b.fold.open ? " open" : ""}`}
              title={
                b.closed
                  ? b.fold.open
                    ? "Hide the done and cancelled here again"
                    : "Done and cancelled, hidden in View: show them here"
                  : b.fold.items?.length
                    ? undefined
                    : b.fold.open
                      ? "Fold the options not picked"
                      : "The options not picked: open to explore one or switch to it"
              }
              // What's folded, and why, on hover (31.2).
              data-peek={b.kind === "option" && b.fold.items?.length ? b.id : undefined}
              style={{ left: b.x - b.w / 2, top: b.y, width: b.w, transform: "translateY(-50%)" }}
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onClick={() => {
                // Opening a fold is the person's click, not new work: the map holds still.
                clickedAt.current = Date.now();
                const key = b.id;
                setUnfolded((u) => {
                  const next = new Set(u);
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  return next;
                });
              }}
            >
              {b.heading}{" "}
              <span className={`map-chevron side${b.fold.open ? " open" : ""}`}>
                <ChevronDownIcon />
              </span>
            </button>
          ) : (b.kind === "option" || b.kind === "edit") && b.option ? (
            <div
              key={b.id}
              role="button"
              tabIndex={-1}
              className={
                (b.kind === "edit"
                  ? // A proposed edit is drawn as a fix: a change to text that's there.
                    b.fix || b.change
                    ? "map-option edit fix"
                    : "map-option edit"
                  : b.notPicked
                    ? "map-option not-picked"
                    : b.exploring
                      ? "map-option explored exploring"
                      : b.explored
                        ? "map-option explored"
                        : "map-option") +
                (b.textual ? " textual" : "") +
                (b.pill ? " pill" : "") +
                (b.side === -1 ? " left" : "") +
                (barBeside(b) ? " beside" : "") +
                (focusBox === b.id || optPick === b.id ? " selected" : "") +
                (group.size > 1 && group.has(b.id) ? " selected grouped" : "") +
                (boxMenu?.option === b.id ? " menu-open" : "") +
                (fades(b) ? " filtered-out" : "") +
                (find ? " find-dim" : "")
              }
              // No browser tooltip: its card says what it is, as a box's does.
              data-peek={b.id}
              style={{ left: b.x - b.w / 2, top: b.y, width: b.w, transform: "translateY(-50%)" }}
              onPointerDown={(e) => {
                onBoxDown(e, b);
              }}
              onContextMenu={(e) => {
                onItemMenu(e, b);
              }}
            >
              {hand ? (
                <BoxSketch
                  id={b.id}
                  w={b.w}
                  h={b.h}
                  dashed={b.kind === "edit" || !!b.textual || !!b.pill}
                  underline={!!b.textual}
                />
              ) : null}
              {/* `/` on this option: Deeper explores it in its own chat, its ideas faint under it. */}
              {boxMenu?.option === b.id ? (
                <MapPopover
                  place={placeOf(b, 230)}
                  kind="map-run-offer"
                  role="listbox"
                  label="Commands"
                >
                  <span className="map-run-offer-typed">/{boxMenu.typed}</span>
                  <button
                    type="button"
                    role="option"
                    aria-selected
                    className="map-run-offer-item on"
                    tabIndex={-1}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setBoxMenu(null);
                      mapChoice(b, "explore");
                      host.current?.focus();
                    }}
                  >
                    <span>{COMMAND.deeper.name}</span>
                    <span className="map-run-offer-detail">Break this idea down</span>
                  </button>
                </MapPopover>
              ) : null}
              <div className="map-box-head">
                {b.exploring ? (
                  <span className="map-option-spin" role="status" aria-label="Exploring" />
                ) : null}
                {b.fix ? (
                  // A check's fix (31.9): the words it replaces struck, then the new ones, then its source.
                  <>
                    <span className="map-box-name">
                      {b.fix.was ? <s className="map-fix-was">{b.fix.was}</s> : null}
                      {b.fix.now}
                    </span>
                    {b.fix.source ? (
                      <span className="map-fix-source">{sourceLabel(b.fix.source)}</span>
                    ) : null}
                  </>
                ) : b.change ? (
                  // A proposed edit: what it replaces struck, then what it puts in.
                  <span className="map-box-name">
                    {b.change.was ? <s className="map-fix-was">{b.change.was}</s> : null}
                    {b.change.now || (b.change.was ? "" : "No change")}
                  </span>
                ) : (
                  <span className="map-box-name">{b.option.title}</span>
                )}
              </div>
              {b.sub && !b.textual && !b.pill ? <div className="map-box-sub">{b.sub}</div> : null}
              {/* Keep · Drop on a check's fix (31.9): that one change used, or set aside. */}
              {b.fix && writable && b.thread
                ? (() => {
                    const fix = b.fix;
                    const thread = b.thread.id;
                    const path = tree.sections[b.index]?.path;
                    const send = (name: "anur:use-hunk" | "anur:drop-hunk") => {
                      if (path)
                        window.dispatchEvent(
                          new CustomEvent(name, { detail: { thread, path, hunk: fix.hunk } }),
                        );
                    };
                    return (
                      <MapActs
                        place={placeOf(b, 60, actsWidth(["Keep", "Drop"]))}
                        acts={[
                          {
                            label: "Keep",
                            primary: true,
                            run: () => {
                              send("anur:use-hunk");
                            },
                          },
                          {
                            label: "Drop",
                            run: () => {
                              send("anur:drop-hunk");
                            },
                          },
                        ]}
                      />
                    );
                  })()
                : null}
              {/* Keep · Drop on a proposed edit, as on a fix: it goes in, or is set aside (⌘Z brings it back). */}
              {b.kind === "edit" && !b.fix && writable && b.thread
                ? (() => {
                    const thread = b.thread.id;
                    const path = tree.sections[b.index]?.path;
                    return (
                      <MapActs
                        place={placeOf(b, 60, actsWidth(["Keep", "Drop"]))}
                        acts={[
                          {
                            label: "Keep",
                            primary: true,
                            run: () => {
                              if (path)
                                window.dispatchEvent(
                                  new CustomEvent("anur:use-preview", { detail: { thread, path } }),
                                );
                            },
                          },
                          {
                            label: "Drop",
                            run: () => {
                              deleteNow(b);
                            },
                          },
                        ]}
                      />
                    );
                  })()
                : null}
              {/* Keep · Drop on the choice itself (31.1): the one gesture for anything faint. */}
              {(() => {
                const acts = b.kind === "option" && writable && b.thread ? choiceActs(b) : null;
                return acts ? (
                  <MapActs
                    // Beside it when its own buttons fit there, not a wider menu's room.
                    place={placeOf(b, 60, actsWidth([acts.keep, ...(acts.drop ? ["Drop"] : [])]))}
                    acts={[
                      {
                        label: acts.keep,
                        primary: true,
                        run: () => {
                          mapChoice(b, "use");
                        },
                      },
                      ...(acts.drop
                        ? [
                            {
                              label: "Drop",
                              run: () => {
                                mapChoice(b, "skip");
                              },
                            },
                          ]
                        : []),
                    ]}
                  />
                ) : null;
              })()}
            </div>
          ) : b.kind === "link" && b.link ? (
            <button
              key={b.id}
              type="button"
              className={`map-linkbox${b.link.doc ? "" : " broken"}`}
              style={{ left: b.x - b.w / 2, top: b.y - b.h / 2, width: b.w, height: b.h }}
              title={
                b.link.doc
                  ? `Opens ${b.link.doc}${b.link.heading ? ` at ${b.link.heading.split("#").join(" › ")}` : ""}`
                  : "No doc by that name in the folder"
              }
              onPointerDown={(e) => {
                onBoxDown(e, b);
              }}
            >
              {hand ? <BoxSketch id={b.id} w={b.w} h={b.h} dashed={false} /> : null}
              <span className="truncate">→ {b.heading}</span>
            </button>
          ) : b.kind === "thread" && b.thread ? (
            <button
              key={b.id}
              type="button"
              // Its − shows while it's under the pointer, as a section's does (foldNear).
              data-box={b.id}
              className={`map-thread${workingOnMap(b.thread) ? " busy" : ""}${focusBox === b.id || (group.size > 1 && group.has(b.id)) ? " selected" : ""}${fades(b) ? " filtered-out" : ""}`}
              style={{
                // Where the layout puts it, as a box is: drawn 24px toward its box (#429), it left a
                // gap before its own − once a box's − showed only on hover (Harshit, 2026-12-12).
                left: b.x - b.w / 2,
                top: b.y - b.h / 2,
                width: b.w,
                height: b.h,
              }}
              title={b.label ?? b.thread.title}
              onPointerDown={(e) => {
                onBoxDown(e, b);
              }}
            >
              {hand ? <BoxSketch id={b.id} w={b.w} h={b.h} dashed /> : null}
              {/* Working, hung off another chat: the spinner is its own, not its section's. */}
              {b.spins ? (
                <span className="map-option-spin" role="status" aria-label="Working" />
              ) : null}
              {/* The services it acted in, such as Linear or Gmail, by their marks. */}
              {servicesUsed(b.label ? [] : b.thread.items)
                .slice(0, MARKS_SHOWN)
                .map((sv) => (
                  <span key={sv.name} title={sv.name} className="map-thread-mark">
                    <ServiceIcon service={sv} />
                  </span>
                ))}
              <span className="truncate">{b.label ?? <ThreadName thread={b.thread} />}</span>
              {previewed.has(b.thread.id) ? (
                <span className="map-dot" aria-label="Has a preview" />
              ) : null}
            </button>
          ) : (
            <div
              key={b.id}
              role="button"
              tabIndex={-1}
              aria-pressed={shownPicked(b)}
              data-section={b.index}
              data-peek={`s:${String(b.index)}`}
              data-box={b.id}
              className={`map-box${b.side === 0 ? " title" : ""}${b.side === -1 ? " left" : ""}${b.textual ? " textual" : ""}${b.pill ? " pill" : ""}${renaming === b.index ? " renaming" : ""}${b.branch && b.side !== 0 ? " has-branch" : ""}${taskTools(b) ? " has-tools" : ""}${toolsAt(b) ? " tools-on" : ""}${b.leaving ? " leaving" : ""}${b.marks?.status === "done" ? " is-done" : b.marks?.status === "cancelled" ? " is-cancelled" : ""}${b.marks?.status ? ` status-${b.marks.status}` : ""}${shownPicked(b) ? " selected" : ""}${lifted.has(b.id) ? " dragging" : ""}${source.has(b.id) ? " drag-source" : ""}${openLinks === b.id || markPick?.id === b.id || issueOpen === b.id || clashAt === b.id ? " links-open" : ""}${landing?.parent === b.id ? " drop-into" : ""}${cutId === b.id ? " cut" : ""}${shownBoxes?.ids.has(b.id) ? (shownBoxes.tone === "kept" ? " kept-flash" : " camera-shown") : ""}${tints.has(b.id) ? " tinted" : ""}${lingering === b.id ? " lingering" : ""}${b.visual ? " has-picture" : ""}${dropOn === b.id ? " drop-picture" : ""}${step && !step.shown.has(b.id) ? " dimmed" : ""}${fades(b) ? " filtered-out" : ""}${listHover === b.id || asked.has(b.id) ? " list-hover" : ""}${findClass(b)}`}
              // Centred on its slot at its own height: the layout's height is an estimate.
              // While its name is typed it grows with the name, and the pill, away from its parent.
              // Its list of commands, or its bar, shows over the boxes near it.
              style={{
                ...(renaming !== b.index
                  ? { left: b.x - b.w / 2, top: b.y, width: b.w, transform: "translateY(-50%)" }
                  : b.side === -1
                    ? {
                        left: b.x + b.w / 2,
                        top: b.y,
                        width: "max-content",
                        minWidth: b.w,
                        transform: "translate(-100%, -50%)",
                      }
                    : {
                        left: b.x - b.w / 2,
                        top: b.y,
                        width: "max-content",
                        minWidth: b.w,
                        transform: "translateY(-50%)",
                      }),
                ...(tints.has(b.id) ? (tintStyle(tints.get(b.id) ?? "blue") as CSSProperties) : {}),
                ...((runOffer.length > 0 && renaming === b.index) ||
                toolsAt(b) ||
                boxMenu?.index === b.index
                  ? { zIndex: "var(--z-map-controls)" }
                  : {}),
              }}
              onPointerDown={(e) => {
                onBoxDown(e, b);
              }}
              onDoubleClick={() => {
                if (!writable) return;
                // Renaming: the card the first click opened gets out of the way.
                closeCard();
                setRenaming(b.index);
              }}
              onPointerEnter={() => {
                window.clearTimeout(lingerTimer.current);
                setLingering(b.id);
              }}
              onPointerLeave={() => {
                window.clearTimeout(lingerTimer.current);
                lingerTimer.current = window.setTimeout(() => {
                  setLingering((l) => (l === b.id ? null : l));
                }, 450);
              }}
              // Pictures dropped on a box go in it (36.4).
              onDragOver={(e) => {
                if (!writable || b.side === 0 || !e.dataTransfer.types.includes("Files")) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
                setDropOn(b.id);
              }}
              onDragLeave={() => {
                setDropOn((d) => (d === b.id ? null : d));
              }}
              onDrop={(e) => {
                setDropOn(null);
                const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
                if (!writable || b.side === 0 || !files.length) return;
                e.preventDefault();
                e.stopPropagation();
                onSelect(b.index);
                void Promise.all(
                  files.map(async (f) => ({ name: f.name, type: f.type, data: await toBase64(f) })),
                ).then((all) => putPictures(b.index, all));
              }}
              onContextMenu={(e) => {
                onItemMenu(e, b);
              }}
            >
              {hand ? (
                <BoxSketch
                  id={b.id}
                  w={b.w}
                  h={b.h}
                  dashed={b.kind === "edit"}
                  underline={!!b.textual}
                />
              ) : null}
              {/* Clicked, a task not done yet shows Done above it, as Miro shows its toolbar;
                  a box with nothing under it, on its outer side, so no neighbour is covered.
                  Execute and Fact-check are typed now, as /execute and /check (31.12). */}
              {taskTools(b) ? (
                <MapPopover
                  place={placeOf(b)}
                  kind="map-box-tools"
                  gap={30}
                  role="toolbar"
                  label="Run on this box"
                >
                  {/* Its run made something ready to go out and waits (31.6): Send, beside what it is. */}
                  {(() => {
                    const send = sendsOf(b);
                    const run = b.run?.thread;
                    return send && run ? (
                      <button
                        type="button"
                        className="map-act primary"
                        title={`Send ${send}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          clickedAt.current = Date.now();
                          setToolsOn(null);
                          noteAction(`Send ${send}`);
                          window.dispatchEvent(
                            new CustomEvent("anur:run-send", {
                              detail: { thread: run.id, what: send },
                            }),
                          );
                        }}
                      >
                        Send
                      </button>
                    ) : null;
                  })()}
                  {/* A task still open and not running: Execute, as `/execute` does, beside Done (Smart Map § Gestures). */}
                  {executes(b) ? (
                    <button
                      type="button"
                      className="map-act primary"
                      title={COMMAND.build.tip}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        clickedAt.current = Date.now();
                        setToolsOn(null);
                        noteAction(COMMAND.build.name);
                        runOn(tree.sections[b.index], "build");
                      }}
                    >
                      {COMMAND.build.name}
                    </button>
                  ) : null}
                  {/* A task not done yet: Done sets ✅, ⌘Z takes it back (31.3). */}
                  {b.marks?.status &&
                  b.marks.status !== "done" &&
                  b.marks.status !== "cancelled" ? (
                    <button
                      type="button"
                      className="map-act"
                      title="Mark it done"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        clickedAt.current = Date.now();
                        setToolsOn(null);
                        setMark(b.id, { status: "done" });
                      }}
                    >
                      Done
                    </button>
                  ) : null}
                </MapPopover>
              ) : null}
              {/* What Return will run from the line being typed, and on what: the box itself,
                  or the box above a new line holding only a command (31.5). */}
              {renaming === b.index && lineSays(b)
                ? ((says) => (
                    <span className="map-ask-hint" aria-hidden="true">
                      <kbd>↵</kbd> {COMMAND[says.run].name} on “{says.on}”{says.more}
                    </span>
                  ))(lineSays(b) ?? { run: "plan" as const, on: "", more: "" })
                : null}
              <div className="map-box-head">
                {renaming === b.index ? (
                  // The line as typed, with its command tinted where it sits: nothing typed moves.
                  <span className={`map-rename-line${runNamed && typedNow ? " has-run" : ""}`}>
                    {runNamed && typedNow
                      ? ((cut) => (
                          <span className="map-rename-tint" aria-hidden="true">
                            {typedNow.slice(0, cut.from)}
                            <span className="run">{typedNow.slice(cut.from, cut.to)}</span>
                            <span className={cut.before ? "note" : ""}>
                              {typedNow.slice(cut.to)}
                            </span>
                          </span>
                        ))(cutCommand(typedNow))
                      : null}
                    <input
                      autoComplete="off"
                      ref={nameBox}
                      className="map-rename"
                      aria-label="Section name"
                      defaultValue={typedFirst.current ?? b.heading}
                      autoFocus
                      onFocus={(e) => {
                        // Opened by typing: the caret after that key. Otherwise the whole name, to replace.
                        if (typedFirst.current === null) e.currentTarget.select();
                        else {
                          const end = e.currentTarget.value.length;
                          e.currentTarget.setSelectionRange(end, end);
                          // Opened by typing “/”: its commands list once the name has settled (31.5);
                          // set during focus itself, the re-render takes the focus away.
                          const el = e.currentTarget;
                          requestAnimationFrame(() => {
                            if (document.activeElement === el) offerRun(el, b.index);
                          });
                        }
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                      }}
                      onInput={(e) => {
                        // A command typed in full stays where it is typed, tinted: nothing moves.
                        if (!canRunNamed || b.index === 0) return;
                        const cut = cutCommand(e.currentTarget.value);
                        if (!cut.run) {
                          if (runNamed) setRunNamed(null);
                          if (typedNow) setTypedNow("");
                          offerRun(e.currentTarget, b.index);
                          return;
                        }
                        setRunNamed(cut.run);
                        setTypedNow(e.currentTarget.value);
                        closeOffer();
                      }}
                      // The caret moved into or out of a slash word.
                      onKeyUp={(e) => {
                        if (
                          e.key === "ArrowLeft" ||
                          e.key === "ArrowRight" ||
                          /^(Home|End)$/.test(e.key)
                        )
                          offerRun(e.currentTarget, b.index);
                      }}
                      onClick={(e) => {
                        offerRun(e.currentTarget, b.index);
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        // The list is open: the arrows move through it, Enter or Tab picks, Escape closes the list alone.
                        const open = runOffer.length > 0;
                        if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                          e.preventDefault();
                          const n = runOffer.length;
                          setRunPick(
                            (i) => (Math.min(i, n - 1) + (e.key === "ArrowDown" ? 1 : n - 1)) % n,
                          );
                          return;
                        }
                        // Enter runs the one picked at once; Tab, or a space once one is left,
                        // finishes its word and the typing goes on, as in the `/` list on a picked box.
                        if (
                          open &&
                          !e.shiftKey &&
                          (e.key === "Enter" ||
                            e.key === "Tab" ||
                            (e.key === " " && runOffer.length === 1))
                        ) {
                          e.preventDefault();
                          pickRun(offered, e.key === "Enter");
                          return;
                        }
                        if (open && e.key === "Escape") {
                          e.preventDefault();
                          runOfferOff.current = true;
                          closeOffer();
                          return;
                        }
                        // ⌘S or ⌘A keeps the name and opens the Status or Owner list.
                        const pickKey = e.key.toLowerCase();
                        if (
                          (e.metaKey || e.ctrlKey) &&
                          (pickKey === "s" || pickKey === "a") &&
                          !e.shiftKey &&
                          !e.altKey &&
                          marks !== null &&
                          b.index !== 0
                        ) {
                          e.preventDefault();
                          nextPick.current = {
                            kind: pickKey === "s" ? "status" : "owner",
                            until: Date.now() + 3000,
                          };
                          e.currentTarget.blur();
                          return;
                        }
                        // Enter keeps the name and nothing more; Tab keeps it and goes on to a child.
                        // With a command in the line, either names it and runs it, adding nothing.
                        if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
                          e.preventDefault();
                          if (e.key === "Tab" && !runNamed)
                            nextAdd.current = { key: "Tab", at: b.index, wait: false };
                          e.currentTarget.blur();
                          return;
                        }
                        // ⌘Z in a name not changed yet undoes on the map (a box just added
                        // goes, and ⇧⌘Z brings it back); once typed in, it undoes the typing.
                        const untouched =
                          (e.metaKey || e.ctrlKey) &&
                          e.key.toLowerCase() === "z" &&
                          !e.shiftKey &&
                          e.currentTarget.value === b.heading;
                        if (untouched) {
                          e.preventDefault();
                          cancelRename.current = true;
                          setRenaming(null);
                          setFreshIndex(null);
                          setRunNamed(null);
                          closeOffer();
                          host.current?.focus();
                          undo();
                          return;
                        }
                        // Opened by typing, the field's own undo stops short of the key that
                        // opened it; ⌘Z there takes that key back too, leaving the name as it was
                        // (a box that key made goes, as in a name not changed yet).
                        const backToKey =
                          (e.metaKey || e.ctrlKey) &&
                          e.key.toLowerCase() === "z" &&
                          !e.shiftKey &&
                          typedFirst.current !== null &&
                          e.currentTarget.value === typedFirst.current;
                        if (backToKey) {
                          e.preventDefault();
                          const fresh = freshIndex === b.index;
                          cancelRename.current = true;
                          setRenaming(null);
                          setFreshIndex(null);
                          setRunNamed(null);
                          closeOffer();
                          host.current?.focus();
                          if (fresh) undo();
                          return;
                        }
                        if (e.key === "Escape") {
                          const fresh = freshIndex === b.index;
                          cancelRename.current = true;
                          setRenaming(null);
                          setFreshIndex(null);
                          setRunNamed(null);
                          closeOffer();
                          // A section a key just made, left as it was: taken back out.
                          if (fresh) noteAction("Delete");
                          if (fresh && onDelete(b.index) === "deleted") {
                            onSelect(tree.sections[b.index]?.parent ?? 0);
                          }
                          host.current?.focus();
                        }
                      }}
                      onBlur={(e) => {
                        if (cancelRename.current) {
                          cancelRename.current = false;
                          return;
                        }
                        // The line as typed: the words before its command are the name and the words
                        // after it a note; with none before, the words after are the name. A slash
                        // word left unfinished is neither.
                        const cut =
                          canRunNamed && b.index !== 0
                            ? cutCommand(e.currentTarget.value)
                            : { before: e.currentTarget.value.trim(), after: "", run: null };
                        const typedName = cut.run
                          ? cut.before || cut.after
                          : canRunNamed && b.index !== 0
                            ? dropUnfinished(cut.before)
                            : cut.before;
                        const note = cut.run && cut.before ? cut.after : "";
                        // A line just made, holding only a command: it runs on the box above (31.5).
                        const lineRun = typedName === "" && freshIndex === b.index ? cut.run : null;
                        // On a box that has a name, a command alone runs on it as it is named.
                        const name = typedName || (cut.run ? b.heading : "");
                        if (lineRun) {
                          const only = lineRun;
                          setRenaming(null);
                          setFreshIndex(null);
                          setRunNamed(null);
                          closeOffer();
                          runFromLine(b.index, only);
                          host.current?.focus();
                          return;
                        }
                        const run = name !== "" ? cut.run : null;
                        setRenaming(null);
                        setFreshIndex(null);
                        setRunNamed(null);
                        closeOffer();
                        runOfferOff.current = false;
                        const next = nextAdd.current;
                        if (name && name !== b.heading) {
                          noteAction("Rename");
                          // `/execute` on a line just made names a task: it gets ◌ with its name, one ⌘Z.
                          const id = b.id;
                          if (run === "build" && freshIndex === b.index && !id.startsWith("new:"))
                            asOneStep(page(), () => {
                              onRename(b.index, name);
                              setMark(id, { status: "pending" });
                            });
                          else onRename(b.index, name);
                          // The next one goes in once the new name is in the doc.
                          if (next) next.wait = true;
                          // So does what its pill runs.
                          if (run)
                            runAfter.current = { at: b.index, run, note, until: Date.now() + 2000 };
                        } else if (run) {
                          runOn(tree.sections[b.index], run, note);
                        } else if (next) {
                          nextAdd.current = null;
                          addFrom(next.key, next.at);
                        }
                        host.current?.focus();
                      }}
                    />
                  </span>
                ) : null}
                {boxMenu?.index === b.index &&
                !boxMenu.option &&
                renaming !== b.index &&
                surface === "commands" ? (
                  <MapPopover
                    place={placeOf(b, 230)}
                    kind="map-run-offer"
                    role="listbox"
                    label="Commands"
                  >
                    <span className="map-run-offer-typed">/{boxMenu.typed}</span>
                    {runsFor(boxMenu.typed, boxMenu).map((run, i, all) => {
                      const on = i === Math.min(boxMenu.pick, all.length - 1);
                      return (
                        <button
                          key={run}
                          type="button"
                          role="option"
                          aria-selected={on}
                          className={`map-run-offer-item${on ? " on" : ""}`}
                          tabIndex={-1}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setBoxMenu(null);
                            noteAction(COMMAND[run].name);
                            runOn(tree.sections[b.index], run);
                            host.current?.focus();
                          }}
                        >
                          <span>{COMMAND[run].name}</span>
                          {/* The highlighted one only: Tab or → adds a note before it runs (31.20). */}
                          {on ? <span className="map-run-offer-key">tab to add a note</span> : null}
                          <span className="map-run-offer-detail">
                            {run === "build" ? executeSays(b) : COMMAND[run].tip}
                          </span>
                        </button>
                      );
                    })}
                  </MapPopover>
                ) : null}
                {noting?.index === b.index && surface === "note" ? (
                  <MapPopover
                    place={placeOf(b, 260)}
                    kind="map-run-offer map-run-note"
                    role="dialog"
                    label={`${COMMAND[noting.run].name}: add a note`}
                  >
                    <span className="map-run-note-head">
                      {COMMAND[noting.run].name}
                      <span>on {b.heading}</span>
                    </span>
                    <textarea
                      autoComplete="off"
                      className="map-run-note-field"
                      autoFocus
                      rows={2}
                      value={noting.text}
                      placeholder="What it should keep to"
                      aria-label={`A note for ${COMMAND[noting.run].name}, optional`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                      }}
                      onChange={(e) => {
                        setNoting({ ...noting, text: e.target.value });
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          const { run, text } = noting;
                          setNoting(null);
                          noteAction(COMMAND[run].name);
                          runOn(tree.sections[b.index], run, text);
                          host.current?.focus();
                        } else if (e.key === "Escape") {
                          // Back to the list, on the same command.
                          e.preventDefault();
                          const all = runsFor("", { index: b.index });
                          setNoting(null);
                          setBoxMenu({
                            index: b.index,
                            typed: "",
                            pick: Math.max(0, all.indexOf(noting.run)),
                          });
                          host.current?.focus();
                        }
                      }}
                    />
                    <span className="map-run-note-foot">
                      <span>Optional</span>
                      <span>↩ {COMMAND[noting.run].name.toLowerCase()}</span>
                    </span>
                  </MapPopover>
                ) : null}
                {renaming === b.index && runOffer.length > 0 ? (
                  <MapPopover
                    place={placeOf(b, 230)}
                    kind="map-run-offer"
                    role="listbox"
                    label="Commands"
                  >
                    {runOffer.map((run) => (
                      <button
                        key={run}
                        type="button"
                        role="option"
                        aria-selected={run === offered}
                        className={`map-run-offer-item${run === offered ? " on" : ""}`}
                        tabIndex={-1}
                        onPointerDown={(e) => {
                          // The name keeps the caret.
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          pickRun(run, true);
                        }}
                      >
                        <span>{COMMAND[run].name}</span>
                        {/* The highlighted one only: Tab finishes its word, to type a name or a note on after it. */}
                        {run === offered ? (
                          <span className="map-run-offer-key">tab to keep typing</span>
                        ) : null}
                        <span className="map-run-offer-detail">
                          {run === "build" && freshIndex !== b.index
                            ? executeSays(b)
                            : COMMAND[run].tip}
                        </span>
                      </button>
                    ))}
                  </MapPopover>
                ) : null}
                {renaming === b.index ? null : (
                  <>
                    {b.kind === "section" && clashOf(b.index).length ? (
                      <button
                        type="button"
                        className="map-mark conflict"
                        title="Changed by you and a teammate: pick what to keep"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setClashAt(clashAt === b.id ? null : b.id);
                        }}
                      >
                        Conflict
                      </button>
                    ) : null}
                    {clashAt === b.id && b.kind === "section" && clashOf(b.index)[0] ? (
                      <ClashPick
                        place={placeOf(b, 300, 400)}
                        clash={clashOf(b.index)[0] as Conflict}
                        all={clashes}
                        writable={writable}
                        onKeep={(keep) => {
                          keepClash(b.index, keep);
                        }}
                        onPage={(c) => {
                          setClashAt(null);
                          window.dispatchEvent(
                            new CustomEvent("anur:page-at", { detail: { at: c.from } }),
                          );
                        }}
                        onNext={(c) => {
                          const n = nextClash(c);
                          if (n) showClash(n.from);
                        }}
                      />
                    ) : null}
                    {/* Its place in the run order of the box picked or pointed at (38.21). */}
                    {runOrder.has(b.index) ? (
                      <span
                        className="map-run-order"
                        role="img"
                        aria-label={`Runs ${String(runOrder.get(b.index))}`}
                      >
                        {runOrder.get(b.index)}
                      </span>
                    ) : null}
                    {/* Status, then owner, then priority, as Linear reads a row. */}
                    {marks !== null && b.side !== 0 ? (
                      b.marks?.status ? (
                        <button
                          type="button"
                          className="map-mark status"
                          aria-label={`Status: ${statusLabel(b.marks.status)}`}
                          title={statusLabel(b.marks.status)}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMarkPick({ kind: "status", id: b.id });
                          }}
                        >
                          <StatusIcon status={b.marks.status} />
                        </button>
                      ) : null
                    ) : null}
                    {marks !== null && b.side !== 0 ? (
                      b.marks?.owner ? (
                        <button
                          type="button"
                          className="map-mark owner"
                          aria-label="Owner"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMarkPick({ kind: "owner", id: b.id });
                          }}
                        >
                          <IconMark
                            icon={ownerOf(b.marks.owner, people).icon}
                            name={ownerOf(b.marks.owner, people).name}
                            title={ownerOf(b.marks.owner, people).name}
                          />
                        </button>
                      ) : null
                    ) : null}
                    {marks !== null && b.side !== 0 && b.marks?.priority ? (
                      <button
                        type="button"
                        className="map-mark priority"
                        aria-label={`Priority: ${PRIORITIES.find((p) => p.id === b.marks?.priority)?.label ?? ""}`}
                        title={PRIORITIES.find((p) => p.id === b.marks?.priority)?.label}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMarkPick({ kind: "priority", id: b.id });
                        }}
                      >
                        <PriorityMark priority={b.marks.priority} />
                      </button>
                    ) : null}
                    <span className="map-box-name">{markedName(b)}</span>
                    {b.marks?.together ? (
                      <span
                        className="map-run-sign"
                        role="img"
                        aria-label="Together"
                        data-tip="Together"
                      >
                        ⇉
                      </span>
                    ) : null}
                    {planCounts.find((c) => samePath(c.box, tree.sections[b.index]?.path ?? [])) ? (
                      <span className="map-roll">
                        {
                          planCounts.find((c) =>
                            samePath(c.box, tree.sections[b.index]?.path ?? []),
                          )?.says
                        }
                      </span>
                    ) : null}
                    {(() => {
                      const url = b.side !== 0 ? b.marks?.issue : undefined;
                      const making = url ? undefined : issueMaking.get(b.id);
                      const maker = making
                        ? issues.trackers.find((t) => t.plugin === making)
                        : undefined;
                      if (maker)
                        return (
                          <span
                            className="map-issue making"
                            aria-label={`Making a ${maker.name} issue`}
                          >
                            <ServiceIcon service={serviceByKey(maker.icon)} />
                            <span>…</span>
                          </span>
                        );
                      const tracker = issues.trackerOf(url);
                      if (!url || !tracker) return null;
                      const link = issues.links.get(url);
                      return (
                        <>
                          <IssueTag
                            url={url}
                            tracker={tracker}
                            open={issueOpen === b.id}
                            offline={tracker.ready && !tracker.connected}
                            gone={!!link?.read && !link.issue}
                            onOpen={() => {
                              setMarkPick(null);
                              setIssueOpen((o) => (o === b.id ? null : b.id));
                            }}
                          />
                          {issueOpen === b.id ? (
                            <IssueCard
                              url={url}
                              tracker={tracker}
                              link={link}
                              up={issueUp}
                              onConnect={() => {
                                connect(tracker.plugin);
                              }}
                              onUnlink={() => {
                                setIssueOpen(null);
                                setMark(b.id, { issue: null });
                              }}
                            />
                          ) : null}
                        </>
                      );
                    })()}
                    {/* When it's due (35.4): its date after its name, red once past. */}
                    {marks !== null && b.side !== 0 && b.marks?.due ? (
                      <button
                        type="button"
                        className="map-mark due"
                        aria-label={`Due ${dueLabel(b.marks.due)}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMarkPick({ kind: "due", id: b.id });
                        }}
                      >
                        <DueMark due={b.marks.due} />
                      </button>
                    ) : null}
                    {/* A chat on it is working (/plan, /deeper, Ask): here from start to end. */}
                    {b.working ? (
                      <span className="map-option-spin" role="status" aria-label="Working" />
                    ) : null}
                    {/* A task is a box with a status (31.3): the tool its name says it acts in. */}
                    {b.marks?.status && b.side !== 0
                      ? (() => {
                          const tool = taskService(b.heading);
                          return tool ? (
                            <span className="map-task-tool" title={tool.name}>
                              <ServiceIcon service={tool} />
                            </span>
                          ) : null;
                        })()
                      : null}
                    {find?.hits.get(b.index) === "text" && b.kind === "section" ? (
                      <span className="map-find-tag">in its text</span>
                    ) : null}
                    {b.run && runMark(b.run) ? (
                      <RunMark
                        // A check with problems still open wants a look, as a run waiting on you does.
                        state={
                          b.run.purpose === "check" && b.run.issues > 0 ? "needs" : b.run.state
                        }
                        title={runSays(b.run)}
                        onOpen={() => {
                          clickedAt.current = Date.now();
                          const t = b.run?.thread.id;
                          if (t)
                            window.dispatchEvent(
                              new CustomEvent("anur:open-thread", { detail: { thread: t } }),
                            );
                        }}
                      />
                    ) : null}
                    {markPick?.id === b.id && surface === "marks" ? (
                      <div
                        className={`map-mark-pick${markUp ? " up" : ""}`}
                        role="menu"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        {markPick.kind === "issue" ? (
                          <IssuePicker
                            plugin={markPick.plugin ?? ""}
                            tracker={
                              issues.trackers.find((t) => t.plugin === markPick.plugin)?.name ??
                              "Tracker"
                            }
                            onClose={() => {
                              setMarkPick(null);
                              host.current?.focus();
                            }}
                            onPick={(url) => {
                              setMark(b.id, { issue: url });
                              setMarkPick(null);
                              setIssueOpen(b.id);
                              host.current?.focus();
                            }}
                          />
                        ) : markPick.kind === "status" ? (
                          <>
                            {STATUSES.map((st, i) => [
                              // A line between progress and Blocked or Cancelled.
                              i > 0 &&
                              isProgress(STATUSES[i - 1]?.id ?? st.id) &&
                              !isProgress(st.id) ? (
                                <hr key="line" className="map-mark-line" />
                              ) : null,
                              <button
                                key={st.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={b.marks?.status === st.id}
                                className={statusLit === i + 1 ? "lit" : ""}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMark(b.id, { status: st.id });
                                  setMarkPick(null);
                                }}
                              >
                                <StatusIcon status={st.id} />
                                {st.label}
                                <span className="map-mark-key">{st.key}</span>
                              </button>,
                            ])}
                            {b.marks?.status ? (
                              <>
                                <hr className="map-mark-line" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  className={`map-mark-remove${statusLit === 0 ? " lit" : ""}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMark(b.id, { status: null });
                                    setMarkPick(null);
                                  }}
                                >
                                  <TrashIcon />
                                  Remove<span className="map-mark-key">0</span>
                                </button>
                              </>
                            ) : null}
                          </>
                        ) : markPick.kind === "due" ? (
                          <DuePicker
                            due={b.marks?.due ?? null}
                            onPick={(day) => {
                              setMark(b.id, { due: day });
                              setMarkPick(null);
                            }}
                          />
                        ) : markPick.kind === "priority" ? (
                          <>
                            {PRIORITIES.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={b.marks?.priority === p.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMark(b.id, { priority: p.id });
                                  setMarkPick(null);
                                }}
                              >
                                <PriorityMark priority={p.id} />
                                {p.label}
                              </button>
                            ))}
                            {b.marks?.priority ? (
                              <>
                                <hr className="map-mark-line" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="map-mark-remove"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMark(b.id, { priority: null });
                                    setMarkPick(null);
                                  }}
                                >
                                  <TrashIcon />
                                  Remove
                                </button>
                              </>
                            ) : null}
                          </>
                        ) : (
                          <OwnerPicker
                            now={b.marks?.owner}
                            people={people}
                            onMap={ownersOnMap}
                            onClose={() => {
                              setMarkPick(null);
                              host.current?.focus();
                            }}
                            onPick={(key) => {
                              setMark(b.id, { owner: key });
                              setMarkPick(null);
                              host.current?.focus();
                            }}
                            onAdd={(name, icon) => {
                              addOwner(b.id, name, icon);
                              host.current?.focus();
                            }}
                            onEdit={editPerson}
                          />
                        )}
                      </div>
                    ) : null}
                  </>
                )}
                {b.page ? (
                  <button
                    type="button"
                    className="map-linkcount map-pagemark"
                    title={`Open ${b.page.split("/").pop() ?? b.page}`}
                    aria-label={`Open ${b.page.split("/").pop() ?? b.page}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      window.dispatchEvent(
                        // In this tab, so Back (⌘[) comes back to this map; ⌘-click, a new tab.
                        new CustomEvent("anur:open-path", {
                          detail: { path: b.page, heading: null },
                        }),
                      );
                    }}
                  >
                    <DocIcon />
                  </button>
                ) : b.outLinks ? (
                  <button
                    type="button"
                    className={`map-linkcount${openLinks === b.id ? " open" : ""}`}
                    title="Links to other docs"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      const view = host.current?.getBoundingClientRect();
                      setLinksUp(view ? r.top - view.top > view.height / 2 : false);
                      setOpenLinks((o) => (o === b.id ? null : b.id));
                    }}
                  >
                    ↗ {String(b.outLinks.length)}
                  </button>
                ) : null}
                {/* Its chats, counted beside its links in the same grey (Mock - Chat on Its Box, C):
                    one opens itself, more open the box's list. */}
                {b.chats?.length ? (
                  <button
                    type="button"
                    className="map-linkcount map-chatcount"
                    title={
                      b.chats.length === 1
                        ? `A chat here: ${b.chats[0]?.title ?? ""}`
                        : `${String(b.chats.length)} chats here`
                    }
                    onPointerDown={(e) => {
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(b.index);
                      const only = b.chats?.length === 1 ? b.chats[0] : undefined;
                      window.dispatchEvent(
                        only
                          ? new CustomEvent("anur:open-thread", { detail: { thread: only.id } })
                          : new CustomEvent("anur:open-panel", { detail: { handled: false } }),
                      );
                    }}
                  >
                    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                      <path
                        d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinejoin="round"
                      />
                    </svg>
                    {String(b.chats.length)}
                  </button>
                ) : null}
              </div>
              {b.visual ? (
                <BoxPicture
                  visual={b.visual}
                  more={(b.visuals?.length ?? 1) - 1}
                  from={docPath}
                  picked={shownPicked(b)}
                  onOpen={(drawn) => {
                    const v = b.visual;
                    // A drawing opens to draw on; a diagram full size; an image with the box's others.
                    if (v?.kind === "drawing") {
                      if (drawn.path) openDrawing(drawn.path);
                    } else if (v?.kind === "diagram") {
                      if (drawn.url) setBigPicture({ targets: ["Diagram"], at: 0, url: drawn.url });
                    } else if (v) {
                      const images = (b.visuals ?? []).flatMap((x) =>
                        x.kind === "image" ? [x.target] : [],
                      );
                      setBigPicture({ targets: images, at: 0 });
                    }
                  }}
                />
              ) : null}
              {openLinks === b.id && b.outLinks && surface === "links" ? (
                <div
                  className={`map-linklist${linksUp ? " up" : ""}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                  }}
                >
                  {b.outLinks.map((l) => (
                    <button
                      key={l.label}
                      type="button"
                      className={l.doc ? "map-linkitem" : "map-linkitem broken"}
                      disabled={!l.doc}
                      onClick={() => {
                        setOpenLinks(null);
                        if (l.doc)
                          window.dispatchEvent(
                            // Always beside the map, in a new tab: the map stays where it was.
                            new CustomEvent("anur:open-path", {
                              detail: { path: l.doc, heading: l.heading, newTab: true },
                            }),
                          );
                      }}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {/* A section is just its name (Mock 10): its threads and actions hang off it. */}
              {/* One dot, on the side the box's children grow: click adds one, drag places it. */}
              {writable ? (
                <span
                  className={`map-handle map-plus ${b.side === -1 ? "left" : "right"}`}
                  role="button"
                  aria-label={`Add under ${b.heading}`}
                  title="Add under (drag to place it)"
                  onPointerDown={(e) => {
                    onHandleDown(e, b);
                  }}
                >
                  +
                </span>
              ) : null}
            </div>
          ),
        )}
        <style ref={nearStyle} />
        {/* A branch's fold, at its outer end: − folds it, the count opens it again. */}
        {boxes.map((b) => {
          if (!b.branch || b.side === 0 || lifted.has(b.id)) return null;
          const shut = b.branch.folded;
          const foldX = b.x + (b.side * b.w) / 2 + b.side * FOLD_AT;
          return (
            <button
              key={`fold:${b.id}`}
              type="button"
              data-fold={b.id}
              className={`map-branch-fold${shut ? " shut" : ""}${shut && findHidden(b) > 0 ? " find-hit" : ""}`}
              aria-label={`${shut ? "Open" : "Fold"} ${b.heading}`}
              title={
                shut
                  ? `Show the ${String(b.branch.hidden)} under ${b.heading}`
                  : `Fold ${b.heading}`
              }
              // On the box's own line, nearest the box; its + sits just past it.
              style={{ left: foldX, top: lineY(b) }}
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.stopPropagation();
                const next = new Set(folded);
                if (shut) next.delete(b.id);
                else next.add(b.id);
                fold(next);
              }}
            >
              {shut ? findHidden(b) || b.branch.hidden : "−"}
            </button>
          );
        })}
        <svg className={`map-ink${pen === "erase" ? " erasing" : ""}`} aria-hidden="true">
          {ink.map((st) => {
            const pts = inkPoints(st);
            if (!pts) return null;
            const d = inkPath(pts);
            return (
              <g key={st.id}>
                <path className="map-ink-stroke" d={d} />
                {pen === "erase" ? (
                  <path
                    className="map-ink-hit"
                    d={d}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      eraseInk(st.id);
                    }}
                  />
                ) : null}
              </g>
            );
          })}
          {inkNow ? <path className="map-ink-stroke" d={inkPath(inkNow)} /> : null}
        </svg>
        {/* Focused: a tab on top of the branch's top goes up one level, as XMind's drill-up (2026-12-11).
            Not while the box's own Execute · Done sits in the same place. */}
        {focusTop && !toolsAt(focusTop) ? (
          <button
            type="button"
            className="map-focus-up"
            style={{ left: focusTop.x, top: focusTop.y - focusTop.h / 2 - 8 }}
            title="Up one level (⌥⌘↑)"
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onClick={() => {
              focusUp();
              host.current?.focus();
            }}
          >
            <span className="map-focus-up-chev" aria-hidden="true" />
            {upName}
          </button>
        ) : null}
      </div>
      {pen === "draw" ? (
        <div className="map-pen-catch" aria-label="Draw on the map" onPointerDown={onPenDown} />
      ) : null}
      {adding ? (
        <input
          autoComplete="off"
          className="map-add"
          style={{ left: adding.screen.x, top: adding.screen.y }}
          autoFocus
          placeholder="New section's name"
          aria-label="New section's name"
          onKeyDown={(e) => {
            if (e.key === "Enter") add(e.currentTarget.value);
            if (e.key === "Escape") setAdding(null);
            e.stopPropagation();
          }}
          onBlur={(e) => {
            add(e.currentTarget.value);
          }}
        />
      ) : null}
      {(() => {
        // A fold of options set aside (31.2): each one's name, why, and who set it aside when.
        // The hover card shows only when nothing the person asked for is open (map-surface.ts).
        if (surface !== "card") return null;
        const folded = peek ? byId.get(peek) : undefined;
        if (folded?.fold?.items?.length && !drag && !carry && !linking) {
          return (
            <MapCard
              key={folded.id}
              place={(h) => cardAt(folded, h)}
              box={onScreen(folded)}
              name={folded.heading}
              label={folded.heading}
              kind="map-peek-fold"
            >
              <ul>
                {folded.fold.items.map((it) => (
                  <li key={it.title}>
                    <strong>{it.title}</strong>
                    {it.why ? <span className="map-peek-why">{it.why}</span> : null}
                    <span className="quiet">{it.note}</span>
                  </li>
                ))}
              </ul>
            </MapCard>
          );
        }
        const opt = peek?.startsWith("o:") || peek?.startsWith("p:") ? byId.get(peek) : undefined;
        const s = editing
          ? tree.sections.find((x) => keyOf(x) === editing)
          : peek?.startsWith("s:")
            ? tree.sections[Number(peek.slice(2))]
            : undefined;
        const canEdit = !!s && writable && docPath !== FOLDER_DOC;
        const b = opt ?? (s ? byId.get(idOf(s.index)) : undefined);
        if (!b || drag || carry || linking || (!s && !opt?.option)) return null;
        const name = opt?.option ? opt.option.title : (s?.path.at(-1) ?? "");
        const body = opt?.option ? opt.option.text : s ? bodyOf(docText(), s) : "";
        const leaveCard = () => {
          clickedAt.current = Date.now();
          peekHeld.current = false;
          setPeek(null);
        };
        // A chat on it: an option's view in the panel, or the box's own Ask (30.37, 31.12).
        const newChat =
          writable && docPath !== FOLDER_DOC && KINDS[kindOf(opt ?? b)].newChat
            ? opt
              ? () => {
                  leaveCard();
                  openOption(opt);
                }
              : s
                ? () => {
                    leaveCard();
                    onSelect(s.index);
                    window.dispatchEvent(new CustomEvent("anur:map-new-thread"));
                  }
                : undefined
            : undefined;
        return (
          <MapCard
            // One card per thing: it keeps its place from hover into typing.
            key={s ? keyOf(s) : b.id}
            place={(h, w) => cardAt(b, h, w)}
            box={onScreen(b)}
            small={!opt}
            label={`${name}: its text`}
            name={
              opt?.kind === "edit"
                ? `${opt.fix ? "Fix" : "Proposed edit"} to ${tree.sections[opt.index]?.path.at(-1) ?? ""}`
                : opt
                  ? `Option: ${name}`
                  : name
            }
            onNewChat={newChat}
          >
            {opt ? (
              <p className="map-peek-use quiet">
                {useSays(opt, tree.sections[opt.index]?.path.at(-1))}
              </p>
            ) : null}
            {/* Its web links first, as chips: the box itself shows only its name (2026-12-17). */}
            {!opt && b.webLinks ? (
              <CardLinks
                links={b.webLinks}
                onOpen={(url) => {
                  void openWebLink(url);
                }}
              />
            ) : null}
            {/* Its last Execute or Fact-check: how it ended, what it made and used, Run again. */}
            {!opt && s && b.run ? (
              <RunLine
                run={b.run}
                again={
                  writable && docPath !== FOLDER_DOC
                    ? () => {
                        clickedAt.current = Date.now();
                        window.dispatchEvent(
                          new CustomEvent("anur:map-section-action", {
                            detail: { index: s.index, path: s.path, purpose: b.run?.purpose },
                          }),
                        );
                      }
                    : null
                }
              />
            ) : null}
            {s && canEdit ? (
              // The page's own editor, reading and typing alike: a click puts the caret there.
              <PeekEditor
                key={keyOf(s)}
                full={peekHeld.current}
                page={page}
                docPath={docPath}
                section={s}
                onOpenLink={onOpenLink}
                notify={notify}
                onHold={() => {
                  // Until Escape or a click elsewhere, as a card asked for with ⌘I.
                  window.clearTimeout(peekClose.current);
                  peekHeld.current = true;
                }}
                onStart={() => {
                  clickedAt.current = Date.now();
                  onSelect(s.index);
                  setEditing(keyOf(s));
                }}
                onDone={(away) => {
                  setEditing(null);
                  if (away) {
                    peekHeld.current = false;
                    setPeek(null);
                  }
                }}
              />
            ) : body ? (
              <Markdown text={body} />
            ) : (
              <p className="quiet">Add notes</p>
            )}
          </MapCard>
        );
      })()}
      {(() => {
        // Only the marks on this map (17.1); before any thread, what will appear.
        const has = (k: Box["kind"]) => boxes.some((b) => b.kind === k);
        const keys = [
          { cls: "section", label: "Section", on: true },
          { cls: "choice", label: "Choice · proposed", on: has("option") || has("edit") },
          {
            cls: "thread",
            label: "Chat",
            on: has("thread") || boxes.some((b) => b.chats?.length),
          },
        ].filter((k) => k.on);
        // The legend shows only when turned on from ⋯ (30.44).
        if (!legendOn) return null;
        return (
          // Each mark with its name: turned on, the legend is there to be read.
          <div className="map-legend" aria-label="Legend">
            {keys.map((k) => (
              <span key={k.label} title={k.label}>
                <i className={`map-key ${k.cls}`} />
                <span className="map-legend-what">{k.label}</span>
              </span>
            ))}
          </div>
        );
      })()}
      {/* Focused: the map says which branch it shows, in its color, and the way out (2026-12-11). */}
      {focus !== null ? (
        <div
          className="map-focus-pill"
          style={focusTint ? (tintStyle(focusTint) as CSSProperties) : undefined}
        >
          <span className="map-focus-pill-dot" aria-hidden="true" />
          <span className="truncate">
            Inside <b>{tree.sections[focus]?.path.at(-1) ?? ""}</b>
          </span>
          <button
            type="button"
            className="map-tool"
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onClick={() => {
              focusBranch(null);
              host.current?.focus();
            }}
          >
            Show whole map
          </button>
        </div>
      ) : null}
      {writable && keysShown ? (
        <KeyBar
          chats={boxes.some((b) => b.kind === "thread" || !!b.chats?.length)}
          focused={focus !== null}
        />
      ) : null}
      {/* The focused branch's names in the path row, after the doc's: each one above it goes up to it. */}
      {shown && crumbSlot && focus !== null
        ? createPortal(
            <BranchCrumbs
              names={(tree.sections[focus]?.path ?? []).slice(1)}
              onPick={(depth) => {
                let at: number | null = focus;
                const steps = (tree.sections[focus]?.path.length ?? 1) - 2 - depth;
                for (let n = 0; n < steps && at !== null; n++)
                  at = tree.sections[at]?.parent ?? null;
                focusBranch(at);
              }}
            />,
            crumbSlot,
          )
        : null}
      {lineTip ? (
        <div className="map-line-tip" style={{ left: lineTip.x, top: lineTip.y }}>
          {lineTip.text}
        </div>
      ) : null}
      {step && stepLines.length ? (
        // Presenting (36.2): the step's own text, as the section's card shows it on the map.
        <aside className="map-present-card" aria-label={`${step.name}, its text`}>
          <h4>{step.name}</h4>
          {stepLines.map((l, i) =>
            l.kind === "h" ? (
              <h5 key={i}>{l.text}</h5>
            ) : l.kind === "li" ? (
              <p key={i} className="li">
                {l.text}
              </p>
            ) : (
              <p key={i}>{l.text}</p>
            ),
          )}
        </aside>
      ) : null}
      {step && present !== null ? (
        // Presenting (36.2): where the walk is, and the way back and on.
        <div className="map-present-bar" role="toolbar" aria-label="Presenting">
          <button
            type="button"
            aria-label="Back"
            disabled={present === 0}
            onClick={() => {
              setPresent((p) => Math.max((p ?? 0) - 1, 0));
              host.current?.focus();
            }}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next"
            disabled={present >= presentSteps_.length - 1}
            onClick={() => {
              setPresent((p) => Math.min((p ?? 0) + 1, presentSteps_.length - 1));
              host.current?.focus();
            }}
          >
            ›
          </button>
          <span className="map-present-count">
            {present + 1} of {presentSteps_.length}
          </span>
          <b className="map-present-name">{step.name}</b>
          <span className="map-present-dots" aria-hidden="true">
            {presentSteps_.map((x, i) => (
              <i key={x.id ?? "all"} className={i === present ? "on" : undefined} />
            ))}
          </span>
          <button
            type="button"
            className="map-present-end"
            onClick={() => {
              endPresenting();
            }}
          >
            End
          </button>
        </div>
      ) : null}
      {/* Voice mode: a button that starts it, and its bar while it is on (regions/VoiceBar.tsx). */}
      {writable ? (
        <VoiceBar
          slot={voiceSlot}
          host={{
            ask: (line, thread) => {
              // The session's chat is on the doc itself, not on a section: it is about the whole map.
              const s = tree.sections[0];
              if (!s) return null;
              // The runs started while talking: how each stands, so "how is the email going" has an answer.
              // Plans on other docs too: their chats aren't this map's, so from the plans' own lines.
              const elsewhere = planSays
                .get()
                // This map's too while one waits for a free run: it has no chat yet to be told by.
                .filter((p) => p.doc && !p.ended && (p.doc !== docPath || p.waits))
                .map(
                  (p) =>
                    `plan "${p.name}" ${p.doc === docPath ? "here" : `in ${p.doc ?? ""}`}: ${p.needsYou ? `waiting on the person at "${p.step?.at(-1) ?? p.name}"` : p.waits ? "waiting for a free run" : p.says || "running"}`,
                );
              const runs = voiceSince.current
                ? [runsLine(runsSince(threads, voiceSince.current)), ...elsewhere]
                    .filter(Boolean)
                    .join("; ")
                : "";
              // Who answers, with which model and thinking level: Settings → Voice.
              const picks = voicePicksNow();
              const style = loadVoiceStyle();
              // Ideas offered and not kept are on the map but not in the doc: the agent is told them
              // and what each says, so "what did the deeper look find" and "keep the first two" have answers.
              const seen = ideasSeen(
                laid.filter(isIdea).map((b) => ({
                  under: tree.sections[b.index]?.path.at(-1) ?? "",
                  title: b.heading,
                  text: b.option?.text ?? "",
                })),
              );
              if (thread && docPath)
                void anur.call("thread:send", {
                  thread,
                  path: docPath,
                  text: docText(),
                  message: line,
                  voice: true,
                  ...(picks ? { agent: picks.agent, options: picks.options } : {}),
                  ...(seen ? { seen } : {}),
                  ...(runs ? { runs } : {}),
                  ...(style ? { style } : {}),
                });
              else
                window.dispatchEvent(
                  new CustomEvent("anur:map-ask", {
                    detail: {
                      index: s.index,
                      path: s.path,
                      question: line,
                      voice: true,
                      ...(picks ? { picks: { agent: picks.agent, options: picks.options } } : {}),
                      ...(seen ? { seen } : {}),
                    },
                  }),
                );
              // Nothing is gone to yet: which box a question is about is the agent's to say (it goes
              // there with an action). Guessing from a word in the line went to the Tasks box for
              // "what tasks are pending", and moved the map twice when the agent then went elsewhere.
              setAsked(new Set());
              return { box: "" };
            },
            working: (ids) => {
              setAsked(new Set(ids));
              if (ids.length) focusOn(ids);
            },
            note: async (thread, said, did) =>
              docPath
                ? (
                    await anur
                      .call("thread:note", { thread, path: docPath, text: docText(), said, did })
                      .catch(() => ({ thread }))
                  ).thread
                : thread,
          }}
        />
      ) : null}
      {/* After the voice bar, which it sits above while that is up (anchored in map.css). */}
      {note ? (
        <div className="map-note" role="status">
          {note}
        </div>
      ) : movedOut ? (
        <div className="map-note map-note-act" role="status">
          {movedOut.says}
          <button
            type="button"
            onClick={() => {
              movedOut.undo();
              setMovedOut(null);
            }}
          >
            Undo
          </button>
        </div>
      ) : null}
      {/* One toolbar at the bottom middle, as Figma and Miro: history, the map's tools, then voice. */}
      <div className="map-tools map-toolbar">
        {writable ? (
          <span className="map-history">
            <button
              type="button"
              className="map-tool"
              aria-label="Undo"
              title={`Undo (${MOD}Z)`}
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onClick={() => {
                undo();
                host.current?.focus();
              }}
            >
              <UndoIcon />
            </button>
            <button
              type="button"
              className="map-tool"
              aria-label="Redo"
              title={`Redo (${MOD === "⌘" ? "⇧⌘Z" : "Ctrl+Shift+Z"})`}
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onClick={() => {
                redo();
                host.current?.focus();
              }}
            >
              <RedoIcon />
            </button>
          </span>
        ) : null}
        <button
          type="button"
          className="map-tool"
          title="Fit the sections and the choices waiting on you in view"
          onClick={() => {
            userMoved.current = false;
            fitAll.current = true;
            setView(null);
            track("map.tool_used", { tool: "fit" });
          }}
        >
          Fit
        </button>
        <button
          type="button"
          className="map-tool"
          title="Lay the map out afresh, its sides evened out; boxes otherwise stay where they are"
          onClick={() => {
            // Sides even out again, the page's start on the right.
            sidesKept.current = new Map();
            setTidied((n) => n + 1);
            track("map.tool_used", { tool: "tidy" });
            moveBoxes(Object.fromEntries(Object.keys(moved).map((id) => [id, null])), false, true);
          }}
        >
          Tidy
        </button>
        {firstLevel.length > 0 ? (
          <button
            type="button"
            className="map-tool"
            title={allFolded ? "Open every branch" : "Fold the map to its first-level sections"}
            onClick={() => {
              fold(allFolded ? new Set() : new Set(firstLevel));
              track("map.tool_used", { tool: allFolded ? "expand_all" : "fold_all" });
            }}
          >
            {allFolded ? "Expand all" : "Collapse all"}
          </button>
        ) : null}
        {pen === "draw" ? (
          <button
            type="button"
            className="map-tool on"
            title="Stop drawing (Esc)"
            aria-pressed
            onClick={() => {
              setPen("off");
            }}
          >
            Pen
          </button>
        ) : null}
        {ink.length > 0 ? (
          <button
            type="button"
            className={`map-tool${pen === "erase" ? " on" : ""}`}
            title="Click a stroke to erase it (Esc to stop)"
            aria-pressed={pen === "erase"}
            disabled={!writable}
            onClick={() => {
              setPen((p) => (p === "erase" ? "off" : "erase"));
            }}
          >
            Erase
          </button>
        ) : null}
        <span className="map-zoom quiet">{Math.round(v.z * 100)}%</span>
        {writable ? (
          <span className="map-voice map-toolbar-voice" data-own-keys="" ref={setVoiceSlot} />
        ) : null}
      </div>
      {bigPicture ? (
        <PictureFull
          targets={bigPicture.targets}
          at={bigPicture.at}
          from={docPath}
          {...(bigPicture.url ? { url: bigPicture.url } : {})}
          onMove={(at) => {
            setBigPicture({ ...bigPicture, at });
          }}
          onClose={() => {
            setBigPicture(null);
            host.current?.focus();
          }}
        />
      ) : null}
      {shown && styleSlot && marks !== null && writable
        ? createPortal(
            <StylePanel
              names={styled.map((b) => tree.sections[b.index]?.path.at(-1) ?? "")}
              marks={styled.map((b) => marks[b.id] ?? {})}
              people={people}
              onSet={(patch) => {
                setColorTry(null);
                // From the color picker, the keys are on its field: back to the map, so ⌘Z takes the color back.
                const at = document.activeElement;
                if (at instanceof HTMLInputElement && at.type === "color")
                  host.current?.focus({ preventScroll: true });
                setMarksOn(
                  styled.map((b) => b.id),
                  patch,
                );
              }}
              onTryColor={(color) => {
                setColorTry(color ? { ids: styled.map((x) => x.id), color } : null);
              }}
              onAdd={(name, icon) => {
                const known = people.find(
                  (p) =>
                    p.name.toLowerCase() === name.toLowerCase() ||
                    p.handle?.toLowerCase() === name.toLowerCase(),
                );
                if (!known) {
                  setPeople((ps) => [...ps, { handle: null, name, icon }]);
                  void anur.call("people:set", { key: name, icon });
                }
                setMarksOn(
                  styled.map((b) => b.id),
                  { owner: known ? personKey(known) : name },
                );
              }}
              onEdit={editPerson}
            />,
            styleSlot,
          )
        : null}
      {shown && viewSlot
        ? createPortal(
            <ViewPanel
              filter={filter}
              closedHidden={closedHidden}
              onClosedHidden={hideClosed}
              people={people}
              rows={taskRows}
              tasks={tasksOnMap.length}
              onChange={setFilter}
              onPick={(id, e) => {
                const b = laid.find((x) => x.id === id);
                if (!b) return;
                // ⌘-click: its chats, as on the box; a click: picked, with its Execute · Done bar on the box.
                if (modHeld(e)) {
                  onSelect(b.index);
                  window.dispatchEvent(
                    new CustomEvent("anur:open-panel", { detail: { handled: false } }),
                  );
                  return;
                }
                pickFromList(b);
              }}
              onStatus={(id) => {
                const b = laid.find((x) => x.id === id);
                if (!b) return;
                pickFromList(b);
                setMarkPick({ kind: "status", id });
              }}
              onMenu={(id, e) => {
                const b = laid.find((x) => x.id === id);
                if (b) onItemMenu(e, b);
              }}
              onHover={setListHover}
            />,
            viewSlot,
          )
        : null}
    </div>
  );
}

/** A section, told apart from one of the same name by its place among them. */
const keyOf = (s: SectionNode) => `${s.path.join("\u0000")}#${String(s.ordinal)}`;

/**
 * A section's text in its hover card, in the page's own editor as Think shows
 * it: each keystroke is an edit to the page. Escape or clicking away closes it.
 */
function PeekEditor({
  page,
  docPath,
  section,
  onOpenLink,
  notify,
  onHold,
  onStart,
  onDone,
  full = false,
}: {
  /** A card asked for (a click on its box, ⌘I, the menu): all its text, not the hover's few lines. */
  full?: boolean;
  page: () => EditorView | null;
  docPath: string;
  section: SectionNode;
  onOpenLink: (link: ClickedLink, inNewTab: boolean) => void;
  notify: (message: string) => void;
  /** Pressed, as on its corner to drag it taller: the card stays, wherever the pointer goes. */
  onHold: () => void;
  /** Typing starts: the card stays put while it has focus. */
  onStart: () => void;
  /** `away`: focus left the card, so the card closes too. */
  onDone: (away: boolean) => void;
}) {
  // Three lines until it's pressed. Then a long text keeps that height, to scroll
  // or drag taller, and a short one grows as it's typed: the press changes no size.
  const [held, setHeld] = useState<number | "grows" | null>(null);
  const hold = (el: HTMLElement) => {
    if (held === null) setHeld(el.scrollHeight > el.clientHeight + 1 ? el.offsetHeight : "grows");
  };
  // More text below what shows: its last line fades, until it's scrolled to the end.
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  // More than the hover's 12em holds: asked for, it reads wider. Kept once seen, as wider is shorter.
  const [long, setLong] = useState(false);
  // Its corner pressed, to drag a size of its own: no jump to the wider one first.
  const [sized, setSized] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => {
      setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
      const em = parseFloat(getComputedStyle(el).fontSize);
      if (el.scrollHeight > em * 12 + 2) setLong(true);
    };
    read();
    const seen = new ResizeObserver(read);
    seen.observe(el);
    const inner = el.firstElementChild;
    if (inner) seen.observe(inner);
    el.addEventListener("scroll", read, { passive: true });
    return () => {
      seen.disconnect();
      el.removeEventListener("scroll", read);
    };
  }, []);
  return (
    <div
      ref={box}
      className={[
        "map-peek-edit",
        held === null ? "" : "held",
        full ? "full" : "",
        full && long && !sized ? "wide" : "",
        more ? "more" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={typeof held === "number" && !full ? { height: held } : undefined}
      onPointerDown={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        if (r.right - e.clientX <= CORNER && r.bottom - e.clientY <= CORNER) setSized(true);
        hold(e.currentTarget);
        onHold();
      }}
      // A press below its lines would hand focus to the map, which closes the card: keep it
      // in the text. Not on the corner (it drags) or the scrollbar.
      onMouseDown={(e) => {
        const el = e.currentTarget;
        const r = el.getBoundingClientRect();
        const corner = r.right - e.clientX <= CORNER && r.bottom - e.clientY <= CORNER;
        const bar = e.clientX - r.left >= el.clientWidth;
        if (!corner && !bar && !(e.target as HTMLElement).closest(".cm-content"))
          e.preventDefault();
      }}
      // The whole field takes a click, not only the lines already typed.
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest(".cm-content"))
          e.currentTarget.querySelector<HTMLElement>(".cm-content")?.focus();
      }}
      // ⌘I puts the caret here with no press.
      onFocus={(e) => {
        hold(e.currentTarget);
        onStart();
      }}
      onKeyDown={(e) => {
        // The map's keys (Tab, Enter, Delete) are for boxes, not this text.
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
        }
      }}
      onBlur={(e) => {
        const to = e.relatedTarget as HTMLElement | null;
        if (to && e.currentTarget.contains(to)) return;
        onDone(!to?.closest(".map-peek"));
      }}
    >
      <SectionEditor
        page={page}
        docPath={docPath}
        section={section}
        editable
        onOpenLink={onOpenLink}
        notify={notify}
      />
    </div>
  );
}

/** The map's keys, in the strip on every map (⋯ → Show Shortcuts turns it off): those the map has a use for (layout/map-keys.ts). */
function KeyBar({ chats, focused }: { chats: boolean; focused: boolean }) {
  return (
    <div className={`map-keys${focused ? " focused" : ""}`} aria-label="Map keys">
      {mapKeys({ chats, focused }).map(([k, what]) => (
        <span key={k}>
          <kbd>{keyLabel(k)}</kbd>
          <span className="map-keys-what">{what}</span>
        </span>
      ))}
    </div>
  );
}

/** A focused branch's path, in the path row after the doc: the last is where the map is. */
function BranchCrumbs({ names, onPick }: { names: string[]; onPick: (depth: number) => void }) {
  return (
    <>
      {names.map((name, i) => (
        <Fragment key={`${String(i)}-${name}`}>
          <span className="crumb-sep" aria-hidden="true">
            ›
          </span>
          {i === names.length - 1 ? (
            <span className="crumb truncate here" aria-current="location">
              {name}
            </span>
          ) : (
            <button
              type="button"
              className="crumb truncate"
              title={`Show ${name} (⌥⌘↑ goes up one level)`}
              onClick={() => {
                onPick(i);
              }}
            >
              {name}
            </button>
          )}
        </Fragment>
      ))}
    </>
  );
}

/**
 * A run's one mark, on its section's or step's box: a spinner while it works,
 * ! when it needs the person, ✓ done, × failed. A click opens its thread.
 */
function RunMark({
  state,
  title,
  onOpen,
}: {
  state: ActionState;
  title: string;
  onOpen?: () => void;
}) {
  const glyph = { planned: "", running: "", needs: "!", done: "✓", failed: "×", stopped: "■" }[
    state
  ];
  return (
    <span
      className={`map-run ${state}`}
      role={onOpen ? "button" : "status"}
      aria-label={title}
      onPointerDown={(e) => {
        if (onOpen) e.stopPropagation();
      }}
      onClick={(e) => {
        if (!onOpen) return;
        e.stopPropagation();
        onOpen();
      }}
    >
      {state === "running" ? <span className="map-option-spin" /> : glyph}
    </span>
  );
}

/** A section's last run in its hover card: "✓ Done 3 min ago", Made, Used, Open chat · Run again. */
/** Where a pointer is on screen: an event, or the last one kept to replay after a scroll. */
type Point = { clientX: number; clientY: number };

function RunLine({ run, again }: { run: NonNullable<Box["run"]>; again: (() => void) | null }) {
  const t = run.thread;
  // What it made, as its report names it (38.12), else the notes it wrote; what it used.
  const created = t.items.flatMap((x) => (x.kind === "created" && !x.undone ? [x.doc] : []));
  const base = (p: string) => p.split("/").pop()?.toLowerCase() ?? p;
  // A reported note is the doc it made, found by name as main finds it; a link stays a link.
  const reported = (t.action?.outcome?.made ?? []).map((m) =>
    /^[a-z][a-z0-9+.-]*:\/\//i.test(m) ? m : (created.find((c) => base(c) === base(m)) ?? m),
  );
  const made = reported.length ? reported : created;
  const used = t.reads.map((r) => r.label).filter(Boolean);
  const open = (e: React.MouseEvent) => {
    e.stopPropagation();
    // ⌘-click: in a tab behind the chat in front.
    window.dispatchEvent(
      new CustomEvent("anur:open-thread", { detail: { thread: t.id, behind: modHeld(e) } }),
    );
  };
  // A check's problems, how many are settled since, and claims it found no source for (31.9).
  const checked = run.purpose === "check" ? checkState(t, null) : null;
  const found = checked?.problems.length ?? 0;
  const unsourced = run.state === "done" ? (checked?.unsourced ?? 0) : 0;
  const said =
    run.purpose === "check" && run.state === "done"
      ? run.issues > 0
        ? `! ${String(run.issues)} to fix`
        : found > 0
          ? `Checked · ${String(found)} fixed`
          : "Checked"
      : run.state === "done"
        ? "Done"
        : run.state === "running"
          ? "Working on it…"
          : ACTION_STATE[run.state];
  // Left waiting (31.10): what on, in the run's own words, and what to do next.
  const waits = run.state === "running" ? null : waitsOn(t.action?.outcome);
  return (
    <>
      <p className={`map-peek-run ${run.state}`}>
        {run.purpose === "build" && run.state !== "needs" ? (
          <StatusIcon status={STEP_STATUS[run.state === "planned" ? "running" : run.state]} />
        ) : null}
        {said}
        {t.startedAt ? ` ${when(t.startedAt)}` : ""}
      </p>
      {/* Made, Used, then Open chat and Run again (38.23, mock frame "Results"). */}
      {made.length ? (
        <div className="map-peek-row">
          <b>Made</b>
          <span className="map-peek-vals">
            {made.slice(0, 3).map((m) =>
              /^[a-z][a-z0-9+.-]*:\/\//i.test(m) ? (
                <button
                  key={m}
                  type="button"
                  className="map-peek-link made"
                  title={m}
                  onClick={(e) => {
                    e.stopPropagation();
                    void openWebLink(m);
                  }}
                >
                  <span>{m.replace(/^[a-z]+:\/\//i, "").slice(0, 40)}</span> ↗
                </button>
              ) : /\.md$/i.test(m) ? (
                <button
                  key={m}
                  type="button"
                  className="map-peek-link made"
                  title={`Open ${m}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    window.dispatchEvent(
                      new CustomEvent("anur:open-path", { detail: { path: m } }),
                    );
                  }}
                >
                  <span>{m.split("/").pop()?.replace(/\.md$/i, "")}</span> ↗
                </button>
              ) : (
                <span key={m} className="made" title={m}>
                  {m}
                </span>
              ),
            )}
          </span>
        </div>
      ) : null}
      {used.length ? (
        <div className="map-peek-row">
          <b>Used</b>
          <span className="map-peek-vals">{used.slice(0, 3).join("; ")}</span>
        </div>
      ) : null}
      <div className="map-peek-acts">
        <button type="button" className="map-peek-act" onClick={open}>
          Open chat
        </button>
        {again && run.state !== "running" && run.state !== "needs" ? (
          <button
            type="button"
            className="map-peek-act"
            onClick={(e) => {
              e.stopPropagation();
              again();
            }}
          >
            {run.purpose === "build" ? "Run again" : `${PURPOSE.check} again`}
          </button>
        ) : null}
      </div>
      {unsourced > 0 ? (
        <p className="map-peek-use quiet">
          {unsourced === 1 ? "1 claim has no source" : `${String(unsourced)} claims have no source`}
        </p>
      ) : null}
      {waits ? (
        <div className="map-peek-waits">
          <b>{waits.label}</b>
          {waits.note ? <p>{waits.note}</p> : null}
          <p className="map-peek-next">
            {waits.next}
            {waits.chat ? (
              <>
                {" "}
                <button type="button" className="link" onClick={open}>
                  its chat
                </button>
                .
              </>
            ) : null}
          </p>
        </div>
      ) : null}
    </>
  );
}

/** A step's state as the status a box would show for it. */
const STEP_STATUS: Record<Exclude<ActionState, "planned" | "needs">, SectionStatus> = {
  running: "in_progress",
  done: "done",
  failed: "blocked",
  stopped: "pending",
};

/** What a section's run mark says on hover. */
function runSays(run: NonNullable<Box["run"]>): string {
  const what = run.purpose === "build" ? PURPOSE.build : PURPOSE.check;
  if (run.purpose === "check" && run.state === "done")
    return `${what}: ${String(run.issues)} to fix`;
  return `${what} · ${ACTION_STATE[run.state]}`;
}

const ACTION_STATE: Record<ActionState, string> = {
  planned: "Planned",
  running: "Running",
  needs: "Needs you",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
};

/** What Use does with a choice, said before it's pressed (the PM review, 2026-11-19). */
function useSays(b: Box, boxSection?: string): string {
  const set = b.thread?.items.find(
    (x) => x.kind === "options" && x.options.some((o) => o.id === b.option?.id),
  );
  // An edit names the section it changes; a choice, the one it was proposed for, else its chat's.
  const section =
    (b.kind === "edit" ? boxSection : undefined) ??
    (set?.kind === "options" ? set.box?.at(-1) : undefined) ??
    b.thread?.path?.at(-1) ??
    "this section";
  if (b.kind === "edit" && b.fix)
    return b.fix.was
      ? `Keep puts this in § ${section} in place of the struck words; Drop leaves them.`
      : `Keep adds this to § ${section}; Drop leaves it out.`;
  if (b.kind === "edit") return `Keep changes § ${section}'s text to this; Drop leaves it.`;
  const heading = set?.kind === "options" ? set.heading : null;
  if (set?.kind === "options" && set.several)
    return `Keep puts this under § ${section} as its own box.`;
  return heading
    ? `Keep puts this under § ${heading}, in § ${section}.`
    : `Keep replaces § ${section}'s text with this.`;
}

/**
 * The buttons a box shows while hovered or picked (30.32): on its top edge,
 * over the line in, so the box never grows and nothing around it moves.
 */
/** About how wide a row of MapActs is: its gap, padding and each button's label. */
const actsWidth = (labels: readonly string[]): number =>
  16 + labels.reduce((w, l) => w + 28 + l.length * 8, 0);

function MapActs({
  acts,
  place,
}: {
  acts: readonly { label: string; title?: string; primary?: boolean; run: () => void }[];
  place: PopPlace;
}) {
  return (
    <MapPopover place={place} kind="map-acts" role="group">
      {acts.map((a) => (
        <button
          key={a.label}
          type="button"
          className={a.primary ? "map-act primary" : "map-act"}
          title={a.title}
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            a.run();
          }}
        >
          {a.label}
        </button>
      ))}
    </MapPopover>
  );
}
