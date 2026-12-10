import { describe, expect, it, vi } from "vitest";
import { LiveEvents } from "./live-events.ts";

type Fake = {
  url: string;
  protocols: string[];
  sent: unknown[];
  readyState: number;
  send(d: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  /** The server's side. */
  say(m: unknown): void;
};

function harness() {
  const sockets: Fake[] = [];
  const signed: string[] = [];
  const live = new LiveEvents({
    realtimeHost: "rt.example.com",
    sign: (body) => {
      signed.push(body);
      return Promise.resolve({ authorization: "AWS4 x", host: "http.example.com" });
    },
    backoffMs: () => 0,
    socket: (url, protocols) => {
      const s: Fake = {
        url,
        protocols,
        sent: [],
        readyState: 1,
        send(d) {
          s.sent.push(JSON.parse(d));
        },
        close() {
          s.readyState = 3;
          s.onclose?.();
        },
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        say(m) {
          s.onmessage?.({ data: JSON.stringify(m) });
        },
      };
      sockets.push(s);
      queueMicrotask(() => s.onopen?.());
      return s;
    },
  });
  return { live, sockets, signed };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("live notices from Anur's backend", () => {
  it("connects signed, subscribes once acknowledged, and passes notices on", async () => {
    const { live, sockets, signed } = harness();
    const heard: unknown[] = [];
    live.subscribe("/linear/org-1/*", (n) => heard.push(n));
    await tick();
    const s = sockets[0];
    expect(s?.url).toBe("wss://rt.example.com/event/realtime");
    expect(s?.protocols[0]).toBe("aws-appsync-event-ws");
    expect(
      JSON.parse(Buffer.from(s?.protocols[1]?.slice(7) ?? "", "base64url").toString()),
    ).toEqual({ authorization: "AWS4 x", host: "http.example.com" });
    expect(s?.sent).toEqual([{ type: "connection_init" }]);
    s?.say({ type: "connection_ack", connectionTimeoutMs: 300000 });
    await tick();
    const sub = s?.sent[1] as { type: string; id: string; channel: string };
    expect(sub).toMatchObject({ type: "subscribe", channel: "/linear/org-1/*" });
    expect(signed).toContain(JSON.stringify({ channel: "/linear/org-1/*" }));
    expect(live.live).toBe(true);
    s?.say({ type: "data", id: sub.id, event: JSON.stringify({ type: "issue.changed" }) });
    expect(heard).toEqual([{ type: "issue.changed" }]);
  });

  it("connects again on its own and subscribes to every channel it had", async () => {
    const { live, sockets } = harness();
    live.subscribe("/linear/org-1/*", vi.fn());
    await tick();
    sockets[0]?.say({ type: "connection_ack" });
    await tick();
    sockets[0]?.close();
    expect(live.live).toBe(false);
    await tick();
    await tick();
    sockets[1]?.say({ type: "connection_ack" });
    await tick();
    expect(sockets[1]?.sent).toContainEqual(
      expect.objectContaining({ type: "subscribe", channel: "/linear/org-1/*" }),
    );
  });

  it("lets go of the socket when the last listener stops, and connects to nothing with no host", async () => {
    const { live, sockets } = harness();
    const stop = live.subscribe("/linear/org-1/*", vi.fn());
    await tick();
    sockets[0]?.say({ type: "connection_ack" });
    await tick();
    stop();
    expect(sockets[0]?.readyState).toBe(3);
    const none = new LiveEvents({ realtimeHost: "", sign: () => Promise.resolve({}) });
    none.subscribe("/linear/x/*", vi.fn());
    expect(none.live).toBe(false);
  });
});
