/**
 * An Excalidraw scene drawn to SVG, as the page's embedded drawings and the
 * map's boxes show one: no background, in the theme asked for.
 */
export async function sceneSvg(sceneJson: string, dark: boolean): Promise<SVGSVGElement> {
  const scene = JSON.parse(sceneJson) as {
    elements?: unknown[];
    appState?: Record<string, unknown>;
    files?: unknown;
  };
  // Excalidraw's own types don't resolve here: the one call used, typed.
  const { exportToSvg } = (await import("@excalidraw/excalidraw")) as unknown as {
    exportToSvg: (opts: Record<string, unknown>) => Promise<SVGSVGElement>;
  };
  const svg = await exportToSvg({
    elements: scene.elements ?? [],
    appState: { ...(scene.appState ?? {}), exportBackground: false, exportWithDarkMode: dark },
    files: scene.files ?? {},
    exportPadding: 16,
  });
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  return svg;
}
