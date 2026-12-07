// Checks the live server's rules against a running one: `pnpm dev` in one
// terminal, then `pnpm check:server`. It is not part of `pnpm check`, which
// has no server to talk to.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";

const host = process.env.ANUR_LIVE_URL ?? "127.0.0.1:8792";
const room = `check-${Date.now().toString(36)}`;

/** One Mac: a line to the room, and what the server told it. */
function mac(lineage = null) {
  const ydoc = new Y.Doc();
  const told = [];
  const closed = [];
  const provider = new YProvider(host, room, ydoc, {
    party: "page",
    disableBc: true,
    params: () => ({ lineage }),
  });
  provider.on("custom-message", (m) => told.push(m));
  provider.on("connection-close", (e) => closed.push(e?.code));
  const synced = () =>
    new Promise((done) => {
      if (provider.synced) done();
      else provider.on("synced", (s) => s && done());
    });
  return {
    ydoc,
    text: ydoc.getText("page"),
    meta: ydoc.getMap("meta"),
    provider,
    told,
    closed,
    synced,
    claim: (id) => provider.sendMessage(`claim:${id}`),
    leave: () => provider.destroy(),
  };
}

const until = async (what, test) => {
  for (let i = 0; i < 100; i++) {
    if (test()) return;
    await wait(50);
  }
  assert.fail(`timed out waiting for: ${what}`);
};

// 1. Two Macs ask to fill an empty room: one is told to, the other waits.
const a = mac();
const b = mac();
await Promise.all([a.synced(), b.synced()]);
a.claim("room-one");
b.claim("room-two");
await until("both answers", () => a.told.length === 1 && b.told.length === 1);
assert.deepEqual([a.told[0], b.told[0]].sort(), ["seed", "wait"]);
const [filler, waiter] = a.told[0] === "seed" ? [a, b] : [b, a];
const lineage = filler === a ? "room-one" : "room-two";
filler.ydoc.transact(() => {
  filler.meta.set("lineage", lineage);
  filler.text.insert(0, "Hello");
});
await until("the waiting Mac has the text", () => waiter.text.toJSON() === "Hello");
assert.equal(waiter.meta.get("lineage"), lineage);
console.log("ok  one Mac fills an empty room; the other takes its text, not doubled");

// 2. Typing goes both ways.
waiter.text.insert(5, ", team");
await until("the first Mac sees it", () => filler.text.toJSON() === "Hello, team");
console.log("ok  typing reaches the other Mac");

// 3. Everyone leaves: the room forgets the page.
a.leave();
b.leave();
await wait(500);
const c = mac();
await c.synced();
assert.equal(c.text.toJSON(), "");
assert.equal(c.meta.get("lineage"), undefined);
c.claim("room-three");
await until("told to fill", () => c.told.includes("seed"));
c.ydoc.transact(() => {
  c.meta.set("lineage", "room-three");
  c.text.insert(0, "A new start");
});
console.log("ok  a room everyone left starts over from the next Mac's file");

// 4. A Mac comes back with the page from the earlier room: refused, and nothing of its text gets in.
const old = mac(lineage);
old.ydoc.transact(() => {
  old.meta.set("lineage", lineage);
  old.text.insert(0, "Hello, team");
});
await until("the earlier room's Mac is refused", () => old.closed.includes(4409));
old.leave();
await wait(300);
assert.equal(c.text.toJSON(), "A new start");
console.log("ok  a page from an earlier room is refused; the room's text is untouched");

// 5. A Mac whose line dropped comes back to the same room: let in, and its typing merges.
const back = mac("room-three");
Y.applyUpdate(back.ydoc, Y.encodeStateAsUpdate(c.ydoc));
back.text.insert(back.text.length, ", and more");
await until("the dropped Mac's typing arrives", () => c.text.toJSON() === "A new start, and more");
assert.equal(back.closed.includes(4409), false);
console.log("ok  a Mac back from a dropped line keeps its typing");

c.leave();
back.leave();
console.log("\nAll live server rules hold.");
process.exit(0);
