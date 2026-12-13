import { readFile } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "../../vault/anur-folder.ts";

/** A page opened in an Anur tab: its address, its title, and when it was last shown. */
export type PageVisit = { url: string; title: string; at: number };

/** The most pages kept; the oldest go first. */
export const KEEP_PAGES = 1000;

/**
 * The pages a person's history offers for `words`: every word in the address or
 * title, newest first, one row an address. With no words, the newest.
 */
export function matchHistory(pages: readonly PageVisit[], words: string, limit = 8): PageVisit[] {
  const want = words.toLowerCase().split(/\s+/).filter(Boolean);
  return [...pages]
    .sort((a, b) => b.at - a.at)
    .filter((p) => {
      const hay = `${p.url} ${p.title}`.toLowerCase();
      return want.every((w) => hay.includes(w));
    })
    .slice(0, limit);
}

/**
 * The pages opened in Anur's tabs, this person's alone: kept in app support on
 * this Mac, never in a folder, never sent. Only pages that actually opened go in;
 * a link that sits in a doc doesn't.
 */
export class HistoryStore {
  private pages: PageVisit[] | null = null;

  constructor(private readonly appSupport: string) {}

  private get file() {
    return path.join(this.appSupport, "web-history.json");
  }

  async all(): Promise<PageVisit[]> {
    if (this.pages) return this.pages;
    try {
      const raw = JSON.parse(await readFile(this.file, "utf8")) as unknown;
      this.pages = Array.isArray(raw)
        ? raw.flatMap((p: Partial<PageVisit>) =>
            typeof p.url === "string" && typeof p.at === "number"
              ? [{ url: p.url, title: typeof p.title === "string" ? p.title : "", at: p.at }]
              : [],
          )
        : [];
    } catch {
      this.pages = [];
    }
    return this.pages;
  }

  /** A page opened at `url`: it moves to the front; anything but http(s) is left out. */
  async note(url: string, title = "", now = Date.now()): Promise<void> {
    if (!/^https?:\/\//i.test(url)) return;
    const was = (await this.all()).find((p) => p.url === url);
    const rest = (await this.all()).filter((p) => p.url !== url);
    this.pages = [{ url, title: title || was?.title || "", at: now }, ...rest].slice(0, KEEP_PAGES);
    await this.save();
  }

  /** The page at `url` named itself. */
  async retitle(url: string, title: string): Promise<void> {
    const all = await this.all();
    const page = all.find((p) => p.url === url);
    if (!page || page.title === title) return;
    page.title = title;
    await this.save();
  }

  async search(words: string, limit?: number): Promise<PageVisit[]> {
    return matchHistory(await this.all(), words, limit);
  }

  async clear(): Promise<void> {
    this.pages = [];
    await this.save();
  }

  private async save() {
    await writeFileAtomic(this.file, JSON.stringify(this.pages ?? []));
  }
}
