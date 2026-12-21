import { landingAt, type Landing } from "../../core/src/map/landing.ts";
import { dueLabel, overdue, type SectionMarks } from "../../core/src/map/marks.ts";
import { sectionBody, type TextEdit } from "../../core/src/sections/bullets.ts";
import { marksText, type MarksPatch } from "../../core/src/sections/heading-marks.ts";
import { buildSectionTree } from "../../core/src/sections/tree.ts";
import {
  addSection,
  deleteSection,
  markSection,
  matchSections,
  moveSection,
  renameSection,
  type Change,
  type Editing,
} from "./edit.ts";
import {
  estimateSize,
  layoutSections,
  type BoxKind,
  type MapBox,
  type MapLayout,
} from "./layout.ts";

/** Lets the map change the note. The host makes every change, in its own editor. */
export type EditOptions = {
  /** The note's text this moment; null when it can't be changed now. */
  text: () => string | null;
  /** Make these edits, as one step to undo. Offsets are in the text just read, and none overlap. */
  apply: (edits: TextEdit[]) => void;
  undo?: () => void;
  redo?: () => void;
  /** Why a move was refused, to tell the person. */
  onRefused?: (why: string) => void;
};

export type DrawOptions = {
  /** The note's file name, which names a title with no heading. */
  fileName?: string;
  /** A box was clicked: jump to its heading, say. */
  onBox?: (box: MapBox) => void;
  /** Builds extra buttons on a box's hover, such as "Ask on this in Anur". */
  boxActions?: (box: MapBox) => { label: string; run: () => void }[];
  /** The smallest scale `fit` picks, 0.2 unless set. A map too big for it is centred on its title. */
  minFitScale?: number;
  /** Makes the map editable; left out, it is read-only. */
  edit?: EditOptions;
  /** A box was right-clicked. */
  onMenu?: (box: MapBox, event: MouseEvent) => void;
  /** Fills the card shown when the pointer rests on a box that has text, from its Markdown. */
  card?: (el: HTMLElement, markdown: string, box: MapBox) => void;
};

export type MapHandle = {
  /** Redraws from new Markdown, keeping what's folded and where the view is. */
  update: (markdown: string, fileName?: string) => void;
  /** Centres the map in its host at a scale that fits, up to 100%. It fits again as the host's size changes, until it's panned or zoomed. */
  fit: () => void;
  /** Removes the map and its listeners. */
  destroy: () => void;
  /** The layout last drawn. */
  layout: () => MapLayout;
  /** The picked box, if any. */
  selected: () => MapBox | null;
  /** Picks a box and gives it the keyboard; null lets go. */
  select: (id: number | null) => void;
  /** Shows only this box and what's under it; null shows the whole map. */
  focusBranch: (id: number | null) => void;
  /** With `edit`: a new section under a box, or beside it, named next. */
  add: (id: number, where: "under" | "beside") => void;
  /** With `edit`: opens a box's name to type in. */
  rename: (id: number) => void;
  /** With `edit`: a section goes, with everything under it. */
  remove: (id: number) => void;
  /** With `edit`: sets marks in a section's heading; null clears one. */
  mark: (id: number, patch: MarksPatch) => void;
};

const SVG = "http://www.w3.org/2000/svg";
const ZOOM_MIN = 0.2;
const ZOOM_MAX = 2;
/** Room round the map when it's fitted to its host. */
const FIT_PAD = 24;

/** How long the pointer rests on a box before its text shows, as in Anur. */
const HOVER_MS = 700;
/** How long the card waits for the pointer to come onto it. */
const LEAVE_MS = 200;
/** How far a press moves before it is a drag. */
const DRAG_PX = 4;

/** The keys shown along the bottom of an editable map. */
const KEYS = [
  ["Tab", "add under"],
  ["Enter", "add below"],
  ["Double-click", "rename"],
  ["Delete", "remove"],
] as const;

/** A box's marks as shown after its name; its color is the box's own. */
const shownMarks = (m: SectionMarks) => ({
  signs: marksText({
    ...(m.together ? { together: m.together } : {}),
    ...(m.status ? { status: m.status } : {}),
    ...(m.owner ? { owner: m.owner } : {}),
    ...(m.priority ? { priority: m.priority } : {}),
  }),
  due: m.due ? dueLabel(m.due) : "",
  late: !!m.due && m.status !== "done" && overdue(m.due),
});

const marksEl = (m: SectionMarks): HTMLElement | null => {
  const { signs, due, late } = shownMarks(m);
  if (!signs && !due) return null;
  const el = document.createElement("span");
  el.className = "anur-map-marks";
  el.textContent = signs;
  if (due) {
    const d = document.createElement("span");
    d.className = `anur-map-due${late ? " late" : ""}`;
    d.textContent = due;
    el.append(d);
  }
  return el;
};

/** Draws `markdown` as Anur's mind map in `host`: read-only, unless `edit` is given. Needs `map.css`. */
export function drawMap(host: HTMLElement, markdown: string, options: DrawOptions = {}): MapHandle {
  const root = document.createElement("div");
  root.className = "anur-map";
  const plane = document.createElement("div");
  plane.className = "anur-map-plane";
  root.append(plane);
  host.append(root);

  let fileName = options.fileName;
  const treeOf = (md: string) => buildSectionTree(md, { fileName: fileName ?? "Untitled.md" });
  let text = markdown;
  let tree = treeOf(text);
  const { edit } = options;
  let drawn: MapLayout = { boxes: [], lines: [] };
  const folded = new Set<number>();
  const view = { x: 0, y: 0, scale: 1 };
  let fitted = false;
  // Panned or zoomed by hand: the view is the person's now.
  let moved = false;
  // Drawn with a guessed size, because the host had none: drawn again once it does.
  let guessed = false;

  const place = () => {
    plane.style.transform = `translate(${String(view.x)}px, ${String(view.y)}px) scale(${String(view.scale)})`;
  };

  // Boxes are sized as drawn: a hidden box with the same class, its name in it.
  const probe = document.createElement("div");
  probe.className = "anur-map-box anur-map-probe";
  probe.setAttribute("aria-hidden", "true");
  root.append(probe);
  const sizes = new Map<string, { w: number; h: number }>();
  const size = (name: string, kind: BoxKind, marks: SectionMarks) => {
    const extra = marksEl(marks);
    const key = `${kind}:${name}\n${extra?.textContent ?? ""}`;
    const known = sizes.get(key);
    if (known) return known;
    probe.classList.toggle("title", kind === "title");
    probe.classList.toggle("pill", kind === "pill");
    probe.replaceChildren(name, ...(extra ? [extra] : []));
    const rect = probe.getBoundingClientRect();
    // A host not laid out (a closed sidebar) measures nothing: estimate, and don't keep it.
    if (rect.width === 0) {
      guessed = true;
      return estimateSize(extra ? `${name} ${extra.textContent}` : name, kind);
    }
    // Rounded up, or a name exactly as wide as its box wraps its last letter.
    const r = { w: Math.ceil(rect.width) + 1, h: Math.ceil(rect.height) };
    sizes.set(key, r);
    return r;
  };

  let picked: number | null = null;
  /** The branch shown alone. */
  let branch: number | null = null;
  /** The box being named, with what's typed so far. */
  let naming: { id: number; value: string; field: HTMLInputElement | null } | null = null;
  let rendering = false;

  const crumb = document.createElement("div");
  crumb.className = "anur-map-crumb";
  crumb.hidden = true;
  const inside = document.createElement("span");
  const whole = document.createElement("button");
  whole.type = "button";
  whole.textContent = "Show whole map";
  whole.addEventListener("click", () => {
    focusBranch(null);
  });
  crumb.append(inside, whole);
  root.append(crumb);

  if (edit) {
    const strip = document.createElement("div");
    strip.className = "anur-map-keys";
    for (const [key, what] of KEYS) {
      const one = document.createElement("span");
      const k = document.createElement("kbd");
      k.textContent = key;
      one.append(k, ` ${what}`);
      strip.append(one);
    }
    root.append(strip);
  }

  const render = () => {
    // The keyboard stays with the map when its boxes are drawn again.
    const held = plane.contains(document.activeElement);
    const caret = naming?.field && [naming.field.selectionStart, naming.field.selectionEnd];
    if (naming?.field) naming.value = naming.field.value;
    closeCard();
    rendering = true;
    try {
      draw();
    } finally {
      rendering = false;
    }
    if (naming?.field) {
      naming.field.focus({ preventScroll: true });
      if (caret) naming.field.setSelectionRange(caret[0] ?? null, caret[1] ?? null);
    } else if (held && picked !== null) elOf(picked)?.focus({ preventScroll: true });
  };

  const elOf = (id: number) =>
    plane.querySelector<HTMLElement>(`.anur-map-box[data-id="${String(id)}"]`);
  const boxOf = (id: number | null) => drawn.boxes.find((b) => b.id === id) ?? null;

  const draw = () => {
    guessed = false;
    drawn = layoutSections(tree.sections, { folded, size, root: branch });
    if (picked !== null && !boxOf(picked)) picked = null;
    if (naming && !boxOf(naming.id)) naming = null;
    crumb.hidden = branch === null;
    inside.textContent = `Inside ${tree.sections[branch ?? 0]?.path.at(-1) ?? ""}`;
    plane.replaceChildren();
    const { boxes, lines } = drawn;
    if (boxes.length === 0) return;
    const minX = Math.min(...boxes.map((b) => b.x - b.w / 2));
    const maxX = Math.max(...boxes.map((b) => b.x + b.w / 2));
    const minY = Math.min(...boxes.map((b) => b.y - b.h / 2));
    const maxY = Math.max(...boxes.map((b) => b.y + b.h / 2));
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", "anur-map-lines");
    svg.setAttribute(
      "viewBox",
      `${String(minX)} ${String(minY)} ${String(maxX - minX)} ${String(maxY - minY)}`,
    );
    svg.style.left = `${String(minX)}px`;
    svg.style.top = `${String(minY)}px`;
    svg.style.width = `${String(maxX - minX)}px`;
    svg.style.height = `${String(maxY - minY)}px`;
    const byId = new Map(boxes.map((b) => [b.id, b]));
    for (const l of lines) {
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("class", "anur-map-line");
      path.setAttribute("d", l.d);
      path.dataset["to"] = String(l.to);
      // A line takes its branch's color, as in Anur.
      const tint = byId.get(l.to)?.tint;
      if (tint) path.style.setProperty("--tint-line", tint["--tint-line"]);
      svg.append(path);
    }
    plane.append(svg);
    for (const b of boxes) plane.append(boxEl(b));
    if (!fitted) fit();
  };

  const boxEl = (b: MapBox) => {
    const el = document.createElement("div");
    el.className = `anur-map-box${b.id === 0 ? " title" : ""}${b.pill ? " pill" : ""}${b.tint ? " tinted" : ""}${b.id === picked ? " picked" : ""}`;
    if (b.tint) for (const [k, v] of Object.entries(b.tint)) el.style.setProperty(k, v);
    el.style.left = `${String(b.x)}px`;
    el.style.top = `${String(b.y)}px`;
    el.style.width = `${String(b.w)}px`;
    el.dataset["id"] = String(b.id);
    el.tabIndex = 0;
    if (naming?.id === b.id) {
      el.classList.add("naming");
      naming.field = nameField(b, naming.value);
      el.append(naming.field);
      return el;
    }
    const name = document.createElement("span");
    name.className = "anur-map-name";
    name.textContent = b.name;
    el.append(name);
    const marks = marksEl(b.marks);
    if (marks) el.append(marks);
    el.addEventListener("click", () => {
      if (swallow) return;
      pick(b.id);
      options.onBox?.(b);
    });
    el.addEventListener("focus", () => {
      pick(b.id);
    });
    el.addEventListener("keydown", (e) => {
      if (e.target === el) boxKey(e, b);
    });
    if (edit) {
      el.addEventListener("dblclick", (e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        rename(b.id);
      });
      el.addEventListener("pointerdown", (e) => {
        if (b.parent === null || e.button !== 0) return;
        if ((e.target as HTMLElement).closest("button, input")) return;
        hold(e, b, el);
      });
    }
    if (options.onMenu)
      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        select(b.id);
        options.onMenu?.(boxOf(b.id) ?? b, e);
      });
    if (options.card) {
      el.addEventListener("pointerenter", () => {
        restOn(b);
      });
      el.addEventListener("pointerleave", leaveCard);
    }
    const acts = options.boxActions?.(b) ?? [];
    if (acts.length > 0) {
      const bar = document.createElement("div");
      bar.className = "anur-map-acts";
      for (const a of acts) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = a.label;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          a.run();
        });
        bar.append(btn);
      }
      el.append(bar);
    }
    if (b.under > 0 && b.parent !== null) {
      const fold = document.createElement("button");
      fold.type = "button";
      fold.className = `anur-map-fold${b.folded ? " shut" : ""}`;
      fold.style.setProperty("--side", String(b.side));
      fold.textContent = b.folded ? String(b.under) : "−";
      fold.title = b.folded ? `Show ${String(b.under)}` : "Fold";
      fold.addEventListener("click", (e) => {
        e.stopPropagation();
        if (folded.has(b.id)) folded.delete(b.id);
        else folded.add(b.id);
        render();
      });
      el.append(fold);
    }
    return el;
  };

  // Picking.

  const pick = (id: number | null) => {
    if (rendering || id === picked) return;
    if (picked !== null) elOf(picked)?.classList.remove("picked");
    picked = id;
    if (id !== null) elOf(id)?.classList.add("picked");
  };
  /** Moves the map only as far as brings a box into sight. */
  const reveal = (id: number) => {
    const b = boxOf(id);
    if (!b || root.clientWidth === 0) return;
    const near = (at: number, half: number, room: number) => {
      const lo = at - half - FIT_PAD;
      const hi = at + half + FIT_PAD;
      return lo < 0 ? -lo : hi > room ? Math.max(room - hi, -lo) : 0;
    };
    const dx = near(b.x * view.scale + view.x, (b.w * view.scale) / 2, root.clientWidth);
    const dy = near(b.y * view.scale + view.y, (b.h * view.scale) / 2, root.clientHeight);
    if (!dx && !dy) return;
    view.x += dx;
    view.y += dy;
    place();
  };
  const select = (id: number | null) => {
    pick(id);
    if (id === null) {
      if (plane.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      return;
    }
    elOf(id)?.focus({ preventScroll: true });
    reveal(id);
  };
  const focusBranch = (id: number | null) => {
    const was = branch;
    branch = id === 0 ? null : id;
    if (branch === was) return;
    if (branch !== null) folded.delete(branch);
    render();
    fit();
    select(branch ?? was);
  };

  // Editing.

  const took = (c: Change) => {
    const before = tree;
    text = c.text;
    tree = treeOf(text);
    follow(c.was, before);
    picked = c.pick;
  };
  /** The note as it is now, and `id` in it: the map can be a moment behind. */
  const fresh = (id: number): { now: Editing; id: number } | null => {
    const live = edit?.text() ?? null;
    if (live === null) return null;
    if (live !== text) {
      const next = treeOf(live);
      const before = tree;
      const was = matchSections(before, next);
      const at = was.indexOf(id);
      text = live;
      tree = next;
      follow(was, before);
      if (at < 0) {
        render();
        return null;
      }
      id = at;
    }
    return { now: { text, tree, fileName }, id };
  };
  const make = (c: Change | null) => {
    if (!c) {
      render();
      return;
    }
    took(c);
    edit?.apply(c.edits);
    render();
    select(picked);
  };
  /** What's folded, picked and shown alone stays with its own section. */
  const follow = (was: readonly (number | null)[], before: typeof tree) => {
    const now = (id: number | null) => {
      const at = id === null ? -1 : was.indexOf(id);
      return at < 0 ? null : at;
    };
    const kept = [...folded].map(now);
    folded.clear();
    for (const k of kept) if (k !== null) folded.add(k);
    // Gone (its adding undone, say): the nearest one above it, so the keyboard stays on the map.
    let up = picked;
    picked = now(up);
    while (picked === null && up !== null) {
      up = before.sections[up]?.parent ?? null;
      picked = now(up);
    }
    branch = now(branch);
    if (naming) {
      const id = now(naming.id);
      naming = id === null ? null : { ...naming, id };
    }
  };

  const add = (id: number, where: "under" | "beside") => {
    const side = boxOf(id)?.side ?? 1;
    const at = fresh(id);
    if (!at) return;
    const parent = tree.sections[at.id]?.parent ?? null;
    // Beside the box in the middle would be out of sight or a second title: it goes under.
    const beside = where === "beside" && parent !== null && at.id !== branch;
    // The title's left side reads bottom up, so below a box there is before it on the page.
    const by = beside ? { sibling: at.id, before: parent === 0 && side === -1 } : undefined;
    const c = addSection(at.now, beside ? parent : at.id, by);
    if (!c) return;
    if (!beside) folded.delete(at.id);
    make(c);
    rename(c.pick);
  };
  const rename = (id: number) => {
    const b = boxOf(id);
    if (!edit || !b || edit.text() === null) return;
    pick(id);
    naming = { id, value: b.name, field: null };
    render();
    naming.field?.select();
    reveal(id);
  };
  const remove = (id: number) => {
    const at = fresh(id);
    if (at) make(deleteSection(at.now, at.id));
  };
  const mark = (id: number, patch: MarksPatch) => {
    const at = fresh(id);
    if (at) make(markSection(at.now, at.id, patch));
  };
  const again = (step: (() => void) | undefined) => {
    step?.();
    const live = edit?.text() ?? null;
    if (live !== null) update(live);
  };

  /** Keeps the name typed, unless it's empty or as it was. */
  const nameKept = () => {
    const n = naming;
    if (!n) return;
    const value = n.field?.value ?? n.value;
    naming = null;
    const old = boxOf(n.id)?.name;
    const at = value === old ? null : fresh(n.id);
    const c = at && renameSection(at.now, at.id, value);
    if (c) {
      took(c);
      edit?.apply(c.edits);
    }
    render();
  };
  const nameField = (b: MapBox, value: string) => {
    const field = document.createElement("input");
    field.className = "anur-map-field";
    field.value = value;
    field.setAttribute("aria-label", "Name");
    field.addEventListener("blur", () => {
      if (!rendering) nameKept();
    });
    field.addEventListener("keydown", (e) => {
      e.stopPropagation();
      // A language typed through a list of choices uses Enter and Escape itself.
      if (e.isComposing) return;
      const mod = e.metaKey || e.ctrlKey;
      if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
        e.preventDefault();
        nameKept();
        const at = picked;
        if (at === null) return;
        if (e.key === "Tab") add(at, "under");
        else select(at);
      } else if (e.key === "Escape") {
        e.preventDefault();
        naming = null;
        render();
        select(picked);
      } else if (mod && e.key.toLowerCase() === "z" && field.value === b.name) {
        // Nothing typed yet: it takes back the last change to the map, such as this new box.
        e.preventDefault();
        naming = null;
        again(e.shiftKey ? edit?.redo : edit?.undo);
      }
    });
    return field;
  };

  const DIRS: Record<string, readonly [number, number]> = {
    ArrowRight: [1, 0],
    ArrowLeft: [-1, 0],
    ArrowDown: [0, 1],
    ArrowUp: [0, -1],
  };
  /** The nearest box that way, as Anur's arrows pick it. */
  const toward = (from: MapBox, [ux, uy]: readonly [number, number]) => {
    let best: MapBox | null = null;
    let least = Infinity;
    for (const b of drawn.boxes) {
      const dx = b.x - from.x;
      const dy = b.y - from.y;
      const along = dx * ux + dy * uy;
      const across = Math.abs(dx * uy - dy * ux);
      if (b.id === from.id || along <= 0 || across > along * 1.5) continue;
      if (along + across * 2 < least) {
        least = along + across * 2;
        best = b;
      }
    }
    return best;
  };
  const boxKey = (e: KeyboardEvent, b: MapBox) => {
    const mod = e.metaKey || e.ctrlKey;
    const done = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const dir = DIRS[e.key];
    if (dir && !mod && !e.shiftKey && !e.altKey) {
      done();
      const to = toward(b, dir);
      if (to) select(to.id);
    } else if (e.key === "Escape") {
      done();
      if (branch !== null) focusBranch(null);
      else select(null);
    } else if (!edit) {
      if (e.key === "Enter") options.onBox?.(b);
    } else if (e.key === "F2" || (e.key === "Enter" && mod)) {
      done();
      rename(b.id);
    } else if ((e.key === "Enter" || e.key === "Tab") && !mod && !e.shiftKey && !e.altKey) {
      done();
      add(b.id, e.key === "Tab" ? "under" : "beside");
    } else if ((e.key === "Backspace" || e.key === "Delete") && !mod) {
      done();
      if (b.id !== 0) remove(b.id);
    } else if (mod && e.key.toLowerCase() === "z") {
      done();
      again(e.shiftKey ? edit.redo : edit.undo);
    }
  };

  // Dragging a box to another place.

  type Held = {
    b: MapBox;
    el: HTMLElement;
    x: number;
    y: number;
    on: boolean;
    els: HTMLElement[];
    land: Landing | null;
  };
  let held: Held | null = null;
  /** The click that ends a drag is not a click. */
  let swallow = false;
  const mark0 = document.createElement("div");
  mark0.className = "anur-map-slot";
  const under = (id: number, top: number) => {
    for (let at: number | null = id; at !== null; at = tree.sections[at]?.parent ?? null)
      if (at === top) return true;
    return false;
  };
  const hold = (e: PointerEvent, b: MapBox, el: HTMLElement) => {
    swallow = false;
    held = { b, el, x: e.clientX, y: e.clientY, on: false, els: [], land: null };
    window.addEventListener("pointermove", carry);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", letGo);
    window.addEventListener("keydown", stop, true);
  };
  const carry = (e: PointerEvent) => {
    const h = held;
    if (!h) return;
    if (!h.on) {
      if (Math.hypot(e.clientX - h.x, e.clientY - h.y) < DRAG_PX) return;
      h.on = true;
      closeCard();
      // Read now: the map may have been drawn again since the press.
      const mine = drawn.boxes.filter((b) => under(b.id, h.b.id));
      h.els = mine.flatMap((b) => elOf(b.id) ?? []);
      for (const el of h.els) el.classList.add("held");
      for (const b of mine)
        plane.querySelector(`.anur-map-line[data-to="${String(b.id)}"]`)?.classList.add("held");
      root.classList.add("dragging");
    }
    const dx = (e.clientX - h.x) / view.scale;
    const dy = (e.clientY - h.y) / view.scale;
    for (const el of h.els) el.style.translate = `${String(dx)}px ${String(dy)}px`;
    const r = root.getBoundingClientRect();
    h.land = landingAt(
      drawn.boxes.map((b) => ({
        ...b,
        id: String(b.id),
        parent: b.parent === null ? null : String(b.parent),
        kind: "section",
        index: b.id,
      })),
      String(h.b.id),
      (e.clientX - r.left - view.x) / view.scale,
      (e.clientY - r.top - view.y) / view.scale,
      view.scale,
      h.land,
      h.b.x + dx,
    );
    plane.querySelector(".taking")?.classList.remove("taking");
    if (!h.land) {
      mark0.remove();
      return;
    }
    const { mark: m } = h.land;
    elOf(Number(h.land.parent))?.classList.add("taking");
    mark0.style.left = `${String(m.x)}px`;
    mark0.style.top = `${String(m.y)}px`;
    mark0.style.width = `${String(m.w)}px`;
    mark0.style.height = `${String(m.h)}px`;
    plane.append(mark0);
  };
  const letGo = () => {
    const was = held;
    held = null;
    window.removeEventListener("pointermove", carry);
    window.removeEventListener("pointerup", drop);
    window.removeEventListener("pointercancel", letGo);
    window.removeEventListener("keydown", stop, true);
    if (!was?.on) return;
    swallow = true;
    window.setTimeout(() => {
      swallow = false;
    }, 0);
    root.classList.remove("dragging");
    mark0.remove();
    render();
  };
  const stop = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !held?.on) return;
    e.preventDefault();
    e.stopPropagation();
    letGo();
  };
  const drop = () => {
    const was = held;
    letGo();
    if (was && !was.on && !was.el.isConnected) {
      // The press kept another box's name and drew the map again, so no click comes.
      select(was.b.id);
      const b = boxOf(was.b.id);
      if (b) options.onBox?.(b);
    }
    if (!was?.on || !was.land) return;
    const { land } = was;
    const text0 = text;
    const at = fresh(was.b.id);
    // Changed under the drag: the place it showed may be another's now.
    if (!at || text !== text0) {
      render();
      return;
    }
    const c = moveSection(at.now, at.id, Number(land.parent), land.place);
    if (c && "refused" in c) edit?.onRefused?.(c.refused);
    else if (c) {
      folded.delete(Number(land.parent));
      make(c);
    }
  };

  // The card with a box's text.

  let card: HTMLElement | null = null;
  let resting = 0;
  let leaving = 0;
  const closeCard = () => {
    window.clearTimeout(resting);
    window.clearTimeout(leaving);
    card?.remove();
    card = null;
  };
  const leaveCard = () => {
    window.clearTimeout(resting);
    window.clearTimeout(leaving);
    leaving = window.setTimeout(closeCard, LEAVE_MS);
  };
  const restOn = (b: MapBox) => {
    closeCard();
    if (held || naming) return;
    resting = window.setTimeout(() => {
      const s = tree.sections[b.id];
      const body = s && !held && !naming ? sectionBody(text, s) : "";
      if (!body) return;
      card = document.createElement("div");
      card.className = "anur-map-card";
      card.addEventListener("pointerenter", () => {
        window.clearTimeout(leaving);
      });
      card.addEventListener("pointerleave", leaveCard);
      root.append(card);
      options.card?.(card, body, b);
      placeCard(b);
    }, HOVER_MS);
  };
  /** Under its box, or above it where there's more room, inside the map. */
  const placeCard = (b: MapBox) => {
    if (!card) return;
    const top = (b.y - b.h / 2) * view.scale + view.y;
    const bottom = (b.y + b.h / 2) * view.scale + view.y;
    const above = top > root.clientHeight - bottom;
    const room = Math.max(0, (above ? top : root.clientHeight - bottom) - 16);
    card.style.maxHeight = `${String(Math.min(280, room))}px`;
    const x = b.x * view.scale + view.x - card.offsetWidth / 2;
    card.style.left = `${String(Math.max(8, Math.min(x, root.clientWidth - card.offsetWidth - 8)))}px`;
    if (above) card.style.bottom = `${String(root.clientHeight - top + 8)}px`;
    else card.style.top = `${String(bottom + 8)}px`;
  };

  const fit = () => {
    const { boxes } = drawn;
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (boxes.length === 0 || width === 0 || height === 0) return;
    fitted = true;
    moved = false;
    const minX = Math.min(...boxes.map((b) => b.x - b.w / 2));
    const maxX = Math.max(...boxes.map((b) => b.x + b.w / 2));
    const minY = Math.min(...boxes.map((b) => b.y - b.h / 2));
    const maxY = Math.max(...boxes.map((b) => b.y + b.h / 2));
    const scale = Math.min(
      1,
      (width - FIT_PAD * 2) / (maxX - minX),
      (height - FIT_PAD * 2) / (maxY - minY),
    );
    const least = Math.max(ZOOM_MIN, options.minFitScale ?? ZOOM_MIN);
    view.scale = Math.max(least, scale);
    const title = boxes[0];
    const [cx, cy] =
      scale < least && title ? [title.x, title.y] : [(minX + maxX) / 2, (minY + maxY) / 2];
    view.x = width / 2 - cx * view.scale;
    view.y = height / 2 - cy * view.scale;
    place();
  };

  // Drag the background to pan; pinch or ⌘/Ctrl + wheel to zoom, at the pointer.
  let drag: { x: number; y: number } | null = null;
  let pressed = { x: 0, y: 0 };
  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest(".anur-map-box, .anur-map-card, .anur-map-crumb")) return;
    pressed = { x: e.clientX, y: e.clientY };
    drag = { x: e.clientX - view.x, y: e.clientY - view.y };
    root.setPointerCapture(e.pointerId);
    root.classList.add("panning");
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    moved = true;
    closeCard();
    view.x = e.clientX - drag.x;
    view.y = e.clientY - drag.y;
    place();
  };
  const up = (e: PointerEvent) => {
    // A click on empty map lets go of the picked box.
    if (drag && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < DRAG_PX) select(null);
    drag = null;
    root.classList.remove("panning");
  };
  const wheel = (e: WheelEvent) => {
    // A long card scrolls itself.
    if (card?.contains(e.target as Node)) return;
    e.preventDefault();
    closeCard();
    if (held?.on) return;
    moved = true;
    if (!e.ctrlKey && !e.metaKey) {
      view.x -= e.deltaX;
      view.y -= e.deltaY;
      place();
      return;
    }
    const r = root.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, view.scale * Math.exp(-e.deltaY / 200)));
    view.x = px - ((px - view.x) * next) / view.scale;
    view.y = py - ((py - view.y) * next) / view.scale;
    view.scale = next;
    place();
  };
  root.addEventListener("pointerdown", down);
  root.addEventListener("pointermove", move);
  root.addEventListener("pointerup", up);
  root.addEventListener("wheel", wheel, { passive: false });
  // A host that was hidden when drawn (a closed sidebar) fits once it has a size.
  const sized = new ResizeObserver(() => {
    if (root.clientWidth === 0) return;
    if (guessed) render();
    if (!fitted || !moved) fit();
  });
  sized.observe(root);

  const update = (next: string, name?: string) => {
    const other = name !== undefined && name !== fileName;
    // The map's own edit coming back: it's drawn already.
    if (!other && next === text) return;
    if (held) letGo();
    if (other) {
      fileName = name;
      folded.clear();
      fitted = false;
      picked = null;
      branch = null;
      naming = null;
    }
    const before = tree;
    text = next;
    tree = treeOf(next);
    if (!other) follow(matchSections(before, tree), before);
    render();
  };

  render();
  return {
    update,
    fit,
    destroy: () => {
      naming = null;
      if (held) letGo();
      closeCard();
      sized.disconnect();
      root.remove();
    },
    layout: () => drawn,
    selected: () => boxOf(picked),
    select,
    focusBranch,
    add,
    rename,
    remove,
    mark,
  };
}
