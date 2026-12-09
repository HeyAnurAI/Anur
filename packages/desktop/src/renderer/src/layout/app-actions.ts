/**
 * The actions that belong to the app as a whole, not to a map: its theme, the
 * map's look, which view and which panel show. The Mac app and the web map each
 * say how they show a view or a panel; the rest is the same on both.
 */
import { applyTheme, saveTheme, type ThemePref } from "../regions/theme-pref.ts";
import {
  MAP_CANVASES,
  MAP_PATTERNS,
  saveMapBackground,
  saveMapCanvas,
} from "../regions/map-background-pref.ts";
import { saveMapShape } from "../regions/map-shape-pref.ts";
import { saveMapStyle } from "../regions/map-style-pref.ts";
import { hearTold } from "./action-told.ts";
import { warmIntent } from "./intent.ts";
import { boxesNamed, seenNow } from "./action-match.ts";
import { actionById, provideActions, runActions, type ActionResult } from "./actions.ts";
import { anur } from "../bridge.ts";
import type { PanelFace } from "./panel-face.ts";

const done = (says: string): ActionResult => ({ ok: true, says });

export function provideAppActions(own: {
  /** Show the map or the page; left out where there is only a map. */
  showView?: (view: "map" | "page") => void;
  /** Open the right panel on this face. */
  showPanel?: (face: PanelFace) => void;
  /** Make a doc of this name at the folder's top and open it as a map; left out where docs aren't made. */
  newMap?: (name: string) => void;
}): () => void {
  const store = window.localStorage;
  const unhear = hearTold();
  // An agent asked for an action (`anur_run_action`): run as a told line's is, its boxes found by name.
  const unasked = anur.on("actions:run", (ask) => {
    const seen = seenNow();
    const spec = actionById(ask.action);
    const found = ask.boxes.map((name) => boxesNamed(name, seen));
    const missing = ask.boxes.find((_, i) => !found[i] || "many" in (found[i] ?? {}));
    const targets = found.flatMap((f) => (f && "ids" in f ? f.ids : []));
    const done: ActionResult = !spec
      ? { ok: false, why: `There is no action ${ask.action}.` }
      : missing !== undefined
        ? { ok: false, why: `No one box on the map is named "${missing}".` }
        : spec.target === "boxes" && !targets.length && !seen.picked.length
          ? { ok: false, why: `${spec.name} needs a box: name one in boxes.` }
          : runActions([
              {
                id: spec.id,
                ...(ask.value === null ? {} : { value: ask.value }),
                ...(ask.text === null ? {} : { text: ask.text }),
                ...(spec.target === "boxes"
                  ? { targets: targets.length ? targets : [...seen.picked] }
                  : {}),
              },
            ]);
    if (done.ok) {
      const acted = targets.length ? targets : spec?.target === "boxes" ? [...seen.picked] : [];
      // Said in the map's note, the boxes it acted on marked, and named for voice mode's bar.
      window.dispatchEvent(
        new CustomEvent("anur:action-said", { detail: { says: done.says, ask: acted } }),
      );
      window.dispatchEvent(
        new CustomEvent("anur:action-ran", {
          detail: {
            ids: acted,
            names: acted.flatMap((id) => seen.boxes.find((b) => b.id === id)?.name ?? []),
          },
        }),
      );
    }
    void anur.call("actions:done", {
      id: ask.id,
      ok: done.ok,
      says: done.ok ? done.says : done.why,
    });
  });
  warmIntent();
  const off = provideActions({
    "theme.set": ({ value }) => {
      const pref = (value ?? "system") as ThemePref;
      saveTheme(store, pref);
      applyTheme(pref);
      return done(
        pref === "system" ? "The system's theme" : `${pref === "dark" ? "Dark" : "Light"} mode`,
      );
    },
    "canvas.color": ({ value }) => {
      const c = MAP_CANVASES.find((x) => x === value);
      if (!c) return { ok: false, why: "No such canvas." };
      saveMapCanvas(store, c);
      return done(`Canvas: ${c}`);
    },
    "canvas.pattern": ({ value }) => {
      const p = value === "none" ? "none" : MAP_PATTERNS.find((x) => x === value);
      if (!p) return { ok: false, why: "No such pattern." };
      saveMapBackground(store, p);
      return done(p === "none" ? "No pattern" : `Canvas: ${p}`);
    },
    "map.drawn": ({ value }) => {
      saveMapStyle(store, value === "hand" ? "hand" : "clean");
      return done(value === "hand" ? "Hand-drawn" : "Clean");
    },
    "map.shape": ({ value }) => {
      saveMapShape(store, value === "lines" ? "lines" : "pills");
      return done(value === "lines" ? "Lines" : "Pills");
    },
    ...(own.showView
      ? {
          "view.show": ({ value }) => {
            own.showView?.(value === "page" ? "page" : "map");
            return done(value === "page" ? "Page" : "Map");
          },
        }
      : {}),
    ...(own.newMap
      ? {
          "doc.new": ({ text }) => {
            if (!text) return { ok: false, why: "A new map needs a name." };
            own.newMap?.(text);
            return done(`New map: ${text}`);
          },
        }
      : {}),
    ...(own.showPanel
      ? {
          "panel.show": ({ value }) => {
            const face: PanelFace =
              value === "style" ? "style" : value === "view" ? "view" : "chat";
            own.showPanel?.(face);
            return done(face === "chat" ? "Chat" : face === "style" ? "Style" : "View");
          },
        }
      : {}),
  });
  return () => {
    off();
    unhear();
    unasked();
  };
}
