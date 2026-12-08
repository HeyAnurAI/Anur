import { randomBytes } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";

/**
 * An HTML file in the folder, shown as the page it is (a mock, a deck, an
 * export), in a frame boxed off from Anur. The frame gets the file from an
 * address of its own, `anur-page://<a random name>/<its path in the folder>`,
 * never from Anur's own page, so:
 *
 * - it has none of Anur: no preload, no `anur`, another origin, and the
 *   frame is sandboxed with scripts only (no forms, pop-ups or navigation
 *   of the window);
 * - it reaches nothing outside the folder: its policy lets it load only
 *   what sits in the folder with it (pictures, styles, scripts, fonts,
 *   sound and video), and its fetches, pictures, fonts, forms and links
 *   to the network are all refused, so a page a teammate pushed has
 *   nothing of the person's to read and no ordinary way to send it. The
 *   window also keeps WebRTC off UDP (index.ts), the one thing the policy
 *   doesn't name;
 * - it reads nothing hidden: no dot-file or dot-folder (`.git`, `.anur`,
 *   `.env`), nothing reached through a link out of the folder.
 */
export const PAGE_SCHEME = "anur-page";

export const isWebPage = (p: string) => /\.html?$/i.test(p);

/** What a page may load from the folder, by ending, and how it's served. */
const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

/** Sent with every page: only the folder's own files, nothing from or to the network. */
export const PAGE_POLICY = [
  "sandbox allow-scripts",
  "default-src 'none'",
  `img-src ${PAGE_SCHEME}: data: blob:`,
  `media-src ${PAGE_SCHEME}: data: blob:`,
  `style-src ${PAGE_SCHEME}: 'unsafe-inline'`,
  `font-src ${PAGE_SCHEME}: data:`,
  `script-src ${PAGE_SCHEME}: 'unsafe-inline'`,
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** A file bigger than this isn't a page to show. */
export const MAX_PAGE_BYTES = 30 * 1024 * 1024;

export type Served = { file: string; type: string; page: boolean };

/** The addresses given out for folders' pages, and the files they stand for. */
export class WebPages {
  private readonly roots = new Map<string, string>();
  private readonly names = new Map<string, string>();

  /** The address `rel`, a page in the folder at `root`, is shown from. */
  open(root: string, rel: string): string {
    let name = this.names.get(root);
    if (!name) {
      // Not the folder's path: a page learns nothing of where it sits on the Mac.
      name = randomBytes(12).toString("hex");
      this.names.set(root, name);
      this.roots.set(name, root);
    }
    return `${PAGE_SCHEME}://${name}/${rel.split("/").map(encodeURIComponent).join("/")}`;
  }

  /** The file an address stands for; null unless it's a file a page may load, inside its folder. */
  async fileFor(url: string): Promise<Served | null> {
    let at: URL;
    try {
      at = new URL(url);
    } catch {
      return null;
    }
    const root = at.protocol === `${PAGE_SCHEME}:` ? this.roots.get(at.hostname) : undefined;
    if (!root) return null;
    let parts: string[];
    try {
      parts = at.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    } catch {
      return null;
    }
    // Nothing hidden, and no step up or sideways out of the folder.
    if (parts.length === 0 || parts.some((p) => p.startsWith(".") || /[/\\\0]/.test(p)))
      return null;
    const type = TYPES[path.extname(parts.at(-1) ?? "").toLowerCase()];
    if (!type) return null;
    try {
      // As the disk has it: a link inside the folder that points out of it is refused.
      const [file, top] = await Promise.all([realpath(path.join(root, ...parts)), realpath(root)]);
      if (!file.startsWith(top + path.sep)) return null;
      if (
        path
          .relative(top, file)
          .split(path.sep)
          .some((p) => p.startsWith("."))
      )
        return null;
      const info = await stat(file);
      if (!info.isFile() || info.size > MAX_PAGE_BYTES) return null;
      return { file, type, page: type.startsWith("text/html") };
    } catch {
      return null;
    }
  }
}
