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
import { provideActions, type ActionResult } from "./actions.ts";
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
  };
}
