import { routePartykitRequest, type Connection, type ConnectionContext } from "partyserver";
import { YServer } from "y-partyserver";

/**
 * The live server (docs/live-typing.md). One `Page` runs for each page that
 * someone has open: it passes every teammate's typing and cursor to the others
 * at once. It keeps the page in memory only while someone is on it; the
 * Markdown file, saved by each Mac and carried by git, stays the truth.
 *
 * Three rules keep the text from doubling, since two copies of one page that
 * were filled separately would add up when they met:
 *
 * - One Mac fills an empty room. The first to ask is told "seed"; the rest
 *   are told "wait" and take the room's text.
 * - A room that everyone left is emptied, so the next person starts from
 *   their file, never from text an hour old.
 * - A Mac that comes back with a page from an earlier room is refused, and
 *   joins again as new.
 *
 * Who may join: only a Mac that sends the team's key, `LIVE_KEY`, a secret of
 * the deployed server. With no key set, only the server on this Mac answers
 * (`pnpm dev`), so one put online by mistake lets nobody in.
 */

type Env = { Page: DurableObjectNamespace; LIVE_KEY?: string };

const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** True when the two are the same; every byte is compared, so the time taken tells nothing. */
function sameKey(given: string, key: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(key);
  let differ = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) differ |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return differ === 0;
}

/** May whoever sent this request use the server? */
function mayJoin(request: Request, env: Env): boolean {
  const url = new URL(request.url);
  const key = env.LIVE_KEY?.trim();
  if (!key) return LOCAL.has(url.hostname);
  return sameKey(url.searchParams.get("key") ?? "", key);
}

/** Sent as the close code when a Mac's page is from an earlier room; the app reads it (`editor/live/session.ts`). */
const STALE = 4409;

export class Page extends YServer<Env> {
  /** Which filling of the page this room holds; a new one each time it is filled. */
  private lineage: string | null = null;
  /** The connection that was told to fill the room, until its text arrives. */
  private seeder: string | null = null;
  /** Connections that were refused; anything they still send is dropped. */
  private readonly refused = new Set<string>();

  override onConnect(conn: Connection, ctx: ConnectionContext): void | Promise<void> {
    const had = new URL(ctx.request.url).searchParams.get("lineage");
    if (had) {
      if (this.lineage && this.lineage !== had) {
        this.refused.add(conn.id);
        conn.close(STALE, "This page was started again while you were away.");
        return;
      }
      // Back after a dropped line, into a room that emptied meanwhile: the page
      // this Mac still holds fills the room, and others who held it merge in.
      this.lineage = had;
    }
    return super.onConnect(conn, ctx);
  }

  override onMessage(
    conn: Connection,
    message: string | ArrayBuffer | ArrayBufferView,
  ): void | Promise<void> {
    if (this.refused.has(conn.id)) return;
    return super.onMessage(conn, message);
  }

  override onCustomMessage(conn: Connection, message: string): void {
    if (!message.startsWith("claim:")) return;
    if (this.lineage) {
      this.sendCustomMessage(conn, "wait");
      return;
    }
    this.lineage = message.slice("claim:".length);
    this.seeder = conn.id;
    this.sendCustomMessage(conn, "seed");
  }

  override onClose(conn: Connection, code: number, reason: string, wasClean: boolean): void {
    void super.onClose(conn, code, reason, wasClean);
    this.refused.delete(conn.id);
    const others = [...this.getConnections()].filter(
      (c) => c.id !== conn.id && !this.refused.has(c.id),
    );
    if (others.length === 0) {
      this.empty();
      return;
    }
    // The Mac that was to fill the room left before its text arrived: ask again.
    const filled = this.document.getMap("meta").get("lineage") === this.lineage;
    if (conn.id === this.seeder && !filled) {
      this.lineage = null;
      this.seeder = null;
      this.broadcastCustomMessage("retry");
    }
  }

  /** Forget the page: the room starts over with the next person's file. */
  private empty(): void {
    const old = this.document;
    const Fresh = old.constructor as new () => typeof old;
    (this as { document: typeof old }).document = new Fresh();
    old.destroy();
    this.lineage = null;
    this.seeder = null;
    void this.onStart();
  }
}

const refused = () => new Response("This server needs your team's link.", { status: 401 });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Anur asks here whether a team link works, before any page uses it.
    if (new URL(request.url).pathname === "/check")
      return mayJoin(request, env) ? new Response(null, { status: 204 }) : refused();
    const gate = (req: Request) => (mayJoin(req, env) ? undefined : refused());
    return (
      (await routePartykitRequest(request, env, {
        onBeforeConnect: gate,
        onBeforeRequest: gate,
      })) ?? new Response("Not found", { status: 404 })
    );
  },
};
