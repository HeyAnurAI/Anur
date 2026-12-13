import { describe, expect, it } from "vitest";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { LAND_TRIES, setsToLand } from "./land-tasks.ts";

const set = (more: Record<string, unknown> = {}) => ({
  kind: "options" as const,
  turn: "u1",
  options: [
    { id: "a", title: "Draft the email", text: "", task: true },
    { id: "b", title: "Pick two communities", text: "", task: true },
  ],
  used: null,
  explored: [],
  within: null,
  heading: null,
  several: true,
  added: [] as string[],
  skipped: [] as string[],
  lands: true,
  ...more,
});
const chat = (items: unknown[], path: string[] | null = ["Plan", "Outreach"]) =>
  ({
    id: "t1",
    section: "s",
    path,
    title: "Plan",
    closed: false,
    busy: false,
    items,
  }) as unknown as ThreadView;

describe("which tasks the page lands (2026-12-11)", () => {
  it("lands every task of a set marked to land that isn't in the doc yet", () => {
    const got = setsToLand([chat([set({ added: ["a"] })])], new Map());
    expect(got.map((x) => x.options.map((o) => o.id))).toEqual([["b"]]);
  });

  it("never lands a set still being written, an idea set, or one with every task decided", () => {
    const tries = new Map<string, number>();
    expect(setsToLand([chat([set({ drafting: true })])], tries)).toEqual([]);
    expect(setsToLand([chat([set({ lands: undefined })])], tries)).toEqual([]);
    expect(setsToLand([chat([set({ added: ["a"], skipped: ["b"] })])], tries)).toEqual([]);
    expect(setsToLand([chat([set()], null)], tries)).toEqual([]);
  });

  it("lands a set proposed for another box, whose box is drawn though its chat's isn't (2026-12-12)", () => {
    const got = setsToLand([chat([set({ box: ["Plan", "Budget"] })], null)], new Map());
    expect(got).toHaveLength(1);
  });

  it("tries a set again while it isn't in, and stops after three tries", () => {
    const tries = new Map<string, number>();
    const views = [chat([set()])];
    for (let i = 0; i < LAND_TRIES; i++) expect(setsToLand(views, tries)).toHaveLength(1);
    expect(setsToLand(views, tries)).toEqual([]);
  });
});
