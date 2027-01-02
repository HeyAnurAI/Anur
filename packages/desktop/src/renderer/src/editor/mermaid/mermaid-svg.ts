/**
 * A Mermaid diagram drawn to SVG in Anur's colours and the app's theme, for the page's diagrams
 * and the map's boxes alike. Mermaid loads only when the first diagram draws.
 */
import { mermaidColours } from "./mermaid-theme.ts";

let loaded: Promise<typeof import("mermaid").default> | null = null;
let ids = 0;

function mermaid(dark: boolean) {
  loaded ??= import("mermaid").then((m) => m.default);
  return loaded.then((m) => {
    m.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      themeVariables: mermaidColours(dark),
      fontFamily: "Avenir Next, Avenir, sans-serif",
    });
    return m;
  });
}

export const isDark = () => {
  const forced = document.documentElement.dataset.theme;
  return forced ? forced === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
};

/** Calls `redraw` when the theme flips: Anur's own setting, or the system's. Returns the way to stop. */
export function onThemeChange(redraw: () => void): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let was = isDark();
  const check = () => {
    if (isDark() === was) return;
    was = isDark();
    redraw();
  };
  media.addEventListener("change", check);
  const watch = new MutationObserver(check);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => {
    media.removeEventListener("change", check);
    watch.disconnect();
  };
}

/** The diagram's SVG in the theme now; rejects with Mermaid's error when it doesn't parse. */
export async function mermaidSvg(source: string): Promise<string> {
  const id = `anur-mermaid-${String(++ids)}`;
  try {
    const m = await mermaid(isDark());
    return (await m.render(id, source)).svg;
  } catch (e) {
    // Mermaid leaves its error drawing in the page.
    document.getElementById(`d${id}`)?.remove();
    throw e;
  }
}
