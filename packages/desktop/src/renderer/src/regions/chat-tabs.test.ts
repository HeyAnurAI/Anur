import { describe, expect, it } from "vitest";
import {
  NO_TABS,
  back,
  close,
  cycle,
  fitTabs,
  forget,
  frontChat,
  loadTabs,
  openBehind,
  openHere,
  openNew,
  prune,
  saveTabs,
  stripShown,
  swap,
  type ChatTabs,
} from "./chat-tabs.ts";

const s = (tabs: (string | null)[], front = 0): ChatTabs => ({ tabs, front });

const store = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
  };
};

describe("chat tabs", () => {
  it("is the panel as it was until a chat opens: one tab of the box's chats, no strip", () => {
    expect(frontChat(NO_TABS)).toBeNull();
    expect(stripShown(NO_TABS)).toBe(false);
    const one = openHere(NO_TABS, "a");
    expect(one).toEqual(s(["a"]));
    expect(stripShown(one)).toBe(true);
  });

  it("opens a clicked chat in this tab, as before tabs", () => {
    expect(openHere(s(["a", "b"], 0), "c")).toEqual(s(["c", "b"], 0));
  });

  it("brings a chat already in a tab to the front there, never in two tabs", () => {
    expect(openHere(s(["a", "b"], 0), "b")).toEqual(s(["a", "b"], 1));
    // From the box's chats: the empty tab goes, as the chat it was for is open elsewhere.
    expect(openHere(s(["a", null], 1), "a")).toEqual(s(["a"], 0));
  });

  it("← sends this tab back to the box's chats, and keeps one such tab", () => {
    expect(back(s(["a", "b"], 1))).toEqual(s(["a", null], 1));
    expect(back(s([null, "a", "b"], 2))).toEqual(s(["a", null], 1));
    expect(back(s([null], 0))).toEqual(s([null], 0));
  });

  it("opens ⌘-clicks and runs behind, the front staying put", () => {
    expect(openBehind(s(["a", "b"], 0), "c")).toEqual(s(["a", "b", "c"], 0));
    // Several in a row keep the order they were opened in.
    expect(openBehind(openBehind(s(["a"], 0), "b"), "c")).toEqual(s(["a", "b", "c"], 0));
    expect(openBehind(s([null], 0), "c")).toEqual(s([null, "c"], 0));
    expect(openBehind(s(["a", "c"], 0), "c")).toEqual(s(["a", "c"], 0));
  });

  it("New chat is a tab in front, reusing the one tab of the box's chats", () => {
    expect(openNew(s(["a"], 0))).toEqual(s(["a", null], 1));
    expect(openNew(s([null, "a"], 1))).toEqual(s([null, "a"], 0));
    // A chat started from the box's chats fills that tab; from a chat, it gets its own.
    expect(openNew(s(["a", null], 1), "n")).toEqual(s(["a", "n"], 1));
    expect(openNew(s(["a", "b"], 0), "n")).toEqual(s(["a", "n", "b"], 1));
    expect(openNew(s(["a", "b"], 0), "b")).toEqual(s(["a", "b"], 1));
  });

  it("closes a tab, the front moving to the next one, else the one before", () => {
    expect(close(s(["a", "b", "c"], 1), 1)).toEqual(s(["a", "c"], 1));
    expect(close(s(["a", "b", "c"], 2), 2)).toEqual(s(["a", "b"], 1));
    expect(close(s(["a", "b", "c"], 2), 0)).toEqual(s(["b", "c"], 1));
    expect(close(s(["a", "b", "c"], 0), 2)).toEqual(s(["a", "b"], 0));
    expect(close(s(["a"], 0), 0)).toEqual(NO_TABS);
    expect(close(s(["a"], 0), 3)).toEqual(s(["a"], 0));
  });

  it("drops a deleted chat's tab, and tabs whose chat is gone", () => {
    expect(forget(s(["a", "b"], 1), "b")).toEqual(s(["a"], 0));
    expect(forget(s(["a"], 0), "z")).toEqual(s(["a"], 0));
    expect(prune(s(["a", "x", "b", "y"], 2), (id) => id === "a" || id === "b")).toEqual(
      s(["a", "b"], 1),
    );
  });

  it("swaps a starting chat for its real one, or empties its tab", () => {
    expect(swap(s(["a", "starting:1"], 1), "starting:1", "t1")).toEqual(s(["a", "t1"], 1));
    expect(swap(s(["a", "starting:1"], 1), "starting:1", null)).toEqual(s(["a", null], 1));
    // Emptied beside another empty tab: one stays, the front on it.
    expect(swap(s([null, "starting:1"], 1), "starting:1", null)).toEqual(s([null], 0));
    // A plan's next step in the tab its last step was in.
    expect(swap(s(["a", "step1"], 0), "step1", "step2")).toEqual(s(["a", "step2"], 0));
    expect(swap(s(["a", "b"], 0), "b", "a")).toEqual(s(["a"], 0));
    expect(swap(s(["a"], 0), "z", "q")).toEqual(s(["a"], 0));
  });

  it("cycles round the ends", () => {
    expect(cycle(s(["a", "b", "c"], 2), 1).front).toBe(0);
    expect(cycle(s(["a", "b", "c"], 0), -1).front).toBe(2);
    expect(cycle(s(["a"], 0), 1).front).toBe(0);
  });
});

describe("which tabs fit", () => {
  it("shows them all when they fit", () => {
    expect(fitTabs([100, 100, 100], 300, 0, 30, 100)).toEqual([0, 1, 2]);
  });

  it("puts the rest behind the chevron, with room for it", () => {
    expect(fitTabs([100, 100, 100, 100], 330, 0, 30, 100)).toEqual([0, 1, 2]);
    expect(fitTabs([100, 100, 100, 100], 329, 0, 30, 100)).toEqual([0, 1]);
  });

  it("always shows the tab in front, in the last place", () => {
    expect(fitTabs([100, 100, 100, 100, 100], 330, 4, 30, 100)).toEqual([0, 1, 4]);
  });

  it("counts the space between tabs", () => {
    expect(fitTabs([100, 100], 204, 0, 30, 100, 2)).toEqual([0, 1]);
    expect(fitTabs([100, 100], 203, 0, 30, 100, 2)).toEqual([0]);
  });

  it("shrinks tabs to their least before any go behind the chevron", () => {
    // The panel as it opens, 299 px: three long names shrink and all show.
    expect(fitTabs([110, 160, 160], 240, 2, 60)).toEqual([0, 1, 2]);
    expect(fitTabs([110, 160, 160, 160], 240, 0, 60)).toEqual([0, 1]);
    // A short tab takes only its own width.
    expect(fitTabs([60, 160, 160], 220, 0, 60)).toEqual([0, 1, 2]);
  });
});

describe("kept tabs", () => {
  it("keeps a doc's tabs, without chats still starting", () => {
    const st = store();
    saveTabs(st, "Plan.md", s(["a", "starting:9", "b"], 2));
    expect(loadTabs(st, "Plan.md")).toEqual(s(["a", null, "b"], 2));
    expect(loadTabs(st, "Other.md")).toEqual(NO_TABS);
  });

  it("keeps nothing for the panel as it was", () => {
    const st = store();
    saveTabs(st, "Plan.md", s(["a"], 0));
    saveTabs(st, "Plan.md", NO_TABS);
    expect(st.m.size).toBe(0);
  });

  it("opens the one chat a doc had open before tabs", () => {
    const st = store();
    st.setItem("anur.open-thread:Plan.md", "t1");
    expect(loadTabs(st, "Plan.md")).toEqual(s(["t1"], 0));
    saveTabs(st, "Plan.md", s(["t1", "t2"], 1));
    expect(st.getItem("anur.open-thread:Plan.md")).toBeNull();
  });

  it("mends what it can of a broken record, and drops the rest", () => {
    const st = store();
    st.setItem("anur.chat-tabs:A.md", JSON.stringify({ tabs: ["a", "a", null, null], front: 9 }));
    expect(loadTabs(st, "A.md")).toEqual(s(["a", null], 1));
    st.setItem("anur.chat-tabs:B.md", "{nope");
    expect(loadTabs(st, "B.md")).toEqual(NO_TABS);
    st.setItem("anur.chat-tabs:C.md", JSON.stringify({ tabs: [3], front: 0 }));
    expect(loadTabs(st, "C.md")).toEqual(NO_TABS);
  });
});
