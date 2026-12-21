// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawMap } from "./draw.ts";
import type { MapBox } from "./layout.ts";

const NOTE = `# Plan

## Goals

### Ship

### Learn

## Risks

## Budget
`;

const host = () => {
  const el = document.createElement("div");
  document.body.append(el);
  return el;
};
const boxes = (el: HTMLElement) => [
  ...el.querySelectorAll<HTMLElement>(".anur-map-box:not(.anur-map-probe)"),
];
const names = (el: HTMLElement) =>
  boxes(el).map((b) => b.querySelector(".anur-map-name")?.textContent);
const boxNamed = (el: HTMLElement, name: string) => {
  const b = boxes(el).find((x) => x.querySelector(".anur-map-name")?.textContent === name);
  if (!b) throw new Error(`no box ${name}`);
  return b;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("drawMap", () => {
  it("draws one box per section, and a line to each but the title", () => {
    const el = host();
    drawMap(el, NOTE);
    expect(names(el)).toEqual(["Plan", "Goals", "Ship", "Learn", "Risks", "Budget"]);
    expect(el.querySelectorAll(".anur-map-line")).toHaveLength(5);
  });

  it("draws the title dark, the top level as boxes and deeper sections as pills", () => {
    const el = host();
    drawMap(el, NOTE);
    expect(boxNamed(el, "Plan").classList.contains("title")).toBe(true);
    expect(boxNamed(el, "Goals").classList.contains("pill")).toBe(false);
    expect(boxNamed(el, "Ship").classList.contains("pill")).toBe(true);
  });

  it("colours each branch, and its lines in the same colour", () => {
    const el = host();
    drawMap(el, NOTE);
    const goals = boxNamed(el, "Goals");
    expect(goals.classList.contains("tinted")).toBe(true);
    const tint = goals.style.getPropertyValue("--tint-line");
    expect(tint).not.toBe("");
    expect(boxNamed(el, "Ship").style.getPropertyValue("--tint-line")).toBe(tint);
    expect(boxNamed(el, "Risks").style.getPropertyValue("--tint-line")).not.toBe(tint);
  });

  it("folds a branch and opens it again", () => {
    const el = host();
    drawMap(el, NOTE);
    const fold = () => boxNamed(el, "Goals").querySelector<HTMLButtonElement>(".anur-map-fold");
    expect(fold()?.classList.contains("shut")).toBe(false);
    fold()?.click();
    expect(names(el)).toEqual(["Plan", "Goals", "Risks", "Budget"]);
    expect(fold()?.classList.contains("shut")).toBe(true);
    expect(fold()?.textContent).toBe("2");
    fold()?.click();
    expect(names(el)).toContain("Ship");
  });

  it("gives a fold button only to boxes with something under them", () => {
    const el = host();
    drawMap(el, NOTE);
    expect(boxNamed(el, "Plan").querySelector(".anur-map-fold")).toBeNull();
    expect(boxNamed(el, "Risks").querySelector(".anur-map-fold")).toBeNull();
  });

  it("tells the host which box was clicked or entered, with where its heading is", () => {
    const el = host();
    const onBox = vi.fn<(b: MapBox) => void>();
    drawMap(el, NOTE, { onBox });
    boxNamed(el, "Risks").click();
    boxNamed(el, "Budget").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onBox.mock.calls.map(([b]) => [b.name, b.from])).toEqual([
      ["Risks", NOTE.indexOf("## Risks")],
      ["Budget", NOTE.indexOf("## Budget")],
    ]);
  });

  it("runs a box's hover button without also clicking the box", () => {
    const el = host();
    const onBox = vi.fn<(b: MapBox) => void>();
    const asked: string[] = [];
    drawMap(el, NOTE, {
      onBox,
      boxActions: (b) => [{ label: "Ask on this in Anur", run: () => asked.push(b.name) }],
    });
    const btn = boxNamed(el, "Goals").querySelector<HTMLButtonElement>(".anur-map-acts button");
    expect(btn?.textContent).toBe("Ask on this in Anur");
    btn?.click();
    expect(asked).toEqual(["Goals"]);
    expect(onBox).not.toHaveBeenCalled();
  });

  it("redraws on update and keeps what's folded in the same note", () => {
    const el = host();
    const map = drawMap(el, NOTE, { fileName: "Plan.md" });
    boxNamed(el, "Goals").querySelector<HTMLButtonElement>(".anur-map-fold")?.click();
    map.update(`${NOTE}\n## Team\n`, "Plan.md");
    expect(names(el)).toEqual(["Plan", "Goals", "Risks", "Budget", "Team"]);
  });

  it("keeps the same section folded when one is added above it", () => {
    const el = host();
    const map = drawMap(el, NOTE, { fileName: "Plan.md" });
    boxNamed(el, "Goals").querySelector<HTMLButtonElement>(".anur-map-fold")?.click();
    map.update(NOTE.replace("## Goals", "## Why\n\n### Now\n\n## Goals"), "Plan.md");
    expect(names(el)).toEqual(["Plan", "Why", "Now", "Goals", "Risks", "Budget"]);
  });

  it("keeps a section folded while its heading is typed", () => {
    const el = host();
    const map = drawMap(el, NOTE, { fileName: "Plan.md" });
    boxNamed(el, "Goals").querySelector<HTMLButtonElement>(".anur-map-fold")?.click();
    map.update(NOTE.replace("## Goals", "## Goals for May"), "Plan.md");
    expect(names(el)).toEqual(["Plan", "Goals for May", "Risks", "Budget"]);
  });

  describe("in a host with a size", () => {
    let resized: () => void = () => undefined;
    let width = 0;
    beforeEach(() => {
      width = 0;
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(cb: () => void) {
            resized = cb;
          }
          observe() {}
          disconnect() {}
        },
      );
      const proto = HTMLElement.prototype;
      vi.spyOn(proto, "clientWidth", "get").mockImplementation(() => width);
      vi.spyOn(proto, "clientHeight", "get").mockImplementation(() => width);
      vi.spyOn(proto, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(0, 0, width && 200, width && 30),
      );
    });
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });
    const resize = (to: number) => {
      width = to;
      resized();
    };
    const view = (el: HTMLElement) =>
      el.querySelector<HTMLElement>(".anur-map-plane")?.style.transform ?? "";

    it("guesses sizes while hidden, and measures once it's shown", () => {
      const el = host();
      const map = drawMap(el, NOTE);
      expect(map.layout().boxes[1]?.w).toBeGreaterThan(20);
      expect(view(el)).toBe("");
      resize(400);
      expect(map.layout().boxes[1]?.w).toBe(201);
      expect(view(el)).toContain("scale(");
    });

    it("keeps to the smallest fit it's given, centred on the title", () => {
      const el = host();
      drawMap(el, NOTE, { minFitScale: 0.7 });
      resize(300);
      expect(view(el)).toBe("translate(150px, 150px) scale(0.7)");
    });

    it("fits again when the host is resized, until the view is moved", () => {
      const el = host();
      const map = drawMap(el, NOTE);
      resize(300);
      const small = view(el);
      resize(600);
      const large = view(el);
      expect(large).not.toBe(small);
      el.querySelector(".anur-map")?.dispatchEvent(new WheelEvent("wheel", { deltaX: 5 }));
      const panned = view(el);
      expect(panned).not.toBe(large);
      resize(300);
      expect(view(el)).toBe(panned);
      map.fit();
      expect(view(el)).toBe(small);
    });
  });

  it("forgets what's folded when another note is drawn", () => {
    const el = host();
    const map = drawMap(el, NOTE, { fileName: "Plan.md" });
    boxNamed(el, "Goals").querySelector<HTMLButtonElement>(".anur-map-fold")?.click();
    map.update(NOTE, "Other.md");
    expect(names(el)).toContain("Ship");
  });

  it("names a note with no title heading by its file", () => {
    const el = host();
    drawMap(el, "## One\n\n## Two\n", { fileName: "Ideas.md" });
    expect(names(el)[0]).toBe("Ideas");
  });

  it("draws nothing for an empty note", () => {
    const el = host();
    const map = drawMap(el, "", {});
    expect(map.layout().boxes.length).toBeLessThanOrEqual(1);
    expect(el.querySelectorAll(".anur-map-line")).toHaveLength(0);
  });

  it("leaves the host empty when destroyed", () => {
    const el = host();
    drawMap(el, NOTE).destroy();
    expect(el.childElementCount).toBe(0);
  });
});
