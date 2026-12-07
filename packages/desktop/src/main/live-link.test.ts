import { describe, expect, it } from "vitest";
import { allowsSecureSocket, liveLinkFrom, liveState, parseLiveLink } from "./live-link.ts";

const KEY = "k".repeat(32);

describe("parseLiveLink", () => {
  it("reads the address and the key, however the link was copied", () => {
    const link = { host: "live.example.workers.dev", key: KEY };
    expect(parseLiveLink(`live.example.workers.dev#${KEY}`)).toEqual(link);
    expect(parseLiveLink(`  https://Live.Example.workers.dev/#${KEY}\n`)).toEqual(link);
    expect(parseLiveLink(`wss://live.example.workers.dev#${KEY}`)).toEqual(link);
  });

  it("takes a server on this Mac without a key, and no other", () => {
    expect(parseLiveLink("127.0.0.1:8792")).toEqual({ host: "127.0.0.1:8792", key: null });
    expect(parseLiveLink("live.example.workers.dev")).toBeNull();
  });

  it("refuses what isn't a link", () => {
    expect(parseLiveLink("")).toBeNull();
    expect(parseLiveLink("live.example.workers.dev#short")).toBeNull();
    expect(parseLiveLink(`not a host#${KEY}`)).toBeNull();
    expect(parseLiveLink(`live.example.workers.dev/path#${KEY}`)).toBeNull();
  });
});

describe("liveLinkFrom", () => {
  it("reads a saved link and drops a malformed one", () => {
    expect(liveLinkFrom({ host: "live.example.workers.dev", key: KEY })).toEqual({
      host: "live.example.workers.dev",
      key: KEY,
    });
    expect(liveLinkFrom({ host: "live.example.workers.dev" })).toBeNull();
    expect(liveLinkFrom("live.example.workers.dev")).toBeNull();
    expect(liveLinkFrom(null)).toBeNull();
  });
});

describe("allowsSecureSocket", () => {
  const live = { host: "live.example.workers.dev", key: KEY };
  it("lets the page reach the team's live server and nowhere else", () => {
    expect(allowsSecureSocket("wss://live.example.workers.dev/parties/page/abc", live)).toBe(true);
    expect(allowsSecureSocket("wss://elsewhere.example/parties/page/abc", live)).toBe(false);
    expect(allowsSecureSocket("wss://live.example.workers.dev.evil.example/x", live)).toBe(false);
    expect(allowsSecureSocket("wss://live.example.workers.dev/x", null)).toBe(false);
  });
});

describe("liveState", () => {
  const link = { host: "live.example.workers.dev", key: KEY };
  const answers = (status: number) =>
    (() => Promise.resolve(new Response(null, { status }))) as typeof fetch;

  it("says whether the server takes the link", async () => {
    expect(await liveState(null)).toBe("off");
    expect(await liveState(link, answers(204))).toBe("on");
    expect(await liveState(link, answers(401))).toBe("refused");
    expect(await liveState(link, answers(404))).toBe("unreachable");
    expect(await liveState(link, () => Promise.reject(new Error("offline")))).toBe("unreachable");
  });

  it("asks over a secure line, with the key", async () => {
    let asked = "";
    await liveState(link, ((url: string) => {
      asked = url;
      return Promise.resolve(new Response(null, { status: 204 }));
    }) as typeof fetch);
    expect(asked).toBe(`https://live.example.workers.dev/check?key=${KEY}`);
  });
});
