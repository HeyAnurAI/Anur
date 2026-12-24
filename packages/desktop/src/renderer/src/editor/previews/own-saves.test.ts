import { describe, expect, it } from "vitest";
import { ownSaves } from "./own-saves.ts";

/** A save or a list the test ends by hand. */
const held = () => {
  let end: () => void = () => undefined;
  const done = new Promise<void>((res) => {
    end = res;
  });
  return { done, end };
};

describe("the page's own saves of its previews", () => {
  it("takes a list asked for and back with no save around it", () => {
    const saves = ownSaves();
    expect(saves.asked().fresh()).toBe(true);
  });

  it("leaves out a list asked for before a save began: it still has the landed edit", async () => {
    const saves = ownSaves();
    const list = saves.asked();
    const save = held();
    const saving = saves.save(() => save.done);
    expect(list.fresh()).toBe(false);
    save.end();
    await saving;
    // Even once the save is in: the list was read before it.
    expect(list.fresh()).toBe(false);
  });

  it("leaves out a list asked for while a save runs, whichever answers first", async () => {
    const saves = ownSaves();
    const save = held();
    const saving = saves.save(() => save.done);
    const list = saves.asked();
    expect(list.fresh()).toBe(false);
    save.end();
    await saving;
    expect(list.fresh()).toBe(false);
    // Asked again once the saves are in, the list is the page's own.
    await saves.settled();
    expect(saves.asked().fresh()).toBe(true);
  });

  it("waits for every save begun, a failed one too", async () => {
    const saves = ownSaves();
    const first = held();
    const second = held();
    void saves.save(() => first.done);
    void saves
      .save(() => second.done.then(() => Promise.reject(new Error("disk"))))
      .catch(() => undefined);
    let settled = false;
    void saves.settled().then(() => {
      settled = true;
    });
    first.end();
    await first.done;
    await Promise.resolve();
    expect(settled).toBe(false);
    second.end();
    await saves.settled();
    expect(saves.asked().fresh()).toBe(true);
  });
});
