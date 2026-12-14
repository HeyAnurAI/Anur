/**
 * The pure part of an agent acting on its pages (web-act.ts): the numbered list
 * of what can be clicked or typed into, and the keys it may press.
 */

/** One element on the page an agent can act on, numbered as `ref` until the page changes. */
export type PageElement = {
  ref: number;
  role: string;
  name: string;
  value: string;
  password: boolean;
  /** Out of view: an action scrolls to it first. */
  off: boolean;
};

/** At most this many elements are listed, in the page's order. */
export const MAX_ELEMENTS = 200;

/**
 * Lists the page's elements in a world of Anur's own, keeping them by number
 * there for the next action: the page's scripts can't see the list or change it.
 */
export const ELEMENTS_JS = `(() => {
  const sel = 'a[href],button,input:not([type=hidden]),textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=option],[role=combobox],[role=textbox],[role=grid] [role=row],[role=treegrid] [role=row],[role=listbox] [role=option],[contenteditable=""],[contenteditable=true]';
  const out = [];
  const refs = [];
  // In page order, into open shadow roots too: web components (MDN's, GitHub's) keep theirs there.
  const found = [];
  let seen = 0;
  // A field drawn as a plain focusable box until clicked, as Linear's comment box is: the
  // editor only appears once it has focus. The text cursor over it says it takes typing.
  const lazyField = (el) => {
    const t = el.getAttribute("tabindex");
    return t !== null && Number(t) >= 0 && !el.matches(sel) && getComputedStyle(el).cursor === "text"
      && !el.closest('[contenteditable=""],[contenteditable=true]');
  };
  const walk = (root) => {
    for (const el of root.querySelectorAll("*")) {
      if (++seen > 50000 || found.length >= ${String(MAX_ELEMENTS)} * 3) return;
      if (el.matches(sel) || lazyField(el)) found.push(el);
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(document);
  // A field with no name of its own often shows its hint from inside, as an editor's empty line does.
  const hint = (el) => {
    const h = el.matches("[placeholder],[data-placeholder],[aria-placeholder],[data-empty-text]") ? el
      : el.querySelector("[placeholder],[data-placeholder],[aria-placeholder],[data-empty-text]");
    return h ? h.getAttribute("placeholder") || h.getAttribute("data-placeholder")
      || h.getAttribute("aria-placeholder") || h.getAttribute("data-empty-text") || "" : "";
  };
  for (const el of found) {
    if (refs.length >= ${String(MAX_ELEMENTS)}) break;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute("type") || "").toLowerCase();
    const field = tag === "input" || tag === "textarea";
    const role = el.getAttribute("role") || (tag === "a" ? "link"
      : tag === "button" || tag === "summary" ? "button"
      : tag === "select" ? "select"
      : tag === "textarea" ? "textbox"
      : tag === "input" ? (type === "checkbox" || type === "radio" ? type
        : type === "submit" || type === "button" || type === "reset" ? "button" : "textbox")
      : el.isContentEditable || lazyField(el) ? "textbox" : "clickable");
    const box = role === "textbox" && !field;
    const name = (el.getAttribute("aria-label") || (field ? el.placeholder || el.getAttribute("name") || ""
      : box ? el.innerText.trim() || hint(el) : el.innerText)
      || el.title || el.getAttribute("alt") || "").replace(/\\s+/g, " ").trim().slice(0, 80);
    const value = field && type !== "password" ? String(el.value || "").slice(0, 40) : "";
    refs.push(el);
    out.push({ ref: refs.length, role, name, value, password: type === "password", off: r.bottom < 0 || r.top > innerHeight });
  }
  window.__anurRefs = refs;
  return out;
})()`;

/** The element `ref` names, scrolled into view: where to click, and what it is. */
export const elementAt = (ref: number) => `(() => {
  const el = (window.__anurRefs || [])[${String(ref - 1)}];
  if (!el || !el.isConnected) return null;
  el.scrollIntoView({ block: "center", inline: "center" });
  const r = el.getBoundingClientRect();
  const type = (el.getAttribute("type") || "").toLowerCase();
  return {
    x: r.left + r.width / 2,
    y: r.top + r.height / 2,
    password: type === "password",
    file: type === "file",
    // Only a control the browser itself disables: aria-disabled is often set on one that still
    // opens something, as Gmail's folded search does.
    disabled: el.disabled === true,
  };
})()`;

/** What focusing an element to type into it found: gone, a field, or something that takes no text. */
export type FocusFound = "gone" | "field" | "not-field" | "password";

/**
 * Focus `ref` and select what's in it, so typing replaces it. A box that becomes its
 * editor on focus (Linear's comment box) hands the focus on: whatever has it once that
 * settles is where the text goes, and it must take text.
 */
export const focusAt = (ref: number, replace: boolean, field = true) => `(async () => {
  const el = (window.__anurRefs || [])[${String(ref - 1)}];
  if (!el || !el.isConnected) return "gone";
  el.focus();
  if (!${String(field)}) return "field";
  return (${focusedFieldJs(replace)});
})()`;

/**
 * Whatever has the focus once it settles (a box may hand it to the editor it becomes),
 * selected when `replace`: a field, something that takes no text, or a password field.
 */
export const focusedFieldJs = (replace: boolean) => `(async () => {
  const takes = (x) => !!x && (x.isContentEditable || x.tagName === "TEXTAREA"
    || (x.tagName === "INPUT" && !/^(button|submit|reset|checkbox|radio|file|image|range|color|hidden)$/i.test(x.type)));
  const deep = () => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
  for (let i = 0; i < 8 && !takes(deep()); i++) await new Promise((r) => setTimeout(r, 75));
  const at = deep();
  if (!takes(at)) return "not-field";
  if (at.tagName === "INPUT" && at.type.toLowerCase() === "password") return "password";
  if (${String(replace)}) {
    if (typeof at.select === "function") at.select();
    else document.execCommand("selectAll");
  }
  return "field";
})()`;

/** A point on the page, in the screenshot's pixels (the page's own): what's there, or null off the page. */
export type AtPoint = { password: boolean; file: boolean; disabled: boolean; what: string } | null;

/** What's under a point an agent picked from a screenshot, through open shadow roots. */
export const pointAt = (x: number, y: number) => `(() => {
  const x = ${String(x)}, y = ${String(y)};
  if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
  let el = document.elementFromPoint(x, y);
  while (el && el.shadowRoot) { const inner = el.shadowRoot.elementFromPoint(x, y); if (!inner || inner === el) break; el = inner; }
  if (!el) return null;
  const field = el.closest("input,button,select,textarea") || el;
  const type = (field.getAttribute("type") || "").toLowerCase();
  const name = (field.getAttribute("aria-label") || field.getAttribute("placeholder") || field.innerText || "")
    .replace(/\\s+/g, " ").trim().slice(0, 60);
  return {
    password: field.tagName === "INPUT" && type === "password",
    file: field.tagName === "INPUT" && type === "file",
    disabled: field.disabled === true,
    what: field.tagName.toLowerCase() + (name ? ' "' + name + '"' : ""),
  };
})()`;

/** A point the agent gave, as whole pixels: both x and y, never negative; else null. */
export function pointOf(a: { x?: unknown; y?: unknown }): { x: number; y: number } | null {
  const ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
  return ok(a.x) && ok(a.y) ? { x: Math.round(a.x), y: Math.round(a.y) } : null;
}

/**
 * A page opened in the last 10 seconds may still be drawing what it fetched (Linear
 * shows "Loading…" after its load event): wait for it to stop changing before it's
 * read. An older page is read at once.
 */
export const settledJs = () =>
  `(performance.now() < 10000 ? ${quietJs(0, 4000)} : Promise.resolve(true))`;

/**
 * Resolves once the page has stopped changing: no change for 400 ms, waiting at
 * least `min` ms for what an action set off to start, and never more than `max`.
 */
export const quietJs = (min: number, max: number) => `new Promise((done) => {
  let still;
  const end = () => { clearTimeout(still); watch.disconnect(); done(true); };
  const watch = new MutationObserver(() => { clearTimeout(still); still = setTimeout(end, 400); });
  watch.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  setTimeout(() => { still = setTimeout(end, 400); }, ${String(min)});
  setTimeout(end, ${String(max)});
})`;

/** The elements as the agent reads them: one line each, `[ref] role "name"`. */
export function elementLines(elements: readonly PageElement[]): string {
  if (elements.length === 0) return "No elements to act on.";
  return elements
    .map((e) =>
      [
        `[${String(e.ref)}] ${e.role}`,
        e.name ? ` "${e.name}"` : "",
        e.value ? ` = "${e.value}"` : "",
        e.password ? " (password)" : "",
        e.off ? " (out of view)" : "",
      ].join(""),
    )
    .join("\n");
}

/** A key as Chromium's DevTools protocol sends it: its name, code, key code, and any text. */
export type Key = { key: string; code: string; vk: number; text?: string };

/** The keys an agent may press, by the names it may give. */
export const KEYS: Record<string, Key> = {
  enter: { key: "Enter", code: "Enter", vk: 13, text: "\r" },
  tab: { key: "Tab", code: "Tab", vk: 9 },
  escape: { key: "Escape", code: "Escape", vk: 27 },
  backspace: { key: "Backspace", code: "Backspace", vk: 8 },
  delete: { key: "Delete", code: "Delete", vk: 46 },
  space: { key: " ", code: "Space", vk: 32, text: " " },
  arrowup: { key: "ArrowUp", code: "ArrowUp", vk: 38 },
  arrowdown: { key: "ArrowDown", code: "ArrowDown", vk: 40 },
  arrowleft: { key: "ArrowLeft", code: "ArrowLeft", vk: 37 },
  arrowright: { key: "ArrowRight", code: "ArrowRight", vk: 39 },
  pageup: { key: "PageUp", code: "PageUp", vk: 33 },
  pagedown: { key: "PageDown", code: "PageDown", vk: 34 },
  home: { key: "Home", code: "Home", vk: 36 },
  end: { key: "End", code: "End", vk: 35 },
};

/** A key the agent named: null for one it may not press. */
export const keyOf = (raw: unknown): Key | null =>
  typeof raw === "string" ? (KEYS[raw.toLowerCase().replace(/[\s_-]/g, "")] ?? null) : null;

export const ACTIONS = [
  "click",
  "type",
  "press",
  "scroll",
  "navigate",
  "back",
  "forward",
  "reload",
] as const;
export type WebAction = (typeof ACTIONS)[number];
export const isAction = (raw: unknown): raw is WebAction =>
  typeof raw === "string" && (ACTIONS as readonly string[]).includes(raw);
