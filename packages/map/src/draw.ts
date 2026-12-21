import {
  estimateSize,
  layoutSections,
  sectionsOf,
  type BoxKind,
  type MapBox,
  type MapLayout,
  type Sections,
} from "./layout.ts";

export type DrawOptions = {
  /** The note's file name, which names a title with no heading. */
  fileName?: string;
  /** A box was clicked: jump to its heading, say. */
  onBox?: (box: MapBox) => void;
  /** Builds extra buttons on a box's hover, such as "Ask on this in Anur". */
  boxActions?: (box: MapBox) => { label: string; run: () => void }[];
  /** The smallest scale `fit` picks, 0.2 unless set. A map too big for it is centred on its title. */
  minFitScale?: number;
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
};

const SVG = "http://www.w3.org/2000/svg";
const ZOOM_MIN = 0.2;
const ZOOM_MAX = 2;
/** Room round the map when it's fitted to its host. */
const FIT_PAD = 24;

/** What tells a section from the others when they move: its headings below the title, and its turn among namesakes. */
const keysOf = (sections: Sections) => {
  const seen = new Map<string, number>();
  return sections.map((s) => {
    const path = JSON.stringify(s.path.slice(1));
    const n = seen.get(path) ?? 0;
    seen.set(path, n + 1);
    return `${path}#${String(n)}`;
  });
};

/** Draws `markdown` as Anur's mind map in `host`, read-only. Needs `map.css`. */
export function drawMap(host: HTMLElement, markdown: string, options: DrawOptions = {}): MapHandle {
  const root = document.createElement("div");
  root.className = "anur-map";
  const plane = document.createElement("div");
  plane.className = "anur-map-plane";
  root.append(plane);
  host.append(root);

  let fileName = options.fileName;
  let sections = sectionsOf(markdown, fileName);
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
  const size = (name: string, kind: BoxKind) => {
    const key = `${kind}:${name}`;
    const known = sizes.get(key);
    if (known) return known;
    probe.classList.toggle("title", kind === "title");
    probe.classList.toggle("pill", kind === "pill");
    probe.textContent = name;
    const rect = probe.getBoundingClientRect();
    // A host not laid out (a closed sidebar) measures nothing: estimate, and don't keep it.
    if (rect.width === 0) {
      guessed = true;
      return estimateSize(name, kind);
    }
    // Rounded up, or a name exactly as wide as its box wraps its last letter.
    const r = { w: Math.ceil(rect.width) + 1, h: Math.ceil(rect.height) };
    sizes.set(key, r);
    return r;
  };

  const render = () => {
    guessed = false;
    drawn = layoutSections(sections, { folded, size });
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
    el.className = `anur-map-box${b.id === 0 ? " title" : ""}${b.pill ? " pill" : ""}${b.tint ? " tinted" : ""}`;
    if (b.tint) for (const [k, v] of Object.entries(b.tint)) el.style.setProperty(k, v);
    el.style.left = `${String(b.x)}px`;
    el.style.top = `${String(b.y)}px`;
    el.style.width = `${String(b.w)}px`;
    el.dataset["id"] = String(b.id);
    el.tabIndex = 0;
    const name = document.createElement("span");
    name.className = "anur-map-name";
    name.textContent = b.name;
    el.append(name);
    el.addEventListener("click", () => options.onBox?.(b));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") options.onBox?.(b);
    });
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
    if (b.under > 0 && b.id !== 0) {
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
  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest(".anur-map-box")) return;
    drag = { x: e.clientX - view.x, y: e.clientY - view.y };
    root.setPointerCapture(e.pointerId);
    root.classList.add("panning");
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    moved = true;
    view.x = e.clientX - drag.x;
    view.y = e.clientY - drag.y;
    place();
  };
  const up = () => {
    drag = null;
    root.classList.remove("panning");
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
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

  render();
  return {
    update: (next, name) => {
      const other = name !== undefined && name !== fileName;
      if (other) fileName = name;
      const before = sections;
      sections = sectionsOf(next, fileName);
      if (other) {
        folded.clear();
        fitted = false;
      } else if (sections.length !== before.length && folded.size > 0) {
        // Sections came or went, so a folded one may have moved: find it by its headings.
        // With as many as before, its place holds, even while its own heading is typed.
        const was = keysOf(before);
        const kept = new Set([...folded].map((i) => was[i]));
        folded.clear();
        keysOf(sections).forEach((k, i) => {
          if (kept.has(k)) folded.add(i);
        });
      }
      render();
    },
    fit,
    destroy: () => {
      sized.disconnect();
      root.remove();
    },
    layout: () => drawn,
  };
}
