import { anur } from "../../bridge.ts";

/** An empty Excalidraw scene, as Excalidraw saves one. */
const BLANK_SCENE = JSON.stringify({
  type: "excalidraw",
  version: 2,
  source: "anur",
  elements: [],
  appState: { viewBackgroundColor: "#ffffff" },
  files: {},
});

/**
 * A blank drawing beside the doc at `near`, named `name`, as the page's / and a
 * map box's Add sketch make one: its path, and the embed that shows it.
 */
export async function newDrawing(
  near: string,
  name: string,
): Promise<{ path: string; embed: string } | { reason: string }> {
  const r = await anur.call("drawing:create", { near, name, scene: BLANK_SCENE });
  if (r.kind !== "created") return { reason: r.reason };
  return { path: r.path, embed: `![[${r.path.split("/").pop() ?? r.path}]]` };
}

/** Opens a drawing in a new tab beside, to draw on. */
export const openDrawing = (path: string) => {
  window.dispatchEvent(new CustomEvent("anur:open-path", { detail: { path, newTab: true } }));
};
