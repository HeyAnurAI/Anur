import { describe, expect, it } from "vitest";
import {
  TOUR,
  bubbleAt,
  inSight,
  loadTips,
  partInSight,
  saveTips,
  tipDue,
  type Rect,
  type TipFacts,
} from "./tour.ts";

const bubble = { width: 300, height: 150 };
const apart = (a: Rect, b: Rect) =>
  a.left + a.width <= b.left ||
  b.left + b.width <= a.left ||
  a.top + a.height <= b.top ||
  b.top + b.height <= a.top;

describe("the tour", () => {
  it("is four short tips, and never calls a pick a decision", () => {
    expect(TOUR).toHaveLength(4);
    for (const s of TOUR) {
      expect(s.title.length).toBeLessThan(40);
      expect(s.text.split(/[.:] /).length).toBeLessThanOrEqual(2);
      expect(`${s.title} ${s.text}`).not.toMatch(/decid|decision/i);
    }
  });

  it("suits any exercise: no talk of notes", () => {
    for (const s of TOUR) expect(s.text).not.toMatch(/\bnotes?\b/i);
  });

  it("never covers what it points at, in the smallest window", () => {
    const win = { width: 900, height: 600 };
    const targets: [number, Rect][] = [
      [0, { left: 330, top: 260, width: 180, height: 60 }],
      [0, { left: 60, top: 50, width: 180, height: 60 }],
      [1, { left: 520, top: 300, width: 120, height: 34 }],
      [2, { left: 615, top: 440, width: 267, height: 122 }],
      [3, { left: 690, top: 6, width: 120, height: 32 }],
    ];
    for (const [step, target] of targets) {
      const at = { ...bubbleAt(target, TOUR[step]?.sides ?? [], bubble, win), ...bubble };
      expect(apart(at, target)).toBe(true);
      expect(inSight(at, { left: 0, top: 0, ...win })).toBe(true);
    }
  });

  it("takes the side that covers no other box", () => {
    const target = { left: 600, top: 400, width: 180, height: 60 };
    const other = { left: 600, top: 300, width: 180, height: 60 };
    const win = { width: 1440, height: 900 };
    const at = { ...bubbleAt(target, ["above", "below"], bubble, win, [other]), ...bubble };
    expect(at.top).toBeGreaterThan(target.top);
    expect(apart(at, other)).toBe(true);
  });

  it("slides off the map's buttons rather than sit on Fit", () => {
    const composer = { left: 605, top: 450, width: 280, height: 90 };
    const fit = { left: 445, top: 515, width: 50, height: 32 };
    const useRow = { left: 605, top: 300, width: 280, height: 130 };
    const win = { width: 900, height: 600 };
    const around = [composer, fit, useRow];
    const at = { ...bubbleAt(composer, ["left", "above"], bubble, win, around), ...bubble };
    expect(apart(at, fit)).toBe(true);
    expect(apart(at, composer)).toBe(true);
    expect(apart(at, useRow)).toBe(true);
  });

  it("rings the part in sight of a target the frame cuts off", () => {
    const frame = { left: 48, top: 88, width: 552, height: 480 };
    expect(partInSight({ left: 540, top: 100, width: 200, height: 60 }, frame)).toEqual({
      left: 540,
      top: 100,
      width: 60,
      height: 60,
    });
    expect(partInSight({ left: 590, top: 100, width: 200, height: 60 }, frame)).toBeNull();
  });

  it("knows a target that is only partly in sight", () => {
    const frame = { left: 48, top: 88, width: 500, height: 400 };
    expect(inSight({ left: 60, top: 100, width: 100, height: 50 }, frame)).toBe(true);
    expect(inSight({ left: 500, top: 100, width: 100, height: 50 }, frame)).toBe(false);
  });
});

const nothing: TipFacts = {
  ideas: false,
  kept: false,
  pickedBox: false,
  foundActions: false,
  answered: false,
  chatOpen: false,
  openedPage: false,
};
const none = new Set<never>();

describe("a tip comes at its moment", () => {
  it("shows nothing at the start, before the person has done anything", () => {
    expect(tipDue(nothing, none)).toBeNull();
  });

  it("waits for what each one is about", () => {
    expect(tipDue({ ...nothing, ideas: true }, none)).toBe("pick");
    expect(tipDue({ ...nothing, pickedBox: true }, none)).toBe("actions");
    expect(tipDue({ ...nothing, answered: true, chatOpen: true }, none)).toBe("ask");
    expect(tipDue({ ...nothing, kept: true }, none)).toBe("page");
  });

  it("never teaches what the person already did", () => {
    expect(tipDue({ ...nothing, ideas: true, kept: true, openedPage: true }, none)).toBeNull();
    expect(tipDue({ ...nothing, pickedBox: true, foundActions: true }, none)).toBeNull();
    expect(tipDue({ ...nothing, kept: true, openedPage: true }, none)).toBeNull();
  });

  it("shows each once, then the next that is due, in the tour's order", () => {
    const all = { ...nothing, ideas: true, pickedBox: true, answered: true, chatOpen: true };
    expect(tipDue(all, none)).toBe("pick");
    expect(tipDue(all, new Set(["pick"] as const))).toBe("actions");
    expect(tipDue(all, new Set(["pick", "actions"] as const))).toBe("ask");
    expect(tipDue(all, new Set(["pick", "actions", "ask"] as const))).toBeNull();
  });

  it("waits for a chat to be open to point at where to ask, and holds back no other tip", () => {
    expect(tipDue({ ...nothing, answered: true }, none)).toBeNull();
    expect(tipDue({ ...nothing, answered: true, kept: true }, none)).toBe("page");
  });

  it("leaves out a tip with nothing to point at, as the web map has no page", () => {
    const facts = { ...nothing, kept: true };
    expect(tipDue(facts, none)).toBe("page");
    expect(tipDue(facts, none, ["page"])).toBeNull();
  });

  it("keeps what was seen and done, and reads nonsense as nothing", () => {
    const m = new Map<string, string>();
    const store = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
    saveTips(store, { seen: ["ask"], kept: true, foundActions: false, openedPage: true });
    expect(loadTips(store)).toEqual({
      seen: ["ask"],
      kept: true,
      foundActions: false,
      openedPage: true,
    });
    m.set("anur.tips", '{"seen":["gone","pick"],"kept":"yes"}');
    expect(loadTips(store)).toEqual({
      seen: ["pick"],
      kept: false,
      foundActions: false,
      openedPage: false,
    });
    m.set("anur.tips", "not json");
    expect(loadTips(store).seen).toEqual([]);
  });
});
