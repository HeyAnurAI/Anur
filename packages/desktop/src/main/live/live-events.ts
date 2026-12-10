import { randomUUID } from "node:crypto";

/**
 * Notices from Anur's backend, live (AnurService's RealtimeStack): one WebSocket to its AppSync
 * Events API, signed with the install's guest identity, carrying every channel a plugin listens
 * to. A notice says what happened ("issue PIC-148 changed"), never content; the listener reads
 * the thing itself. It reconnects on its own, and subscribes again to every channel it had.
 */

/** AppSync Events' socket protocol: the realtime host's /event/realtime, signed in a subprotocol. */
type Socket = {
  readyState: number;
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
};

export type LiveEventsDeps = {
  /** The realtime host, as RealtimeStack outputs it; empty, nothing connects. */
  realtimeHost: string;
  /** Signed headers for an events request carrying this body (AwsService.signEvents). */
  sign: (body: string) => Promise<Record<string, string>>;
  socket?: (url: string, protocols: string[]) => Socket;
  log?: (message: string) => void;
  /** Waits before connecting again, growing after each failure. */
  backoffMs?: (attempt: number) => number;
};

const OPEN = 1;
const base64url = (s: string) => Buffer.from(s).toString("base64url");

export class LiveEvents {
  private socket: Socket | null = null;
  /** Channel → its subscription id on the socket, and who's listening. */
  private readonly channels = new Map<
    string,
    { id: string; listeners: Set<(n: unknown) => void> }
  >();
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private acked = false;

  constructor(private readonly d: LiveEventsDeps) {}

  /** Whether notices are arriving now: the socket is open and acknowledged. */
  get live(): boolean {
    return this.acked;
  }

  /** Hears notices on `channel` (a `/*` at its end takes every channel under it). Returns the stop. */
  subscribe(channel: string, onNotice: (notice: unknown) => void): () => void {
    let c = this.channels.get(channel);
    if (!c) {
      c = { id: randomUUID(), listeners: new Set() };
      this.channels.set(channel, c);
      if (this.acked) void this.sendSubscribe(channel, c.id);
      else this.connect();
    }
    c.listeners.add(onNotice);
    const kept = c;
    return () => {
      kept.listeners.delete(onNotice);
      if (kept.listeners.size || this.channels.get(channel) !== kept) return;
      this.channels.delete(channel);
      if (this.socket?.readyState === OPEN)
        this.socket.send(JSON.stringify({ type: "unsubscribe", id: kept.id }));
      if (!this.channels.size) this.close();
    };
  }

  /** Stops for good, as the app quits. */
  stop(): void {
    this.stopped = true;
    this.close();
  }

  private close(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const s = this.socket;
    this.socket = null;
    this.acked = false;
    s?.close();
  }

  private connect(): void {
    if (this.stopped || this.socket || this.retry || !this.d.realtimeHost) return;
    void this.open().catch((e: unknown) => {
      this.d.log?.(`live events: couldn't connect (${e instanceof Error ? e.message : String(e)})`);
      this.later();
    });
  }

  private async open(): Promise<void> {
    const auth = await this.d.sign("{}");
    if (this.stopped || !this.channels.size) return;
    const url = `wss://${this.d.realtimeHost}/event/realtime`;
    const protocols = ["aws-appsync-event-ws", `header-${base64url(JSON.stringify(auth))}`];
    const make = this.d.socket ?? ((u, p) => new WebSocket(u, p) as unknown as Socket);
    const s = make(url, protocols);
    this.socket = s;
    s.onopen = () => {
      s.send(JSON.stringify({ type: "connection_init" }));
    };
    s.onmessage = (e) => {
      this.heard(s, e.data);
    };
    s.onclose = () => {
      if (this.socket !== s) return;
      this.socket = null;
      this.acked = false;
      this.later();
    };
    s.onerror = () => {
      s.close();
    };
  }

  private heard(s: Socket, raw: unknown): void {
    let m: { type?: unknown; id?: unknown; event?: unknown };
    try {
      m = JSON.parse(String(raw)) as typeof m;
    } catch {
      return;
    }
    if (m.type === "connection_ack") {
      this.acked = true;
      this.attempt = 0;
      for (const [channel, c] of this.channels) void this.sendSubscribe(channel, c.id);
    } else if (m.type === "data") {
      const c = [...this.channels.values()].find((x) => x.id === m.id);
      if (!c) return;
      let notice: unknown = m.event;
      try {
        notice = typeof m.event === "string" ? JSON.parse(m.event) : m.event;
      } catch {
        // A notice that isn't JSON is passed on as it came.
      }
      for (const l of c.listeners) l(notice);
    } else if (m.type === "subscribe_error" || m.type === "error") {
      this.d.log?.(`live events: ${JSON.stringify(m).slice(0, 300)}`);
    } else if (m.type === "connection_error") {
      s.close();
    }
  }

  private async sendSubscribe(channel: string, id: string): Promise<void> {
    const authorization = await this.d.sign(JSON.stringify({ channel })).catch(() => null);
    if (!authorization || this.socket?.readyState !== OPEN) return;
    this.socket.send(JSON.stringify({ type: "subscribe", id, channel, authorization }));
  }

  private later(): void {
    if (this.stopped || this.retry || !this.channels.size) return;
    const wait = this.d.backoffMs?.(this.attempt) ?? Math.min(60_000, 1000 * 2 ** this.attempt);
    this.attempt++;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.connect();
    }, wait);
  }
}
