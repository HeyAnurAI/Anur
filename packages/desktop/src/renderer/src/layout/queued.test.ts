import { describe, expect, it } from "vitest";
import { queue, queuedNow, setQueued } from "./queued.ts";

describe("queued messages", () => {
  it("are kept outside the chat panel, in order, per chat", () => {
    queue("a", "first", []);
    queue("a", "second", [{ path: "/x.md", name: "x.md" }]);
    queue("b", "other", []);
    // A remounted panel reads the same store: nothing it held is lost.
    expect(queuedNow().a?.map((q) => q.text)).toEqual(["first", "second"]);
    expect(queuedNow().a?.[1]?.files).toEqual([{ path: "/x.md", name: "x.md" }]);
    expect(queuedNow().b?.map((q) => q.text)).toEqual(["other"]);
    const ids = queuedNow().a?.map((q) => q.id) ?? [];
    expect(new Set(ids).size).toBe(2);
  });

  it("takes the next one off when it's sent", () => {
    setQueued((q) => ({ ...q, a: (q.a ?? []).slice(1) }));
    expect(queuedNow().a?.map((q) => q.text)).toEqual(["second"]);
  });
});
