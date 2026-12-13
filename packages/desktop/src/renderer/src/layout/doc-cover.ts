/**
 * A doc whose file is renamed closes and opens again under its new name: for a
 * moment there was nothing on screen, then the map jumped from a corner to its
 * place (2026-12-13). Until it is back where it was, a still copy of it and of
 * the side panel stays over them.
 */

/** The parts that are built again, and how each tells that it looks as it did. */
const PARTS: { part: string; place: (root: Element) => string; stillMs: number }[] = [
  { part: ".center", place: docPlace, stillMs: 150 },
  // Its parts are read one after another, the last a third of a second on.
  { part: ".right-sidebar", place: panelPlace, stillMs: 350 },
];
// `stillMs`: back, but not as it was (a name's new width moves the map), it is shown once it
// has held still this long.
/** The longest a still copy stays: what's under it is the truth, however it looks. */
const MOST_MS = 800;

const at = (el: Element | null | undefined) => {
  const r = el?.getBoundingClientRect();
  return r ? `${String(Math.round(r.x))},${String(Math.round(r.y))}` : "";
};

/** Where the doc is drawn in `root`, or "" while it isn't. */
function docPlace(root: Element): string {
  const front = root.querySelector(".doc-tab.front");
  if (front?.querySelector(":scope > .map")) {
    const boxes = front.querySelectorAll(".map-box");
    return boxes.length > 0 ? `map ${at(boxes[0])} ${at(boxes[boxes.length - 1])}` : "";
  }
  const line = front?.querySelector(".cm-line");
  return line ? `page ${at(line)} ${at(front?.querySelector(".cm-content"))}` : "";
}

/** The panel's lines, counted: its parts are read again one by one, and its name changes. */
function panelPlace(root: Element): string {
  return String((root as HTMLElement).innerText.split("\n").filter((l) => l.trim()).length);
}

/** A copy of `el` as it looks now, over it: no clicks, no focus, nothing read aloud. */
function still(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  const r = el.getBoundingClientRect();
  copy.classList.add("doc-cover");
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.style.left = `${String(r.left)}px`;
  copy.style.top = `${String(r.top)}px`;
  copy.style.width = `${String(r.width)}px`;
  copy.style.height = `${String(r.height)}px`;
  el.parentElement?.append(copy);
  // What a copy doesn't carry: how far each part is scrolled, and what is typed in a box.
  const copies = copy.querySelectorAll("*");
  el.querySelectorAll("*").forEach((from, i) => {
    const to = copies[i];
    if (!to) return;
    if (from.scrollTop) to.scrollTop = from.scrollTop;
    if (from.scrollLeft) to.scrollLeft = from.scrollLeft;
    if (
      (from instanceof HTMLTextAreaElement && to instanceof HTMLTextAreaElement) ||
      (from instanceof HTMLInputElement && to instanceof HTMLInputElement)
    )
      to.value = from.value;
  });
  return copy;
}

/** Cover the doc and the side panel; the answer lets go of each once it is back. */
export function coverDoc(): () => void {
  const covers = PARTS.flatMap(({ part, place, stillMs }) => {
    const el = document.querySelector<HTMLElement>(`${part}:not(.doc-cover)`);
    return el && el.getBoundingClientRect().width > 0
      ? [{ part, place, stillMs, was: place(el), copy: still(el) }]
      : [];
  });
  return () => {
    for (const { part, place, stillMs, was, copy } of covers) {
      let last = "";
      let stillSince = performance.now();
      const done = () => {
        window.clearTimeout(limit);
        copy.remove();
      };
      // On its own timer too: a window behind others draws no frames.
      const limit = window.setTimeout(done, MOST_MS);
      const look = () => {
        if (!copy.isConnected) return;
        const el = document.querySelector(`${part}:not(.doc-cover)`);
        const now = el ? place(el) : "";
        const t = performance.now();
        if (now !== last) {
          last = now;
          stillSince = t;
        }
        if (now && (now === was || t - stillSince > stillMs)) done();
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }
  };
}
