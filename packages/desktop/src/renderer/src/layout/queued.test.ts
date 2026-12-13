import { describe, expect, it } from "vitest";
import { queue, queuedNow, sendsAway, setQueued, showDoc, shownDocsNow } from "./queued.ts";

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

describe("a queued message sent while another doc is shown", () => {
  const q = { t1: [{ id: 1, text: "next", files: [] }] };
  const done = { path: "Alpha.md", thread: { id: "t1", busy: false } };

  it("goes to its own chat once that chat is done and its doc isn't shown", () => {
    expect(sendsAway(done, q, new Map(), new Set())?.text).toBe("next");
    expect(sendsAway({ ...done, thread: { id: "t2", busy: false } }, q, new Map(), new Set())).toBe(
      null,
    );
  });

  it("waits while the agent works, or while it's already on its way", () => {
    expect(sendsAway({ ...done, thread: { id: "t1", busy: true } }, q, new Map(), new Set())).toBe(
      null,
    );
    expect(sendsAway(done, q, new Map(), new Set(["t1"]))).toBe(null);
  });

  it("is left to the panel while its doc is shown, with the page's own text", () => {
    const hide = showDoc("Alpha.md");
    const hideToo = showDoc("Alpha.md");
    expect(sendsAway(done, q, shownDocsNow(), new Set())).toBe(null);
    hide();
    expect(sendsAway(done, q, shownDocsNow(), new Set())).toBe(null);
    hideToo();
    expect(sendsAway(done, q, shownDocsNow(), new Set())?.text).toBe("next");
  });
});
