import { mkdtempSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PanelPieces, type PanelPiece, type PluginContext } from "@anur/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { captions } from "../../../../../plugins/video/src/captions.ts";
import { activate, type Needs } from "../../../../../plugins/video/src/index.ts";
import {
  joinWavs,
  spread,
  timeline,
  trimQuiet,
  wavSeconds,
} from "../../../../../plugins/video/src/narration.ts";
import {
  checkScript,
  clearSceneKinds,
  registerSceneKind,
} from "../../../../../plugins/video/src/script.ts";
import { madeBefore } from "../../../../../plugins/video/src/store.ts";

const temp = (p: string) => mkdtempSync(path.join(tmpdir(), p));

/** A PCM WAV of silence, with a LIST chunk before `data` as many encoders write. */
function wav(seconds: number, rate = 24000, bits = 16): Uint8Array {
  const block = bits / 8;
  const data = Math.round(seconds * rate) * block;
  const list = 12;
  const b = Buffer.alloc(12 + 24 + 8 + list + 8 + data);
  b.write("RIFF", 0);
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * block, 28);
  b.writeUInt16LE(block, 32);
  b.writeUInt16LE(bits, 34);
  b.write("LIST", 36);
  b.writeUInt32LE(list, 40);
  b.write("data", 44 + list);
  b.writeUInt32LE(data, 48 + list);
  return new Uint8Array(b);
}

const DOC = `# Onboarding Plan

A new person opens Anur and has a map of their own plan inside five minutes.
They open a folder they already have. Anur reads its notes and offers one as a map.
They ask their agent one question on a box, and keep one of its ideas.`;

const script = (over: Record<string, unknown> = {}) => ({
  version: 1,
  title: "The first five minutes",
  understanding: {
    idea: "A first map must be the person's own",
    parts: [
      { id: "folder", name: "Their folder", icon: "folder", col: 0, row: 1 },
      { id: "map", name: "The map", icon: "map", col: 1, row: 1 },
    ],
    relations: [{ from: "folder", to: "map", how: "becomes" }],
    mistaken: "That a sample map teaches as well",
  },
  beats: [
    { id: "b1", say: "Nothing here is a sample.", chunks: ["Nothing here is a sample."] },
    {
      id: "b2",
      say: "Your notes become your map, and one kept idea proves it works.",
      chunks: ["Your notes become your map,", "and one kept idea proves it works."],
    },
  ],
  // Half of it drawn, so it isn't asked again as a deck of cards.
  scenes: {
    b1: { kind: "picture", steps: [{ show: ["folder", "map"] }] },
    b2: { kind: "card", text: "Kept" },
  },
  ...over,
});

beforeEach(() => {
  clearSceneKinds();
  registerSceneKind({
    kind: "card",
    check: (s) => (typeof s.text === "string" ? null : "a card needs its text."),
  });
  registerSceneKind({
    kind: "picture",
    check: (s) => (Array.isArray(s.steps) ? null : "no steps."),
  });
});

describe("video narration", () => {
  it("reads a WAV's length past chunks before its sound", () => {
    expect(wavSeconds(wav(1.5))).toBeCloseTo(1.5, 5);
  });

  it("joins WAVs with gaps between chunks and beats, and refuses mixed formats", () => {
    const joined = joinWavs([[wav(1), wav(0.5)], [wav(2)]], { chunk: 0.25, beat: 0.5 });
    expect(wavSeconds(joined)).toBeCloseTo(1 + 0.25 + 0.5 + 0.5 + 2, 3);
    expect(() => joinWavs([[wav(1)], [wav(1, 44100)]])).toThrow(/different sound formats/);
  });

  it("times each chunk and beat from their lengths, or from words with narration off", () => {
    const beats = [
      { id: "a", say: "one two", chunks: ["one two", "three four five"] },
      { id: "b", say: "six", chunks: ["six"] },
    ];
    const t = timeline(beats, [[1, 2], [3]], { chunk: 0.25, beat: 0.5 });
    expect(t.beats[0]?.chunks.map((c) => [c.start, c.end])).toEqual([
      [0, 1],
      [1.25, 3.25],
    ]);
    expect(t.beats[1]).toMatchObject({ start: 3.75, end: 6.75 });
    expect(t.total).toBe(6.75);
    // 2.5 spoken words a second.
    expect(timeline(beats, undefined, { chunk: 0, beat: 0 }).total).toBeCloseTo(6 / 2.5, 5);
  });

  it("writes one caption cue per chunk, with timestamps past a minute", () => {
    const vtt = captions({
      beats: [
        {
          id: "a",
          start: 64,
          end: 66,
          chunks: [{ text: "a < b", start: 64.5, end: 65.25 }],
        },
      ],
      total: 66,
    });
    expect(vtt).toBe("WEBVTT\n\n00:01:04.500 --> 00:01:05.250\na &lt; b\n");
  });
});

describe("video script", () => {
  const doc = { text: DOC, seconds: 15 };

  it("takes a script that explains the doc in new words", () => {
    expect(checkScript(script(), doc)).toMatchObject({ ok: true });
  });

  it("refuses narration that reads the doc aloud", () => {
    const say =
      "They open a folder they already have. Anur reads its notes and offers one as a map.";
    const r = checkScript(
      script({
        beats: [{ id: "b1", say, chunks: [say] }],
        scenes: { b1: { kind: "card", text: "x" } },
      }),
      { text: DOC, seconds: 60 },
    );
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problems.join(" ")).toMatch(/repeats the doc's own sentences/);
  });

  it("takes a script a word or two over its length, and refuses one well over", () => {
    // The fixture says 17 words. Asked for 16, it still makes a video; asked for 13, it doesn't.
    expect(checkScript(script(), { text: "", seconds: 6.4 }).ok).toBe(true);
    const far = checkScript(script(), { text: "", seconds: 5 });
    expect(far.ok ? [] : far.problems).toEqual([
      "The narration has 17 words; a 5 s video fits about 13.",
    ]);
  });

  it("refuses a beat with no scene, a scene with no beat, an unknown part or kind, and too many words", () => {
    const r = checkScript(
      script({
        understanding: {
          ...script().understanding,
          relations: [{ from: "folder", to: "x", how: "y" }],
        },
        scenes: { b1: { kind: "chart" }, b9: { kind: "card", text: "z" } },
      }),
      { text: DOC, seconds: 1 },
    );
    expect(r.ok ? [] : r.problems).toEqual([
      'A relation names part "x", which isn\'t in the parts.',
      'Beat "b2" has no scene.',
      'Scene "b1" is of kind "chart", which Anur can\'t draw.',
      'Scene "b9" has no beat with that id.',
      "The narration has 17 words; a 1 s video fits about 3.",
    ]);
    expect(checkScript("not json", doc)).toEqual({
      ok: false,
      problems: ["The script isn't a JSON object."],
    });
  });
});

describe("video store", () => {
  it("lists videos newest first with length and date, and none for a missing folder", async () => {
    const dir = temp("anur-videos-");
    for (const [name, secs, at] of [
      ["Launch Week 2026-12-17 0900", "00:00:15.000", 2],
      ["Pricing Notes 2026-12-12 1000", "00:01:02.000", 1],
    ] as const) {
      writeFileSync(path.join(dir, `${name}.mp4`), "v");
      writeFileSync(path.join(dir, `${name}.vtt`), `WEBVTT\n\n00:00:00.000 --> ${secs}\nx\n`);
      utimesSync(path.join(dir, `${name}.mp4`), at * 1000, new Date(2026, 11, at === 2 ? 17 : 12));
    }
    const rows = await madeBefore(dir);
    expect(rows.map((r) => [r.label, r.detail])).toEqual([
      ["Launch Week", "0:15 · Dec 17"],
      ["Pricing Notes", "1:02 · Dec 12"],
    ]);
    expect(await madeBefore(path.join(dir, "gone"))).toEqual([]);
  });
});

/** A context for one folder with a page in front, keeping every panel and status it's given. */
function host(settings: Record<string, string | boolean> = {}) {
  const panels: PanelPiece[][] = [];
  const statuses: (string | null)[] = [];
  const runs: string[][] = [];
  let page: { path: string; read(): Promise<string> } | null = {
    path: "plans/Onboarding Plan.md",
    read: () => Promise.resolve(DOC),
  };
  const pageFns: ((p: typeof page) => void)[] = [];
  const values: Record<string, string | boolean> = {
    length: "15",
    narration: true,
    model: "",
    style: "",
    ...settings,
  };
  const ctx = {
    folder: "/spaces/Team Space",
    setting: (k: string) => values[k],
    status: (s: { text: string } | null) => statuses.push(s?.text ?? null),
    panel: (p: PanelPiece[] | null) => {
      if (p) panels.push(PanelPieces.parse(p));
    },
    page: () => page,
    onPage: (fn: (p: typeof page) => void) => {
      pageFns.push(fn);
      return () => undefined;
    },
    run: (cmd: string, args: string[]) => {
      runs.push([cmd, ...args]);
      return Promise.resolve({ code: 0, stdout: "", stderr: "" });
    },
  } as unknown as PluginContext;
  const last = () => panels.at(-1) ?? [];
  const texts = () => last().flatMap((x) => (x.type === "text" ? [x.value] : []));
  const has = (type: PanelPiece["type"]) => last().some((x) => x.type === type);
  const buttons = () =>
    last().flatMap((x) => (x.type === "buttons" ? x.buttons.map((b) => b.label) : []));
  const setPage = (p: typeof page) => {
    page = p;
    for (const fn of pageFns) fn(p);
  };
  return { ctx, panels, statuses, runs, last, texts, has, buttons, setPage };
}

/** Needs that work: a script as given, a second of voice per beat, a render that writes the file. */
function needs(over: Partial<Needs> = {}): Needs & { proposals: unknown[] } {
  const proposals: unknown[] = [];
  return {
    proposals,
    voiceReady: () => Promise.resolve(true),
    speak: () => Promise.resolve(wav(1)),
    propose: (input) => {
      proposals.push(input);
      return Promise.resolve(script());
    },
    render: async (job) => {
      job.onProgress(0.5);
      job.onProgress(1);
      await Promise.resolve();
      writeFileSync(job.out, "mp4");
    },
    ...over,
  };
}

/** A promise that waits until released. */
function hold() {
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => {
    release = r;
  });
  return {
    held,
    release: () => {
      release();
    },
  };
}

const files = (dir: string) => {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
};

describe("a beat spoken whole", () => {
  it("loses the quiet around it, and shares its length among its chunks", () => {
    // 16-bit, 1000 samples a second: half a second quiet, one loud, most of a second quiet.
    const samples = new Int16Array(2400);
    samples.fill(9000, 500, 1500);
    const bytes = new Uint8Array(44 + samples.byteLength);
    const v = new DataView(bytes.buffer);
    const put = (at: number, t: string) => {
      for (let i = 0; i < 4; i++) bytes[at + i] = t.charCodeAt(i);
    };
    put(0, "RIFF");
    v.setUint32(4, bytes.length - 8, true);
    put(8, "WAVE");
    put(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, 1000, true);
    v.setUint32(28, 2000, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    put(36, "data");
    v.setUint32(40, samples.byteLength, true);
    bytes.set(new Uint8Array(samples.buffer), 44);
    expect(wavSeconds(bytes)).toBeCloseTo(2.4);
    expect(wavSeconds(trimQuiet(bytes))).toBeCloseTo(1.12);
    // All quiet: left as it was, never emptied.
    const quiet = bytes.slice();
    quiet.fill(0, 44);
    expect(wavSeconds(trimQuiet(quiet))).toBeCloseTo(2.4);
    // Twice the letters, twice the time.
    expect(spread(["one", "twotwo"], 3)).toEqual([1, 2]);
  });
});

describe("the video plugin's panel", () => {
  it("makes a video of the page in front: ready, making, then done with its files", async () => {
    const h = host();
    const base = temp("anur-movies-");
    const n = needs();
    const p = activate(h.ctx, { needs: n, base });
    await vi.waitFor(() => {
      expect(h.buttons()).toEqual(["Generate video"]);
    });
    // The page is named on the page itself: the panel says only what a video of it costs.
    await vi.waitFor(() => {
      expect(h.texts()).toEqual(["About 2,000 tokens"]);
    });
    await p.actions?.make?.();
    await vi.waitFor(() => {
      expect(h.has("media")).toBe(true);
    });
    expect(n.proposals).toEqual([{ page: "plans/Onboarding Plan.md", text: DOC, seconds: 15 }]);
    expect(h.panels.some((x) => x.some((y) => y.type === "steps"))).toBe(true);
    expect(h.statuses).toContain("Video: voicing 2 of 2");
    expect(h.statuses.at(-1)).toBeNull();
    const dir = path.join(base, "Team Space");
    expect(files(dir).map((f) => f.replace(/ \d{4}-\d\d-\d\d \d{4}/, ""))).toEqual([
      "Onboarding Plan.json",
      "Onboarding Plan.mp4",
      "Onboarding Plan.vtt",
    ]);
    expect(h.buttons()).toEqual(["Show in Finder", "Generate again", "New video"]);
    const media = h.last().find((x) => x.type === "media");
    await p.actions?.reveal?.();
    expect(h.runs).toEqual([["open", "-R", media?.type === "media" ? media.file : ""]]);
    // Generate again renders the saved script, asking the agent nothing.
    await p.actions?.again?.();
    await vi.waitFor(() => {
      expect(h.statuses.filter((s) => s === null).length).toBe(2);
    });
    expect(n.proposals).toHaveLength(1);
    expect(files(dir)).toHaveLength(3);
  });

  it("asks the agent again once with the problems, then shows them", async () => {
    const h = host();
    const base = temp("anur-movies-");
    const bad = script({ scenes: {} });
    const n = needs({ propose: (input) => (n.proposals.push(input), Promise.resolve(bad)) });
    const p = activate(h.ctx, { needs: n, base });
    await p.actions?.make?.();
    await vi.waitFor(() => {
      expect(h.texts().join(" ")).toMatch(/didn't hold up/);
    });
    expect(n.proposals).toHaveLength(2);
    expect(n.proposals[1]).toMatchObject({
      problems: ['Beat "b1" has no scene.', 'Beat "b2" has no scene.'],
    });
    expect(h.texts()).toContain('Beat "b1" has no scene.');
    expect(files(path.join(base, "Team Space"))).toEqual([]);
  });

  it("asks again once for a deck of cards, and takes the second as it comes", async () => {
    const h = host();
    const base = temp("anur-movies-");
    const cards = script({
      scenes: { b1: { kind: "card", text: "Yours" }, b2: { kind: "card", text: "Kept" } },
    });
    const n = needs({ propose: (input) => (n.proposals.push(input), Promise.resolve(cards)) });
    const p = activate(h.ctx, { needs: n, base });
    await p.actions?.make?.();
    await vi.waitFor(() => {
      expect(h.has("media")).toBe(true);
    });
    expect(n.proposals).toHaveLength(2);
    expect(n.proposals[1]).toMatchObject({
      problems: [expect.stringMatching(/Only 0 of 2 beats are picture or screen/) as unknown],
    });
  });

  it("stops mid-voicing and mid-drawing, leaving no files", async () => {
    for (const at of ["voicing", "drawing"] as const) {
      const h = host();
      const base = temp("anur-movies-");
      const { held, release } = hold();
      const n = needs({
        speak: at === "voicing" ? () => held.then(() => wav(1)) : () => Promise.resolve(wav(1)),
        render: async ({ out, signal }) => {
          writeFileSync(out, "half");
          await held;
          if (signal.aborted) throw new Error("aborted");
        },
      });
      const p = activate(h.ctx, { needs: n, base });
      await p.actions?.make?.();
      await vi.waitFor(() => {
        expect(h.statuses.at(-1)).toMatch(at === "voicing" ? /voicing 1 of 2/ : /drawing/);
      });
      await p.actions?.stop?.();
      expect(h.buttons()).toEqual(["Generate video"]);
      release();
      await new Promise((r) => setTimeout(r, 20));
      expect(files(path.join(base, "Team Space"))).toEqual([]);
      expect(h.has("media")).toBe(false);
    }
  });

  it("says what's missing instead of failing", async () => {
    const h = host();
    activate(h.ctx, { needs: {}, base: temp("anur-movies-") });
    await vi.waitFor(() => {
      expect(h.texts()).toContain("Anur can't draw videos here yet.");
    });
    expect(h.texts()).toContain(
      "Anur's voice isn't here yet. Turn Narration off for a silent video.",
    );
    expect(h.buttons()).toEqual([]);

    const off = host();
    const p = activate(off.ctx, {
      needs: needs({ voiceReady: () => Promise.resolve(false) }),
      base: temp("anur-movies-"),
    });
    await p.actions?.make?.();
    await vi.waitFor(() => {
      expect(off.texts()).toContain("Anur's voice is off. Turn it on, or turn Narration off.");
    });
  });

  it("keeps the job when the page changes, and opens a listed video", async () => {
    const h = host({ narration: false });
    const base = temp("anur-movies-");
    const { held, release } = hold();
    const p = activate(h.ctx, {
      needs: needs({ propose: () => held.then(() => script()) }),
      base,
    });
    await p.actions?.make?.();
    h.setPage(null);
    expect(h.texts()).toEqual(["Generating video"]);
    expect(h.buttons()).toEqual(["Stop"]);
    release();
    await vi.waitFor(() => {
      expect(h.has("media")).toBe(true);
    });
    h.setPage({ path: "Pricing.md", read: () => Promise.resolve("") });
    expect(h.buttons()).toEqual(["Generate video"]);
    const list = h.last().find((x) => x.type === "list");
    const row = list?.type === "list" ? list.rows[0]?.id : undefined;
    await p.actions?.open?.(row);
    // The opened video shows with no title: its row in the list names it.
    expect(h.texts()).toEqual([]);
    expect(h.last().find((x) => x.type === "media")).toMatchObject({
      file: row,
      label: "The first five minutes",
    });
    // New video goes back to the options for the page in front, the list still under them.
    expect(h.buttons()).toEqual(["Show in Finder", "Generate again", "New video"]);
    await p.actions?.new?.();
    expect(h.buttons()).toEqual(["Generate video"]);
    expect(h.has("media")).toBe(false);
    expect(h.has("list")).toBe(true);
  });
});

const PICK = JSON.stringify({ agent: "claude-code", picks: [{ id: "model", value: "opus" }] });

describe("what the person set for their videos", () => {
  it("goes with the question: their instructions and the model they picked", async () => {
    const h = host({ style: " Start with the mistake. ", model: PICK });
    const n = needs();
    const p = activate(h.ctx, { needs: n, base: temp("anur-movies-") });
    await vi.waitFor(() => {
      expect(h.buttons()).toEqual(["Generate video"]);
    });
    // Both are set in the panel itself.
    expect(h.last().some((x) => x.type === "agent" && x.key === "model")).toBe(true);
    expect(h.last().some((x) => x.type === "setting" && x.key === "style")).toBe(true);
    await p.actions?.make?.();
    await vi.waitFor(() => {
      expect(h.has("media")).toBe(true);
    });
    expect(n.proposals).toEqual([
      {
        page: "plans/Onboarding Plan.md",
        text: DOC,
        seconds: 15,
        style: "Start with the mistake.",
        pick: PICK,
      },
    ]);
  });
});
