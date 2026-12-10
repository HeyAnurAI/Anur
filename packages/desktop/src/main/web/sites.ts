import { readFile } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "../../vault/anur-folder.ts";

/** A site opened in an Anur tab: the origins it was opened on, and when last. */
export type Visit = { origins: string[]; at: number };

/** Second-level parts a country's domains sit under, as in example.co.uk. */
const UNDER_COUNTRY = /^(co|com|org|net|gov|ac|edu|ne|or)\.[a-z]{2}$/;

/** The site a host belongs to: app.linear.app → linear.app, www.bbc.co.uk → bbc.co.uk. */
export function siteOf(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, "").split(".");
  if (parts.length <= 2 || /^\d+$/.test(parts.at(-1) ?? "")) return parts.join(".");
  const two = parts.slice(-2).join(".");
  return UNDER_COUNTRY.test(two) ? parts.slice(-3).join(".") : two;
}

/** Whether a cookie's domain (".linear.app", "app.linear.app") is under `site`. */
export const cookieUnder = (domain: string, site: string) => {
  const host = domain.replace(/^\./, "").toLowerCase();
  return host === site || host.endsWith(`.${site}`);
};

/** Sites that still hold a cookie: signed in, as far as Anur can tell; newest first. */
export function signedIn(
  visits: Record<string, Visit>,
  cookieDomains: readonly string[],
): { site: string; at: number }[] {
  return Object.entries(visits)
    .filter(([site]) => cookieDomains.some((d) => cookieUnder(d, site)))
    .map(([site, v]) => ({ site, at: v.at }))
    .sort((a, b) => b.at - a.at);
}

/** The sites opened in Anur's tabs, kept in app support on this Mac only. */
export class VisitStore {
  private visits: Record<string, Visit> | null = null;

  constructor(private readonly appSupport: string) {}

  private get file() {
    return path.join(this.appSupport, "web-sites.json");
  }

  async all(): Promise<Record<string, Visit>> {
    if (this.visits) return this.visits;
    try {
      const raw = JSON.parse(await readFile(this.file, "utf8")) as Record<string, Partial<Visit>>;
      this.visits = {};
      for (const [site, v] of Object.entries(raw))
        if (Array.isArray(v.origins) && typeof v.at === "number")
          this.visits[site] = { origins: v.origins.filter((o) => typeof o === "string"), at: v.at };
    } catch {
      this.visits = {};
    }
    return this.visits;
  }

  /** A page opened at `url`; anything but http(s) is left out. */
  async note(url: string, now = Date.now()): Promise<void> {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return;
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") return;
    const all = await this.all();
    const site = siteOf(u.hostname);
    const was = all[site];
    const origins = was?.origins.includes(u.origin)
      ? was.origins
      : [...(was?.origins ?? []), u.origin];
    all[site] = { origins, at: now };
    await this.save();
  }

  async remove(site: string): Promise<Visit | null> {
    const all = await this.all();
    const was = all[site] ?? null;
    this.visits = Object.fromEntries(Object.entries(all).filter(([k]) => k !== site));
    await this.save();
    return was;
  }

  async clear(): Promise<void> {
    this.visits = {};
    await this.save();
  }

  private async save() {
    await writeFileAtomic(this.file, JSON.stringify(this.visits ?? {}, null, 1));
  }
}
