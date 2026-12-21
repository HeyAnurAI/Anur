import { estimateSize, mapLayout, type BoxKind, type MapBox, type MapLayout } from "./layout.ts";

export type DrawOptions = {
  /** The note's file name, which names a title with no heading. */
  fileName?: string;
  /** A box was clicked: jump to its heading, say. */
  onBox?: (box: MapBox) => void;
  /** Builds extra buttons on a box's hover, such as "Ask on this in Anur". */
  boxActions?: (box: MapBox) => { label: string; run: () => void }[];
};

export type MapHandle = {
  /** Redraws from new Markdown, keeping what's folded and where the view is. */
  update: (markdown: string, fileName?: string) => void;
  /** Centres the map in its host at a scale that fits, up to 100%. */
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

/** Draws `markdown` as Anur's mind map in `host`, read-only. Needs `map.css`. */
export function drawMap(host: HTMLElement, markdown: string, options: DrawOptions = {}): MapHandle {
  const root = document.createElement("div");
  root.className = "anur-map";
  const plane = document.createElement("div");
  plane.className = "anur-map-plane";
  root.append(plane);
  host.append(root);

  let text = markdown;
  let fileName = options.fileName;
  let drawn: MapLayout = { boxes: [], lines: [] };
  const folded = new Set<number>();
  const view = { x: 0, y: 0, scale: 1 };
  let fitted = false;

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
    // Rounded up, or a name exactly as wide as its box wraps its last letter.
    const r = { w: Math.ceil(rect.width) + 1, h: Math.ceil(rect.height) };
    // A host not laid out yet (a closed sidebar) measures nothing: estimate, and don't keep it.
    if (r.w === 0) return estimateSize(name, kind);
    sizes.set(key, r);
    return r;
  };

  const render = () => {
    drawn = mapLayout(text, { ...(fileName ? { fileName } : {}), folded, size });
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
    const minX = Math.min(...boxes.map((b) => b.x - b.w / 2));
    const maxX = Math.max(...boxes.map((b) => b.x + b.w / 2));
    const minY = Math.min(...boxes.map((b) => b.y - b.h / 2));
    const maxY = Math.max(...boxes.map((b) => b.y + b.h / 2));
    const scale = Math.min(
      1,
      (width - FIT_PAD * 2) / (maxX - minX),
      (height - FIT_PAD * 2) / (maxY - minY),
    );
    view.scale = Math.max(ZOOM_MIN, scale);
    view.x = width / 2 - ((minX + maxX) / 2) * view.scale;
    view.y = height / 2 - ((minY + maxY) / 2) * view.scale;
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
    if (!fitted) fit();
  });
  sized.observe(root);

  render();
  return {
    update: (next, name) => {
      text = next;
      if (name !== undefined && name !== fileName) {
        fileName = name;
        folded.clear();
        fitted = false;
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
