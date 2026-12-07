import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { readDelta, writeChanges } from "./shared-text.ts";

/** One Mac: a page, its copy of the shared text, and the changes waiting to go out. */
function mac(text: string, seed?: Uint8Array) {
  const ydoc = new Y.Doc();
  const ytext = ydoc.getText("page");
  const own = {};
  const out: Uint8Array[] = [];
  const self = {
    state: EditorState.create({ doc: text }),
    ytext,
    out,
    type(from: number, to: number, insert: string) {
      const tr = self.state.update({ changes: { from, to, insert } });
      self.state = tr.state;
      ydoc.transact(() => {
        writeChanges(ytext, tr.changes);
      }, own);
    },
    receive(update: Uint8Array) {
      Y.applyUpdate(ydoc, update, "teammate");
    },
    seedUpdate: () => Y.encodeStateAsUpdate(ydoc),
  };
  if (seed) Y.applyUpdate(ydoc, seed, "seed");
  else ytext.insert(0, text);
  ytext.observe((event, tr) => {
    if (tr.origin === own || tr.origin === "seed") return;
    self.state = self.state.update({ changes: readDelta(event.delta) }).state;
  });
  ydoc.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin === own) out.push(update);
  });
  return self;
}

describe("the page and the shared text", () => {
  it("writes a change with two parts at the right places", () => {
    const a = mac("one two three");
    const tr = a.state.update({
      changes: [
        { from: 0, to: 3, insert: "1" },
        { from: 8, to: 13, insert: "3" },
      ],
    });
    const ydoc = new Y.Doc();
    const ytext = ydoc.getText("page");
    ytext.insert(0, "one two three");
    writeChanges(ytext, tr.changes);
    expect(ytext.toJSON()).toBe("1 two 3");
    expect(tr.state.doc.toString()).toBe("1 two 3");
  });

  it("reads a teammate's insert and delete as page changes", () => {
    const a = mac("hello world");
    const b = mac("hello world", a.seedUpdate());
    a.type(5, 11, "");
    a.type(0, 0, "oh, ");
    for (const u of a.out) b.receive(u);
    expect(b.state.doc.toString()).toBe("oh, hello");
  });

  it("two Macs typing at once end on the same text, over many random runs", () => {
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const words = ["a", "bc", "\n", "# H\n", "x y z", "é", "🙂", ""];
    for (let run = 0; run < 150; run++) {
      const a = mac("# Plan\n\nFirst line\nSecond line\n");
      const b = mac("# Plan\n\nFirst line\nSecond line\n", a.seedUpdate());
      for (let round = 0; round < 6; round++) {
        for (const m of [a, b]) {
          for (let k = random(3); k >= 0; k--) {
            const len = m.state.doc.length;
            const from = random(len + 1);
            const to = Math.min(len, from + random(4));
            m.type(from, to, words[random(words.length)] ?? "");
          }
        }
        // Both typed before either heard from the other; now each hears.
        const fromA = a.out.splice(0);
        const fromB = b.out.splice(0);
        for (const u of fromA) b.receive(u);
        for (const u of fromB) a.receive(u);
        expect(a.state.doc.toString()).toBe(a.ytext.toJSON());
        expect(b.state.doc.toString()).toBe(b.ytext.toJSON());
        expect(a.state.doc.toString()).toBe(b.state.doc.toString());
      }
    }
  });
});
