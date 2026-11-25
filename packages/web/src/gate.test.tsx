import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CheckLinkResponse } from "@anur/services";
import { checkGate, inviteIn, type Kept, type KeptStore } from "./gate.ts";
import { Waitlist } from "./Waitlist.tsx";

const TOKEN = "YWRhQGV4YW1wbGUuY29t.s3cr3t-_x";

function arrive(on: {
  hostname?: string;
  hash?: string;
  kept?: Kept | null;
  answer?: CheckLinkResponse;
}) {
  let kept = on.kept ?? null;
  const asked: string[] = [];
  let cleared = 0;
  const store: KeptStore = {
    load: () => kept,
    save: (k) => {
      kept = k;
    },
  };
  const gate = checkGate({
    hostname: on.hostname ?? "map.example",
    hash: on.hash ?? "",
    store,
    waitlist: {
      checkLink: ({ token }) => {
        asked.push(token);
        return Promise.resolve(on.answer ?? { kind: "refused" });
      },
    },
    clearAddress: () => {
      cleared += 1;
    },
  });
  return gate.then((g) => ({ gate: g, kept: () => kept, asked, cleared: () => cleared }));
}

describe("the link in the address", () => {
  it("is read from an approval's link, and from nothing else", () => {
    expect(inviteIn(`#invite=${TOKEN}`)).toBe(TOKEN);
    for (const hash of ["", "#", "#pair=abc&port=1", "#invite=", "#invite=no-dot", "#invite=a.b.c"])
      expect(inviteIn(hash)).toBeNull();
    expect(inviteIn(`#invite=${"a".repeat(2000)}.b`)).toBeNull();
  });
});

describe("getting into the map", () => {
  it("shows the waitlist to someone with no link, without asking the server", async () => {
    const r = await arrive({});
    expect(r.gate).toEqual({ kind: "waitlist", ended: false });
    expect(r.asked).toEqual([]);
  });

  it("lets in an approved link, keeps it, and takes it out of the address", async () => {
    const r = await arrive({ hash: `#invite=${TOKEN}`, answer: { kind: "allowed" } });
    expect(r.gate).toEqual({ kind: "open" });
    expect(r.kept()).toEqual({ token: TOKEN, checked: true });
    expect(r.asked).toEqual([TOKEN]);
    expect(r.cleared()).toBe(1);
  });

  it("asks again on every load, so a link taken back stops working", async () => {
    const back = await arrive({
      kept: { token: TOKEN, checked: true },
      answer: { kind: "allowed" },
    });
    expect(back.gate).toEqual({ kind: "open" });
    expect(back.cleared()).toBe(0);
    const denied = await arrive({ kept: { token: TOKEN, checked: true } });
    expect(denied.gate).toEqual({ kind: "waitlist", ended: true });
    expect(denied.kept()).toBeNull();
  });

  it("a new link in the address replaces the one kept", async () => {
    const r = await arrive({
      hash: `#invite=${TOKEN}`,
      kept: { token: "b2xk.old", checked: true },
      answer: { kind: "allowed" },
    });
    expect(r.asked).toEqual([TOKEN]);
    expect(r.kept()).toEqual({ token: TOKEN, checked: true });
  });

  it("with no answer, lets in only a link the server said yes to before", async () => {
    const failed: CheckLinkResponse = { kind: "failed", error: "offline" };
    const before = await arrive({ kept: { token: TOKEN, checked: true }, answer: failed });
    expect(before.gate).toEqual({ kind: "open" });
    const never = await arrive({ hash: `#invite=${TOKEN}`, answer: failed });
    expect(never.gate).toEqual({ kind: "unreachable" });
    // Kept, so Try again can check it once the server answers.
    expect(never.kept()).toEqual({ token: TOKEN, checked: false });
  });

  it("keeps nobody out of a page served from this Mac", async () => {
    for (const hostname of ["localhost", "127.0.0.1"]) {
      const r = await arrive({ hostname });
      expect(r.gate).toEqual({ kind: "open" });
      expect(r.asked).toEqual([]);
    }
  });
});

describe("the waitlist screen", () => {
  const join = { join: () => Promise.resolve({ kind: "joined" } as const) };
  const words = (ended: boolean) =>
    renderToStaticMarkup(<Waitlist waitlist={join} ended={ended} />).replace(/<[^>]+>/g, " ");

  it("asks for an email, and says so when a link they held has ended", () => {
    expect(words(false)).toMatch(/Leave your email/);
    expect(words(false)).toMatch(/Join the waitlist/);
    expect(words(false)).not.toMatch(/no longer works/);
    expect(words(true)).toMatch(/Your link no longer works/);
  });
});
