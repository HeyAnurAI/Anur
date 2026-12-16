import { describe, expect, it, vi } from "vitest";
import { actionAsker } from "./ask-action.ts";

const call = { action: "box.keep", value: null, text: null, boxes: ["Goal"] };

describe("actionAsker", () => {
  it("hands the action to the page and answers with what the page said", async () => {
    const actions = actionAsker();
    let asked: { id: string; boxes: string[] } | null = null;
    const done = actions.ask((ask) => {
      asked = ask;
      return true;
    }, call);
    expect(asked).toMatchObject({ action: "box.keep", boxes: ["Goal"] });
    actions.done((asked as unknown as { id: string }).id, { ok: true, says: "Kept Goal." });
    await expect(done).resolves.toEqual({ ok: true, says: "Kept Goal." });
  });

  it("says no window has the folder when no page takes it", async () => {
    await expect(actionAsker().ask(() => false, call)).resolves.toEqual({
      ok: false,
      says: "The app has no window open on this folder.",
    });
  });

  it("gives up when the page never answers", async () => {
    vi.useFakeTimers();
    const done = actionAsker(5000).ask(() => true, call);
    vi.advanceTimersByTime(5000);
    await expect(done).resolves.toEqual({ ok: false, says: "The app didn't answer." });
    vi.useRealTimers();
  });
});
