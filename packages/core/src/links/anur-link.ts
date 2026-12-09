/**
 * Anur links: a link to a doc, or a heading in it, that opens in each
 * teammate's Anur wherever their copy of the folder is. It names the doc's
 * home by the ID committed in its `.anur/home-id`, which every copy shares,
 * and the doc by its path from that home, which is the same on every Mac;
 * never a path on one Mac.
 *
 * Copy Anur link copies an https link, as chat apps make only those clickable;
 * its page hands the same query to the app as anur://open. Copy Anur app link
 * copies that anur://open itself: it opens Anur with no browser page between,
 * for a note, an issue or any place that keeps a link's own scheme.
 */

/** The page an Anur link points at: it opens the app (packages/web/public/open.html). */
export const ANUR_LINK_PAGE = "https://spaces.heyanur.ai/open.html";
export const ANUR_SCHEME = "anur";

export interface AnurLink {
  /** The home's ID, from its `.anur/home-id`. */
  space: string;
  /** The doc's path from the home, with forward slashes. */
  file: string;
  /** A heading in the doc, as written; null for the doc itself. */
  heading: string | null;
  /** The GitHub repo the home is in, "owner/name", so a teammate without it can clone it. */
  repo: string | null;
}

const SPACE_ID = /^[a-f0-9]{32}$/;
const REPO = /^[\w.-]+\/[\w.-]+$/;

const enc = encodeURIComponent;
const dec = (s: string): string | null => {
  try {
    return decodeURIComponent(s.replace(/\+/g, " "));
  } catch {
    return null;
  }
};

/** What follows the `?` in both forms of a link: the same query, and the heading. */
function queryOf(link: AnurLink): string {
  const q = [`space=${enc(link.space)}`, `file=${enc(link.file)}`];
  if (link.repo) q.push(`repo=${enc(link.repo)}`);
  return `${q.join("&")}${link.heading ? `#${enc(link.heading)}` : ""}`;
}

/** The https link to copy. */
export function anurLink(link: AnurLink): string {
  return `${ANUR_LINK_PAGE}?${queryOf(link)}`;
}

/** The app's own link to copy, anur://open: what the https link's page hands the app. */
export function anurAppLink(link: AnurLink): string {
  return `${ANUR_SCHEME}://open?${queryOf(link)}`;
}

/** What comes before the query: the page's https address, or the app's anur://open. */
const STARTS = [`${ANUR_LINK_PAGE}?`, `${ANUR_SCHEME}://open?`, `${ANUR_SCHEME}://open/?`];

/**
 * An Anur link read back, from its https form or the anur://open its page
 * hands the app; null for anything else, or a path that climbs out of its home.
 */
export function readAnurLink(raw: string): AnurLink | null {
  const text = raw.trim();
  const start = STARTS.find((s) => text.startsWith(s));
  if (!start) return null;
  const rest = text.slice(start.length);
  const hashAt = rest.indexOf("#");
  const query = hashAt < 0 ? rest : rest.slice(0, hashAt);
  const params = new Map<string, string>();
  for (const pair of query.split("&")) {
    const eq = pair.indexOf("=");
    const value = eq < 0 ? null : dec(pair.slice(eq + 1));
    if (eq > 0 && value !== null) params.set(pair.slice(0, eq), value);
  }
  const space = params.get("space") ?? "";
  const file = (params.get("file") ?? "").replace(/^\/+/, "");
  if (!SPACE_ID.test(space) || !file) return null;
  if (file.split("/").some((part) => part === ".." || part === "." || part === "")) return null;
  const repo = params.get("repo") ?? null;
  const heading = hashAt < 0 ? null : dec(rest.slice(hashAt + 1)) || null;
  return { space, file, heading, repo: repo && REPO.test(repo) ? repo : null };
}

/** "owner/name" for a GitHub remote URL; null for any other host. */
export function githubRepoOf(remote: string): string | null {
  const m = /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(remote.trim());
  return m?.[1] ?? null;
}
