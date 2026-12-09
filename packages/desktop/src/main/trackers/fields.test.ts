import { describe, expect, it } from "vitest";
import { FIELD_NAMES, merge, type Fields } from "./fields.ts";

const f = (x: Partial<Fields> = {}): Fields => ({
  status: "pending",
  owner: null,
  priority: null,
  due: null,
  title: "Logos",
  ...x,
});

describe("merging a linked heading with its issue", () => {
  it("sends what changed on the map since the last agreement", () => {
    const base = f();
    const m = merge(
      f({ owner: "Duy Tran", priority: "high", due: "2026-12-12" }),
      f(),
      base,
      FIELD_NAMES,
    );
    expect(m.push).toEqual({ owner: "Duy Tran", priority: "high", due: "2026-12-12" });
    expect(m.write).toEqual({});
  });

  it("writes what changed in the tracker since the last agreement", () => {
    const base = f();
    const m = merge(f(), f({ status: "done", owner: "Duy Tran" }), base, FIELD_NAMES);
    expect(m.write).toEqual({ status: "done", owner: "Duy Tran" });
    expect(m.push).toEqual({});
  });

  it("lets the tracker win when both changed the same field", () => {
    const base = f();
    const m = merge(f({ owner: "Sam" }), f({ owner: "Duy Tran" }), base, FIELD_NAMES);
    expect(m.write).toEqual({ owner: "Duy Tran" });
    expect(m.push).toEqual({});
  });

  it("never clears the map's owner with nothing agreed yet, and sends it instead", () => {
    const m = merge(f({ owner: "Duy Tran", status: "in_progress" }), f(), undefined, FIELD_NAMES);
    expect(m.push).toEqual({ owner: "Duy Tran" });
    // Status follows the tracker, as it always has.
    expect(m.write).toEqual({ status: "pending" });
  });

  it("sends a rename on the map, and never renames the heading for a rename in the tracker", () => {
    const base = f({ title: "Logos" });
    expect(merge(f({ title: "New logos" }), f({ title: "Logos" }), base, FIELD_NAMES).push).toEqual(
      {
        title: "New logos",
      },
    );
    const theirs = merge(f({ title: "Logos" }), f({ title: "Brand logos" }), base, FIELD_NAMES);
    expect(theirs.push).toEqual({});
    expect(theirs.agreed.title).toBe("Logos");
    // The next sync, with the tracker's rename still there, sends nothing back over it.
    expect(
      merge(f({ title: "Logos" }), f({ title: "Brand logos" }), theirs.agreed, FIELD_NAMES).push,
    ).toEqual({});
  });

  it("leaves a field the tracker can't change alone", () => {
    const m = merge(f({ owner: "Duy Tran" }), f(), f(), ["status"]);
    expect(m.push).toEqual({});
    expect(m.write).toEqual({});
  });
});
