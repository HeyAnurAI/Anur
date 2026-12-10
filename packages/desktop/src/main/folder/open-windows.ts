import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { writeFileAtomic } from "../../vault/anur-folder.ts";

/**
 * The spaces open in windows when Anur last quit, the front one first, each
 * with where its window sat, so a restart opens each again in its own window,
 * in the same place. In app support, never the vault.
 */
const Bounds = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
export type WindowBounds = z.infer<typeof Bounds>;
/** A window that filled its screen (zoomed) or had a screen to itself; `bounds` is its size when it doesn't. */
const Filling = z.enum(["maximized", "fullscreen"]);
export type WindowFilling = z.infer<typeof Filling>;
export type OpenWindow = { folder: string; bounds: WindowBounds | null; filling?: WindowFilling };

const OpenWindows = z.object({
  windows: z
    .array(z.object({ folder: z.string(), bounds: Bounds.nullable(), filling: Filling.optional() }))
    .max(20),
});
const FILE = "open-windows.json";

/**
 * A remembered window as it fits a screen's usable area: one bigger than the screen (kept
 * from a larger display) is made its size and moved inside; one that fits is left where it was.
 */
export function fitted(b: WindowBounds, area: WindowBounds): WindowBounds {
  if (b.width <= area.width && b.height <= area.height) return b;
  const width = Math.min(b.width, area.width);
  const height = Math.min(b.height, area.height);
  const within = (at: number, size: number, from: number, room: number) =>
    Math.min(Math.max(at, from), from + room - size);
  return {
    x: within(b.x, width, area.x, area.width),
    y: within(b.y, height, area.y, area.height),
    width,
    height,
  };
}

export async function readOpenWindows(appSupportDir: string): Promise<OpenWindow[]> {
  try {
    const parsed = OpenWindows.safeParse(
      JSON.parse(await readFile(path.join(appSupportDir, FILE), "utf8")),
    );
    if (!parsed.success) return [];
    return parsed.data.windows.map(({ folder, bounds, filling }) => ({
      folder,
      bounds,
      ...(filling ? { filling } : {}),
    }));
  } catch {
    return [];
  }
}

export async function saveOpenWindows(appSupportDir: string, open: OpenWindow[]): Promise<void> {
  const seen = new Set<string>();
  const windows = open.filter((w) => !seen.has(w.folder) && seen.add(w.folder)).slice(0, 20);
  await mkdir(appSupportDir, { recursive: true, mode: 0o700 });
  await writeFileAtomic(
    path.join(appSupportDir, FILE),
    `${JSON.stringify({ windows }, null, 2)}\n`,
  );
}
