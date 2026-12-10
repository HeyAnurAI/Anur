/**
 * The web's right-click menu, in place of the browser's: `menu:popup` draws
 * the same items the Mac app shows natively, where the pointer last was.
 */
import type { MenuEntry } from "../../desktop/src/shared/ipc-contract.ts";

let at = { x: 0, y: 0 };
document.addEventListener(
  "contextmenu",
  (e) => {
    at = { x: e.clientX, y: e.clientY };
  },
  true,
);
document.addEventListener(
  "pointerdown",
  (e) => {
    at = { x: e.clientX, y: e.clientY };
  },
  true,
);

/** An Electron accelerator as the Mac writes it: CmdOrCtrl+Enter is ⌘↵. */
const keyLabel = (key: string) =>
  key
    .split("+")
    .map(
      (k) =>
        ({ CmdOrCtrl: "⌘", Shift: "⇧", Alt: "⌥", Enter: "↵", Backspace: "⌫", Tab: "⇥" })[k] ?? k,
    )
    .join("");

let close: (() => void) | null = null;

export function popupMenu(
  items: MenuEntry[],
  place?: { x: number; y: number },
): Promise<{ id: string | null }> {
  if (place) at = place;
  close?.();
  return new Promise((resolve) => {
    const layers: HTMLElement[] = [];
    const done = (id: string | null) => {
      for (const l of layers) l.remove();
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", blur);
      close = null;
      resolve({ id });
    };
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest(".web-ctx-menu")) done(null);
    };
    /** The button each open submenu came from, so ← goes back to it. */
    const openers: HTMLButtonElement[] = [];
    const buttons = (layer: HTMLElement | undefined) =>
      [...(layer?.querySelectorAll<HTMLButtonElement>("button") ?? [])].filter((b) => !b.disabled);
    // As a Mac menu: ↑↓ move, ↵ or → open or pick, ← and Esc go back.
    const key = (e: KeyboardEvent) => {
      const keys = ["Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " "];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const layer = layers.at(-1);
      const list = buttons(layer);
      const now = list.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "Escape") done(null);
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const n = list.length;
        const next =
          now < 0
            ? e.key === "ArrowDown"
              ? 0
              : n - 1
            : (now + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
        list[next]?.focus();
      } else if (e.key === "ArrowLeft") {
        if (layers.length > 1) {
          layers.pop()?.remove();
          openers.pop()?.focus();
        }
      } else {
        const b = list[now];
        if (!b) return;
        const sub = b.getAttribute("aria-haspopup") === "menu";
        if (e.key === "ArrowRight" && !sub) return;
        b.click();
        if (sub) {
          openers.push(b);
          buttons(layers.at(-1))[0]?.focus();
        }
      }
    };
    const blur = () => {
      done(null);
    };

    /** One menu panel at (x, y), kept on screen; `depth` drops deeper submenus when another opens. */
    const panel = (entries: MenuEntry[], x: number, y: number, depth: number, beside?: DOMRect) => {
      while (layers.length > depth) layers.pop()?.remove();
      const el = document.createElement("div");
      el.className = "web-ctx-menu";
      el.setAttribute("role", "menu");
      for (const item of entries) {
        if ("separator" in item) {
          el.appendChild(document.createElement("hr"));
          continue;
        }
        const b = document.createElement("button");
        b.type = "button";
        const check = document.createElement("span");
        check.className = "web-ctx-check";
        const label = document.createElement("span");
        label.className = "web-ctx-label";
        label.textContent = item.label;
        const end = document.createElement("span");
        end.className = "web-ctx-key";
        b.append(check, label, end);
        if ("submenu" in item) {
          b.setAttribute("aria-haspopup", "menu");
          end.textContent = "›";
          const open = () => {
            const r = b.getBoundingClientRect();
            panel(item.submenu, r.right - 2, r.top - 5, depth + 1, r);
          };
          b.addEventListener("pointerenter", () => {
            b.focus();
            open();
          });
          b.addEventListener("click", open);
        } else {
          b.setAttribute("role", item.checked === undefined ? "menuitem" : "menuitemcheckbox");
          if (item.checked !== undefined) b.setAttribute("aria-checked", String(item.checked));
          check.textContent = item.checked ? "✓" : "";
          if (item.key) end.textContent = keyLabel(item.key);
          b.disabled = item.enabled === false;
          b.addEventListener("pointerenter", () => {
            b.focus();
            while (layers.length > depth + 1) layers.pop()?.remove();
            openers.length = Math.min(openers.length, depth);
          });
          b.addEventListener("click", () => {
            done(item.id);
          });
        }
        el.appendChild(b);
      }
      document.body.appendChild(el);
      layers.push(el);
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const left =
        x + w <= window.innerWidth - 4
          ? x
          : beside
            ? beside.left - w + 2
            : window.innerWidth - w - 4;
      el.style.left = `${String(Math.max(4, left))}px`;
      el.style.top = `${String(Math.max(4, Math.min(y, window.innerHeight - h - 4)))}px`;
    };

    panel(items, at.x, at.y, 0);
    close = () => {
      done(null);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("blur", blur);
  });
}
