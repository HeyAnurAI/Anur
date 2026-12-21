// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawMap, type DrawOptions } from "./draw.ts";
import { applyEdits } from "./edit.ts";

const NOTE = "# Plan\n\n## Goals\n\nShip it.\n\n### Ship\n\n### Learn\n\n## Risks\n\n## Budget\n";

/** A map on a note held by a small editor with undo. */
const open = (note = NOTE, options: DrawOptions = {}) => {
  const el = document.createElement("div");
  document.body.append(el);
  let text: string | null = note;
  const past: string[] = [];
  const map = drawMap(el, note, {
    ...options,
    edit: {
      text: () => text,
      apply: (edits) => {
        past.push(text ?? "");
        text = applyEdits(text ?? "", edits);
        // The editor tells the map of every change, its own too.
        map.update(text);
      },
      undo: () => (text = past.pop() ?? text),
      ...options.edit,
    },
  });
  const boxes = () => [...el.querySelectorAll<HTMLElement>(".anur-map-box:not(.anur-map-probe)")];
  const nameOf = (b: Element) => b.querySelector(".anur-map-name")?.textContent;
  const box = (name: string) => {
    const b = boxes().find((x) => nameOf(x) === name);
    if (!b) throw new Error(`no box ${name}`);
    return b;
  };
  const press = (key: string, more: KeyboardEventInit = {}) =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more }),
    );
  const type = (name: string) => {
    const f = el.querySelector<HTMLInputElement>(".anur-map-field");
    if (!f) throw new Error("nothing is being named");
    f.value = name;
  };
  return {
    el,
    map,
    box,
    press,
    type,
    names: () => boxes().map((b) => nameOf(b) ?? "(naming)"),
    text: () => text,
    set: (t: string | null) => (text = t),
    field: () => el.querySelector<HTMLInputElement>(".anur-map-field"),
    picked: () => map.selected()?.name,
  };
};

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("editing on the map", () => {
  it("adds under with Tab, names it, and goes on to the next with Tab", () => {
    const m = open();
    m.box("Risks").click();
    m.map.select(m.map.selected()?.id ?? null);
    m.press("Tab");
    expect(m.field()?.value).toBe("New section");
    m.type("Delay");
    m.press("Tab");
    m.type("Hire late");
    m.press("Enter");
    expect(m.text()).toBe(NOTE.replace("## Risks\n", "## Risks\n\n### Delay\n\n#### Hire late\n"));
    expect(m.picked()).toBe("Hire late");
    expect(m.field()).toBeNull();
  });

  it("adds beside with Enter, and under for the title", () => {
    const m = open();
    m.map.select(2);
    m.press("Enter");
    m.type("Sell");
    m.press("Enter");
    expect(m.text()).toBe(NOTE.replace("### Ship\n", "### Ship\n\n### Sell\n"));
    m.map.select(0);
    m.press("Enter");
    m.type("Team");
    m.press("Enter");
    expect(m.text()?.endsWith("## Budget\n\n## Team\n")).toBe(true);
  });

  it("renames on a double-click; Escape leaves the name, a click elsewhere keeps it", () => {
    const m = open();
    m.box("Goals").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    m.type("Aims");
    m.press("Escape");
    expect(m.text()).toBe(NOTE);
    m.map.rename(1);
    m.type("Aims");
    m.field()?.blur();
    expect(m.text()).toBe(NOTE.replace("## Goals", "## Aims"));
  });

  it("keeps the name being typed when the note changes elsewhere", () => {
    const m = open();
    m.map.rename(5);
    m.type("Money");
    m.set(NOTE.replace("Ship it.", "Ship it.\n\n### First"));
    m.map.update(m.text() ?? "");
    expect(m.field()?.value).toBe("Money");
    m.press("Enter");
    expect(m.text()).toContain("### First");
    expect(m.text()).toContain("## Money");
    expect(m.text()).not.toContain("## Budget");
  });

  it("deletes with Backspace, never the title, and undoes", () => {
    const m = open();
    m.map.select(1);
    m.press("Backspace");
    expect(m.names()).toEqual(["Plan", "Risks", "Budget"]);
    expect(m.picked()).toBe("Plan");
    m.press("Backspace");
    expect(m.names()).toEqual(["Plan", "Risks", "Budget"]);
    m.press("z", { metaKey: true });
    expect(m.text()).toBe(NOTE);
    expect(m.names()).toContain("Ship");
  });

  it("undoes again and again, though what was picked is gone", () => {
    const m = open();
    m.map.select(4);
    m.press("Tab");
    m.type("Delay");
    m.press("Tab");
    m.type("Hire late");
    m.press("Enter");
    for (let i = 0; i < 4; i++) m.press("z", { metaKey: true });
    expect(m.text()).toBe(NOTE);
    expect(m.picked()).toBe("Risks");
  });

  it("edits the note as it is now, not as the map last drew it", () => {
    const m = open();
    m.map.select(5);
    m.set(NOTE.replace("# Plan\n", "# Plan\n\nA line typed a moment ago.\n\n## Early\n"));
    m.map.remove(5);
    expect(m.text()).toContain("A line typed a moment ago.");
    expect(m.text()).toContain("## Early");
    expect(m.text()).not.toContain("## Budget");
    // Gone meanwhile: nothing else goes in its place.
    m.set("# Plan\n\n## Other\n");
    m.map.remove(2);
    expect(m.text()).toBe("# Plan\n\n## Other\n");
  });

  it("changes nothing while the note can't be changed", () => {
    const m = open();
    m.map.select(1);
    m.set(null);
    for (const k of ["Tab", "Enter", "Backspace", "F2"]) m.press(k);
    expect(m.field()).toBeNull();
    expect(m.names()).toEqual(["Plan", "Goals", "Ship", "Learn", "Risks", "Budget"]);
  });

  it("keeps what's folded with its own section through a delete and a move", () => {
    const m = open(NOTE.replace("## Budget\n", "## Budget\n\n### Travel\n"));
    m.box("Budget").querySelector<HTMLButtonElement>(".anur-map-fold")?.click();
    expect(m.names()).not.toContain("Travel");
    m.map.remove(m.map.layout().boxes.find((b) => b.name === "Risks")?.id ?? -1);
    expect(m.names()).toEqual(["Plan", "Goals", "Ship", "Learn", "Budget"]);
  });

  it("drags a box onto another, and lets go of a drag with Escape", () => {
    const m = open();
    const at = (name: string) => {
      const b = m.map.layout().boxes.find((x) => x.name === name);
      if (!b) throw new Error(name);
      return b;
    };
    // The view isn't fitted in a host with no size: map units are the pointer's.
    const drag = (from: string, to: string, end: () => void) => {
      const [a, b] = [at(from), at(to)];
      const ev = (type: string, x: number, y: number) =>
        new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
      m.box(from).dispatchEvent(ev("pointerdown", a.x, a.y));
      window.dispatchEvent(ev("pointermove", b.x + 5, b.y));
      window.dispatchEvent(ev("pointermove", b.x, b.y));
      expect(m.el.querySelector(".anur-map-slot")).not.toBeNull();
      expect(m.box(to).classList.contains("taking")).toBe(true);
      end();
      window.dispatchEvent(ev("pointerup", b.x, b.y));
    };
    drag("Risks", "Budget", () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(m.text()).toBe(NOTE);
    drag("Risks", "Budget", () => undefined);
    expect(m.text()).toBe(NOTE.replace("## Risks\n\n## Budget\n", "## Budget\n\n### Risks\n"));
    expect(m.picked()).toBe("Risks");
    expect(m.el.querySelector(".anur-map-slot, .held, .taking")).toBeNull();
  });

  it("writes marks in the heading and shows them on the box", () => {
    const m = open();
    m.map.mark(4, { status: "done", owner: "duy", due: "2020-01-02" });
    expect(m.text()).toContain("## Risks ✅ @duy 📅 2020-01-02");
    expect(m.box("Risks").querySelector(".anur-map-marks")?.textContent).toBe("✅ @duyJan 2, 2020");
    expect(m.box("Risks").querySelector(".late")).toBeNull();
    m.map.mark(4, { status: null });
    expect(m.box("Risks").querySelector(".late")).not.toBeNull();
  });
});

describe("reading on the map", () => {
  it("shows its keys only when it can be edited", () => {
    expect(open().el.querySelector(".anur-map-keys")?.textContent).toContain("Tab add under");
    const el = document.createElement("div");
    drawMap(el, NOTE);
    expect(el.querySelector(".anur-map-keys")).toBeNull();
  });

  it("moves between boxes with the arrows", () => {
    const m = open();
    m.map.select(0);
    m.press("ArrowRight");
    const first = m.map.selected();
    expect(first?.side).toBe(1);
    m.press("ArrowLeft");
    expect(m.picked()).toBe("Plan");
  });

  it("shows one branch alone, in its own colour, and goes back", () => {
    const m = open();
    const tint = m.map.layout().boxes.find((b) => b.name === "Ship")?.tint;
    m.map.focusBranch(1);
    expect(m.names()).toEqual(["Goals", "Ship", "Learn"]);
    expect(m.map.layout().boxes.find((b) => b.name === "Ship")?.tint).toEqual(tint);
    expect(m.el.querySelector(".anur-map-crumb")?.textContent).toContain("Inside Goals");
    // A box beside the one in the middle would be out of sight: it goes under.
    m.press("Enter");
    m.type("Sell");
    m.press("Enter");
    expect(m.names()).toEqual(["Goals", "Ship", "Learn", "Sell"]);
    m.press("Escape");
    expect(m.names()).toHaveLength(7);
  });

  it("opens a card with a box's text when the pointer rests on it, and none without text", () => {
    vi.useFakeTimers();
    const m = open(NOTE, { card: (el, md) => (el.textContent = md) });
    const rest = (name: string) => {
      m.box(name).dispatchEvent(new PointerEvent("pointerenter"));
      vi.advanceTimersByTime(800);
      return m.el.querySelector(".anur-map-card")?.textContent;
    };
    expect(rest("Goals")).toBe("Ship it.");
    m.box("Goals").dispatchEvent(new PointerEvent("pointerleave"));
    vi.advanceTimersByTime(300);
    expect(m.el.querySelector(".anur-map-card")).toBeNull();
    expect(rest("Risks")).toBeUndefined();
  });
});
