import { describe, expect, it } from "vitest";
import {
  back,
  canGoBack,
  canGoForward,
  close,
  currentDoc,
  docOf,
  cycle,
  forward,
  loadTabs,
  newTab,
  noTabs,
  open,
  prune,
  saveTabs,
  select,
  titleOf,
  iconOf,
  replaceCurrent,
  WEB_NEW,
  openBehind,
  handToChat,
  closeGroup,
  closeOthers,
  closeToRight,
  foldGroup,
  joinGroup,
  leaveGroup,
  move,
  newGroup,
  setPinned,
  ungroup,
  updateGroup,
  renamePaths,
  reopen,
  goTo,
  duplicate,
  closeToLeft,
  closeMany,
  moveGroup,
  setPinnedMany,
  newGroupOf,
  joinGroupMany,
  showView,
  stepInNewTab,
  openFromOutside,
  type Tabs,
} from "./tabs.ts";
import { CHATS_TAB, DECISIONS_TAB, MY_TASKS_TAB } from "./space-views.ts";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

const docsOf = (t: Tabs) => t.tabs.map((tab) => tab.history[tab.index] ?? null);

describe("tabs", () => {
  it("open the first doc in a new tab, then in the active tab", () => {
    let t = open(noTabs, "a.md");
    expect(docsOf(t)).toEqual(["a.md"]);
    t = open(t, "b.md");
    expect(docsOf(t)).toEqual(["b.md"]);
    expect(t.tabs[0]?.history).toEqual(["a.md", "b.md"]);
  });

  it("open in a new tab when asked, right after the active one", () => {
    let t = open(open(noTabs, "a.md"), "b.md", true);
    t = select(t, t.tabs[0]?.id ?? "");
    t = open(t, "c.md", true);
    expect(docsOf(t)).toEqual(["a.md", "c.md", "b.md"]);
    expect(currentDoc(t)).toBe("c.md");
  });

  it("go back and forward within a tab, and branch off on a new open", () => {
    let t = open(open(open(noTabs, "a.md"), "b.md"), "c.md");
    t = back(back(t));
    expect(currentDoc(t)).toBe("a.md");
    expect(canGoBack(t)).toBe(false);
    t = forward(t);
    expect(currentDoc(t)).toBe("b.md");
    t = open(t, "d.md");
    expect(t.tabs[0]?.history).toEqual(["a.md", "b.md", "d.md"]);
    expect(canGoForward(t)).toBe(false);
  });

  it("close: the tab to the right takes focus, else the one to the left", () => {
    let t = open(open(open(noTabs, "a.md"), "b.md", true), "c.md", true);
    const [a, b] = t.tabs;
    t = select(t, b?.id ?? "");
    t = close(t, b?.id ?? "");
    expect(currentDoc(t)).toBe("c.md");
    t = close(t, t.active ?? "");
    expect(currentDoc(t)).toBe("a.md");
    t = close(t, a?.id ?? "");
    // No tabs left; the closed one waits for ⌘⇧T.
    expect({ ...t, closed: undefined }).toEqual(noTabs);
    expect(t.closed).toHaveLength(3);
  });

  it("close: a tab just opened goes back to the tab it came from, as in a browser", () => {
    // a, b, c; from a, open d: it sits right after a, before b.
    let t = open(open(open(noTabs, "a.md"), "b.md", true), "c.md", true);
    const [a] = t.tabs;
    t = open(select(t, a?.id ?? ""), "d.md", true);
    expect(currentDoc(t)).toBe("d.md");
    t = close(t, t.active ?? "");
    expect(currentDoc(t)).toBe("a.md");
    // Went elsewhere first: the neighbour takes focus, as before.
    t = open(t, "e.md", true);
    const e = t.active ?? "";
    t = select(select(t, t.tabs.at(-1)?.id ?? ""), e);
    t = close(t, e);
    expect(currentDoc(t)).toBe("b.md");
  });

  it("a new tab is empty until a doc opens in it", () => {
    const t = newTab(open(noTabs, "a.md"));
    expect(currentDoc(t)).toBeNull();
    expect(titleOf(t.tabs[1] ?? { id: "", history: [], index: -1 })).toBe("New tab");
    expect(currentDoc(open(t, "b.md"))).toBe("b.md");
    expect(titleOf(t.tabs[0] ?? { id: "", history: [], index: -1 })).toBe("a");
    const drawing = open(noTabs, "Prep/Global audience.excalidraw.md");
    expect(titleOf(drawing.tabs[0] ?? { id: "", history: [], index: -1 })).toBe("Global audience");
  });

  it("only a website's tab has an icon, and it follows the tab's back and forward", () => {
    const empty = { id: "", history: [], index: -1 };
    const t = open(open(noTabs, "a.md"), "https://www.example.com/x");
    const tab = t.tabs[0] ?? empty;
    expect(iconOf(tab)).toBe("web");
    expect(iconOf({ ...tab, index: 0 })).toBeNull();
    expect(iconOf(empty)).toBeNull();
  });

  it("an agent's page opens behind the tab in front, once", () => {
    const t = open(noTabs, "a.md");
    const behind = openBehind(t, "https://example.com/");
    expect(behind.active).toBe(t.active);
    expect(behind.tabs.map(docOf)).toEqual(["a.md", "https://example.com/"]);
    expect(behind.opener).toBeNull();
    expect(openBehind(behind, "https://example.com/")).toBe(behind);
    expect(currentDoc(openBehind(noTabs, "https://example.com/"))).toBe("https://example.com/");
  });

  it("an agent's pages share a group named for its chat, behind the tab in front", () => {
    const a = { thread: "th1", name: "Pricing per flat" };
    const t = open(noTabs, "a.md");
    const one = openBehind(t, "https://linear.app/", a);
    expect(one.active).toBe(t.active);
    expect(one.groups).toEqual([
      expect.objectContaining({ name: "Pricing per flat", thread: "th1", auto: true }),
    ]);
    const two = openBehind(one, "https://github.com/", a);
    expect(two.tabs.map(docOf)).toEqual(["a.md", "https://linear.app/", "https://github.com/"]);
    expect(new Set(two.tabs.slice(1).map((x) => x.group))).toEqual(new Set([one.groups[0]?.id]));
    expect(two.groups).toHaveLength(1);
    // The same page again in that chat's group: not opened twice.
    expect(openBehind(two, "https://linear.app/", a).tabs).toHaveLength(3);
  });

  it("another chat's pages get a group of their own, in another colour, even for the same page", () => {
    const t = openBehind(open(noTabs, "a.md"), "https://linear.app/", {
      thread: "th1",
      name: "One",
    });
    const both = openBehind(t, "https://linear.app/", { thread: "th2", name: "Two" });
    expect(both.tabs.map(docOf)).toEqual(["a.md", "https://linear.app/", "https://linear.app/"]);
    expect(both.groups.map((g) => g.name)).toEqual(["One", "Two"]);
    expect(both.groups[0]?.color).not.toBe(both.groups[1]?.color);
    expect(both.active).toBe(t.active);
  });

  it("a chat started on a website's tab takes that tab into its group, leaving it in front", () => {
    const a = { thread: "th1", name: "Comment on PIC-151" };
    const t = open(open(noTabs, "a.md"), "https://linear.app/", true);
    const web = t.active ?? "";
    const given = handToChat(t, web, a);
    expect(given.active).toBe(web);
    expect(given.groups).toEqual([
      expect.objectContaining({ name: "Comment on PIC-151", thread: "th1", auto: true }),
    ]);
    expect(given.tabs.find((x) => x.id === web)?.group).toBe(given.groups[0]?.id);
    // Its agent's later pages join the same group.
    const more = openBehind(given, "https://github.com/", a);
    expect(more.groups).toHaveLength(1);
    expect(handToChat(given, web, a)).toBe(given);
  });

  it("a tab already in a group, or pinned, stays where the person put it", () => {
    const t = open(open(noTabs, "a.md"), "https://linear.app/", true);
    const web = t.active ?? "";
    const mine = newGroup(t, web).tabs;
    expect(handToChat(mine, web, { thread: "th1", name: "One" })).toBe(mine);
    const pinned = setPinned(t, web, true);
    expect(handToChat(pinned, web, { thread: "th1", name: "One" })).toBe(pinned);
  });

  it("a chat's group keeps its tabs after the chat closes, and takes its later pages", () => {
    const a = { thread: "th1", name: "One" };
    const t = openBehind(open(noTabs, "a.md"), "https://linear.app/", a);
    // The chat closed and another opened: its pages still find its group by id.
    const later = openBehind(t, "https://github.com/", { thread: "th1", name: "One, renamed" });
    expect(later.groups).toEqual([expect.objectContaining({ name: "One, renamed" })]);
  });

  it("a group the person renamed keeps their name", () => {
    const t = openBehind(open(noTabs, "a.md"), "https://linear.app/", {
      thread: "th1",
      name: "One",
    });
    const mine = updateGroup(t, t.groups[0]?.id ?? "", { name: "Research" });
    const later = openBehind(mine, "https://github.com/", { thread: "th1", name: "Two" });
    expect(later.groups.map((g) => g.name)).toEqual(["Research"]);
  });

  it("an agent's page never splits the group of the tab in front", () => {
    const base = open(open(noTabs, "a.md"), "b.md", true);
    const grouped = newGroupOf(
      base,
      base.tabs.map((x) => x.id),
    ).tabs;
    const first = grouped.tabs[0]?.id ?? "";
    const t = { ...grouped, active: first };
    const opened = openBehind(t, "https://linear.app/", { thread: "th1", name: "One" });
    expect(opened.tabs.map(docOf)).toEqual(["a.md", "b.md", "https://linear.app/"]);
    expect(opened.active).toBe(first);
  });

  it("remembers a chat's group across restarts", () => {
    const store = memory();
    const t = openBehind(open(noTabs, "a.md"), "https://linear.app/", {
      thread: "th1",
      name: "One",
    });
    saveTabs(store, "/f", t);
    const back = loadTabs(store, "/f", ["a.md"]);
    expect(back.groups).toEqual([expect.objectContaining({ thread: "th1", auto: true })]);
  });

  it("an empty web tab is a new tab with the globe, and its address takes its place", () => {
    const t = newTab(open(noTabs, "a.md"), WEB_NEW);
    const tab = t.tabs[1] ?? { id: "", history: [], index: -1 };
    expect(titleOf(tab)).toBe("New tab");
    expect(iconOf(tab)).toBe("web");
    const went = replaceCurrent(t, "https://linear.app/");
    expect(went.tabs[1]?.history).toEqual(["https://linear.app/"]);
    expect(went.active).toBe(t.active);
  });

  it("cycle through tabs, wrapping round", () => {
    const t = open(open(noTabs, "a.md"), "b.md", true);
    expect(currentDoc(cycle(t, 1))).toBe("a.md");
    expect(currentDoc(cycle(t, -1))).toBe("a.md");
  });

  it("drop docs the folder no longer has", () => {
    let t = open(open(open(noTabs, "a.md"), "b.md"), "c.md", true);
    t = prune(t, ["a.md", "c.md"]);
    expect(docsOf(t)).toEqual(["c.md"]);
    t = open(open(open(noTabs, "a.md"), "gone.md"), "b.md");
    expect(prune(t, ["a.md", "b.md"]).tabs[0]?.history).toEqual(["a.md", "b.md"]);
  });

  it("are remembered per folder, without docs that have gone", () => {
    const storage = memory();
    const t = open(open(noTabs, "a.md"), "b.md", true);
    saveTabs(storage, "/Vault", t);
    const back = loadTabs(storage, "/Vault", ["b.md"]);
    expect(docsOf(back)).toEqual(["b.md"]);
    expect(loadTabs(storage, "/Other", ["a.md"])).toEqual(noTabs);
    storage.setItem("anur.tabs:/Vault", "{broken");
    expect(loadTabs(storage, "/Vault", ["a.md"])).toEqual(noTabs);
  });
});

/** Tabs a…e, each showing `<id>.md`, with c active. */
function five(): Tabs {
  const tabs = ["a", "b", "c", "d", "e"].map((id) => ({ id, history: [`${id}.md`], index: 0 }));
  return { tabs, active: "c", groups: [] };
}
const ids = (t: Tabs) => t.tabs.map((x) => x.id).join("");
/** Ids with each group's tabs in brackets and pins marked with ^. */
const shape = (t: Tabs) =>
  t.tabs
    .map((x, i) => {
      const prev = t.tabs[i - 1]?.group;
      const next = t.tabs[i + 1]?.group;
      const open = x.group && x.group !== prev ? "[" : "";
      const shut = x.group && x.group !== next ? "]" : "";
      return `${open}${x.pinned ? "^" : ""}${x.id}${shut}`;
    })
    .join("");
function grouped(t: Tabs, members: string[]) {
  const first = newGroup(t, members[0] ?? "");
  let next = first.tabs;
  for (const id of members.slice(1)) next = joinGroup(next, id, first.group ?? "");
  return { tabs: next, group: first.group ?? "" };
}

describe("moving, pinning and grouping tabs", () => {
  it("move a tab before another, or to the end", () => {
    expect(ids(move(five(), "e", "b"))).toBe("aebcd");
    expect(ids(move(five(), "a", null))).toBe("bcdea");
    expect(ids(move(five(), "c", "c"))).toBe("abcde");
  });

  it("pinned tabs go to the left and stay among the pins", () => {
    let t = setPinned(five(), "d", true);
    expect(shape(t)).toBe("^dabce");
    t = setPinned(t, "b", true);
    expect(shape(t)).toBe("^d^bace");
    expect(shape(move(t, "e", "d"))).toBe("^d^beac");
    expect(shape(move(t, "d", null))).toBe("^b^dace");
    expect(shape(setPinned(t, "d", false))).toBe("^bdace");
  });

  it("a link in a pinned tab opens in a new tab", () => {
    const t = open(setPinned(five(), "c", true), "x.md");
    expect(docsOf(t)).toEqual(["c.md", "x.md", "a.md", "b.md", "d.md", "e.md"]);
    expect(t.active).toBe(t.tabs[1]?.id);
  });

  it("groups keep their tabs together, joined, left and dropped into", () => {
    const { tabs, group } = grouped(five(), ["b", "d"]);
    expect(shape(tabs)).toBe("a[bd]ce");
    expect(tabs.groups.map((g) => g.color)).toEqual(["blue"]);
    expect(shape(move(tabs, "e", "d"))).toBe("a[bed]c");
    expect(shape(move(tabs, "d", null))).toBe("a[b]ced");
    expect(shape(move(tabs, "b", "c"))).toBe("a[db]ce");
    expect(shape(leaveGroup(tabs, "b"))).toBe("a[d]bce");
    expect(shape(ungroup(tabs, group))).toBe("abdce");
    expect(newGroup(tabs, "e").tabs.groups.map((g) => g.color)).toEqual(["blue", "green"]);
    expect(updateGroup(tabs, group, { name: "Design" }).groups[0]?.name).toBe("Design");
  });

  it("a tab dropped over a group joins it, even a group of one", () => {
    const { tabs, group } = grouped(five(), ["b"]);
    expect(shape(move(tabs, "e", "c", group))).toBe("a[be]cd");
    expect(shape(move(tabs, "e", "b", group))).toBe("a[eb]cd");
    expect(shape(move(tabs, "e", "c", null))).toBe("a[b]ecd");
  });

  it("a group's only tab takes the group with it", () => {
    const { tabs } = grouped(five(), ["b"]);
    expect(shape(move(tabs, "b", null, null))).toBe("acde[b]");
    expect(shape(move(tabs, "b", "e"))).toBe("acd[b]e");
  });

  it("dropped away from its group, over no group, a tab leaves it", () => {
    const { tabs } = grouped(five(), ["b", "c"]);
    expect(shape(move(tabs, "b", null, null))).toBe("a[c]deb");
  });

  it("pinning a grouped tab takes it out of the group, and an empty group goes", () => {
    const { tabs } = grouped(five(), ["b"]);
    const t = setPinned(tabs, "b", true);
    expect(shape(t)).toBe("^bacde");
    expect(t.groups).toEqual([]);
  });

  it("a new tab joins the active tab's group", () => {
    const { tabs } = grouped(five(), ["c", "d"]);
    const t = newTab(tabs);
    expect(shape(t).replace(/t\d+-\d+/, "n")).toBe("ab[cnd]e");
  });

  it("folding the active tab's group moves focus to the next tab on show; ⌃Tab skips it", () => {
    const { tabs, group } = grouped(five(), ["c", "d"]);
    const t = foldGroup(tabs, group, true);
    expect(t.active).toBe("e");
    expect(cycle(t, -1).active).toBe("b");
    expect(foldGroup(t, group, false).active).toBe("e");
  });

  it("close others, to the right and a whole group, keeping pins", () => {
    const t = setPinned(five(), "a", true);
    expect(ids(closeOthers(t, "c"))).toBe("ac");
    expect(ids(closeToRight(t, "c"))).toBe("abc");
    const g = grouped(t, ["c", "d"]);
    const closed = closeGroup(g.tabs, g.group);
    expect(ids(closed)).toBe("abe");
    expect(closed.active).toBe("e");
    expect(closed.groups).toEqual([]);
  });

  it("pins, groups and folds are remembered", () => {
    const storage = memory();
    const g = grouped(setPinned(five(), "a", true), ["d", "e"]);
    const t = foldGroup(
      updateGroup(g.tabs, g.group, { name: "Later", color: "amber" }),
      g.group,
      true,
    );
    saveTabs(storage, "/f", t);
    const back = loadTabs(storage, "/f", ["a.md", "b.md", "c.md", "d.md", "e.md"]);
    expect(shape(back)).toBe("^abc[de]");
    expect(back.groups).toEqual([{ id: g.group, name: "Later", color: "amber", folded: true }]);
  });

  it("any run of moves, pins and groups keeps pins first and each group in one piece", () => {
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let run = 0; run < 200; run++) {
      let t = five();
      for (let step = 0; step < 30; step++) {
        const pick = () => t.tabs[rand(t.tabs.length)]?.id ?? "a";
        const g = t.groups[rand(Math.max(1, t.groups.length))]?.id;
        const op = rand(7);
        if (op === 0) t = move(t, pick(), rand(4) === 0 ? null : pick(), rand(3) ? g : null);
        else if (op === 1) t = setPinned(t, pick(), rand(2) === 0);
        else if (op === 2) t = newGroup(t, pick()).tabs;
        else if (op === 3 && g) t = joinGroup(t, pick(), g);
        else if (op === 4) t = leaveGroup(t, pick());
        else if (op === 5 && g) t = foldGroup(t, g, rand(2) === 0);
        else t = move(t, pick(), pick());
        expect(t.tabs.length).toBe(5);
        const pins = t.tabs.map((x) => Boolean(x.pinned));
        expect(pins.indexOf(false) === -1 || !pins.slice(pins.indexOf(false)).includes(true)).toBe(
          true,
        );
        expect(t.tabs.every((x) => !x.pinned || !x.group)).toBe(true);
        const runs = t.tabs.map((x) => x.group).filter((x, i, a) => x && x !== a[i - 1]);
        expect(new Set(runs).size).toBe(runs.length);
        expect(new Set(t.tabs.map((x) => x.group).filter(Boolean))).toEqual(
          new Set(t.groups.map((x) => x.id)),
        );
      }
    }
  });

  it("follow docs renamed or moved in the files panel, back and forward too", () => {
    let t = open(open(noTabs, "a.md"), "b.md");
    t = renamePaths(t, [{ from: "a.md", to: "Ideas/a.md" }]);
    expect(t.tabs[0]?.history).toEqual(["Ideas/a.md", "b.md"]);
  });
});

describe("a website's tab", () => {
  it("stays when the folder's docs are checked, while a gone doc's tab closes", () => {
    const t: Tabs = {
      tabs: [
        { id: "w", history: ["https://linear.app/x"], index: 0 },
        { id: "d", history: ["gone.md"], index: 0 },
      ],
      active: "w",
      groups: [],
    };
    expect(prune(t, ["a.md"]).tabs.map((x) => x.id)).toEqual(["w"]);
  });

  it("is named for its host, without www.", () => {
    expect(
      titleOf({ id: "w", history: ["https://www.linear.app/anur/issue/PIC-1"], index: 0 }),
    ).toBe("linear.app");
  });
});

describe("Chrome's tab moves", () => {
  // a b c d e, with b pinned and c, d in group g.
  const base = (): Tabs => ({
    tabs: [
      { id: "b", history: ["b.md"], index: 0, pinned: true },
      { id: "a", history: ["a.md"], index: 0 },
      { id: "c", history: ["c.md"], index: 0, group: "g" },
      { id: "d", history: ["d.md"], index: 0, group: "g" },
      { id: "e", history: ["x.md", "e.md"], index: 1 },
    ],
    active: "a",
    groups: [{ id: "g", name: "Hiring", color: "green", folded: false }],
  });
  const ids = (t: Tabs) => t.tabs.map((x) => x.id).join(" ");

  it("reopens a closed tab where it was, and shows it", () => {
    const t = reopen(close(base(), "e"));
    expect(ids(t)).toBe("b a c d e");
    expect(t.active).toBe("e");
    expect(t.tabs.at(-1)?.history).toEqual(["x.md", "e.md"]);
  });

  it("reopens a closed group as a group, and the closes one by one, latest first", () => {
    let t = closeGroup(base(), "g");
    expect(t.groups).toEqual([]);
    t = close(t, "a");
    t = reopen(t);
    expect(ids(t)).toBe("b a e");
    t = reopen(t);
    expect(ids(t)).toBe("b a c d e");
    expect(t.groups.map((g) => g.name)).toEqual(["Hiring"]);
    expect(t.tabs.find((x) => x.id === "c")?.group).toBe("g");
    expect(reopen(t)).toBe(t);
  });

  it("reopens a pinned tab pinned, and a tab back into a group still open", () => {
    let t = reopen(close(base(), "b"));
    expect(t.tabs[0]).toMatchObject({ id: "b", pinned: true });
    t = reopen(close(t, "d"));
    expect(ids(t)).toBe("b a c d e");
    expect(t.tabs.find((x) => x.id === "d")?.group).toBe("g");
  });

  it("doesn't offer to reopen a tab whose doc was deleted", () => {
    const t = prune(base(), ["a.md", "b.md", "c.md", "d.md", "x.md"]);
    expect(ids(t)).toBe("b a c d");
    expect(t.closed ?? []).toEqual([]);
  });

  it("closes several as one step to reopen, and tabs to the left but not pins", () => {
    const many = closeMany(base(), ["a", "e"]);
    expect(ids(many)).toBe("b c d");
    expect(ids(reopen(many))).toBe("b a c d e");
    expect(ids(closeToLeft(base(), "d"))).toBe("b d e");
  });

  it("goes to tab n with ⌘1 to ⌘8, and the last with ⌘9, skipping folded ones", () => {
    expect(goTo(base(), 1).active).toBe("b");
    expect(goTo(base(), 3).active).toBe("c");
    expect(goTo(base(), 9).active).toBe("e");
    expect(goTo(base(), 8).active).toBe("a");
    const folded = {
      ...base(),
      groups: [{ id: "g", name: "", color: "green", folded: true }],
    } as Tabs;
    expect(goTo(folded, 3).active).toBe("e");
  });

  it("duplicates a tab beside it, with its history and group", () => {
    const t = duplicate(base(), "c");
    expect(t.tabs.map((x) => x.group ?? "-").join(" ")).toBe("- - g g g -");
    const copy = t.tabs[3];
    expect(copy?.id).not.toBe("c");
    expect(t.active).toBe(copy?.id);
    expect(copy?.history).toEqual(["c.md"]);
  });

  it("pins a tab dropped among the pins, and unpins one dropped past them", () => {
    const pinned = move(base(), "e", "b", undefined, true);
    expect(ids(pinned)).toBe("e b a c d");
    expect(pinned.tabs[0]?.pinned).toBe(true);
    const unpinned = move(base(), "b", "c", undefined, false);
    expect(ids(unpinned)).toBe("a b c d e");
    expect(unpinned.tabs[1]?.pinned).toBeUndefined();
    expect(unpinned.tabs[1]?.group).toBeUndefined();
    // Dropped inside a group, it joins it.
    expect(move(base(), "b", "d", "g", false).tabs.find((x) => x.id === "b")?.group).toBe("g");
    // A grouped tab pinned leaves its group.
    expect(move(base(), "c", null, undefined, true).tabs[1]).toMatchObject({
      id: "c",
      pinned: true,
      group: undefined,
    });
  });

  it("moves a whole group by its name, never into another group or among pins", () => {
    expect(ids(moveGroup(base(), "g", null))).toBe("b a e c d");
    expect(ids(moveGroup(base(), "g", "b"))).toBe("b c d a e");
    const two: Tabs = {
      ...base(),
      tabs: [
        ...base().tabs,
        { id: "f", history: ["f.md"], index: 0, group: "h" },
        { id: "h", history: ["h.md"], index: 0, group: "h" },
      ],
      groups: [...base().groups, { id: "h", name: "", color: "amber", folded: false }],
    };
    // Dropped before h's second tab: it lands after group h, not inside it.
    expect(ids(moveGroup(two, "g", "h"))).toBe("b a e f h c d");
  });

  it("pins, groups and joins several tabs at once, keeping their order", () => {
    expect(ids(setPinnedMany(base(), ["e", "a"], true))).toBe("b a e c d");
    expect(setPinnedMany(base(), ["e", "a"], true).tabs.filter((x) => x.pinned).length).toBe(3);
    expect(ids(setPinnedMany(setPinnedMany(base(), ["a", "e"], true), ["a", "e"], false))).toBe(
      "b a e c d",
    );
    const made = newGroupOf(base(), ["e", "a", "b"]);
    expect(made.tabs.tabs.filter((x) => x.group === made.group).map((x) => x.id)).toEqual([
      "a",
      "e",
    ]);
    expect(made.tabs.tabs[0]).toMatchObject({ id: "b", pinned: true });
    const joined = joinGroupMany(base(), ["e", "a"], "g");
    expect(joined.tabs.filter((x) => x.group === "g").map((x) => x.id)).toEqual([
      "c",
      "d",
      "a",
      "e",
    ]);
  });
});

describe("the rail's space views", () => {
  it("opens the first in a tab of its own, and goes back to it when it's already open", () => {
    let t = open(noTabs, "Plan.md");
    t = showView(t, MY_TASKS_TAB);
    expect(docsOf(t)).toEqual(["Plan.md", MY_TASKS_TAB]);
    expect(titleOf(t.tabs[1] ?? { id: "", history: [], index: -1 })).toBe("My tasks");
    t = select(t, t.tabs[0]?.id ?? "");
    t = showView(t, MY_TASKS_TAB);
    expect(t.tabs).toHaveLength(2);
    expect(currentDoc(t)).toBe(MY_TASKS_TAB);
  });

  it("switches that one tab to another view in place, from any tab", () => {
    let t = showView(open(noTabs, "Plan.md"), CHATS_TAB);
    t = select(t, t.tabs[0]?.id ?? "");
    t = showView(t, DECISIONS_TAB);
    expect(docsOf(t)).toEqual(["Plan.md", DECISIONS_TAB]);
    expect(currentDoc(t)).toBe(DECISIONS_TAB);
    // In place, not a step: Back doesn't walk through the views.
    expect(t.tabs[1]?.history).toEqual([DECISIONS_TAB]);
  });

  it("stays when the folder's docs are pruned: it's no file", () => {
    const t = showView(showView(open(noTabs, "Plan.md"), CHATS_TAB), MY_TASKS_TAB);
    expect(docsOf(prune(t, []))).toEqual([MY_TASKS_TAB]);
  });
});

describe("a doc opened from outside Anur", () => {
  it("opens in a new tab and leaves the one in front as it was", () => {
    const t = openFromOutside(open(noTabs, "Plan.md"), "b2b/Strategy.md");
    expect(docsOf(t)).toEqual(["Plan.md", "b2b/Strategy.md"]);
    expect(currentDoc(t)).toBe("b2b/Strategy.md");
    expect(t.tabs[0]?.history).toEqual(["Plan.md"]);
  });

  it("goes to the tab already showing it, and fills an empty tab in front", () => {
    let t = openFromOutside(open(noTabs, "Plan.md"), "Notes.md");
    t = select(t, t.tabs[0]?.id ?? "");
    t = openFromOutside(t, "Notes.md");
    expect(docsOf(t)).toEqual(["Plan.md", "Notes.md"]);
    expect(currentDoc(t)).toBe("Notes.md");
    t = openFromOutside(newTab(t), "Ideas.md");
    expect(docsOf(t)).toEqual(["Plan.md", "Notes.md", "Ideas.md"]);
  });
});

describe("back or forward in a new tab, as Chrome's ⌘-click on its arrows", () => {
  const walked = () => open(open(open(noTabs, "A.md"), "B.md"), "C.md");

  it("opens the step back behind this tab, with the whole history, and leaves this one in front", () => {
    const t = walked();
    const was = t.active;
    const n = stepInNewTab(t, -1);
    expect(n.tabs).toHaveLength(2);
    expect(n.active).toBe(was);
    expect(currentDoc(n)).toBe("C.md");
    const copy = n.tabs[1];
    expect(copy && docOf(copy)).toBe("B.md");
    expect(copy?.history).toEqual(["A.md", "B.md", "C.md"]);
    // The new tab can still go forward to where this one is.
    const there = select(n, copy?.id ?? "");
    expect(canGoBack(there) && canGoForward(there)).toBe(true);
  });

  it("brings it to the front on ⌘⇧-click, and goes forward the same way", () => {
    const t = back(back(walked()));
    const n = stepInNewTab(t, 1, true);
    expect(currentDoc(n)).toBe("B.md");
    expect(n.tabs).toHaveLength(2);
    expect(docOf(n.tabs[0] ?? { id: "", history: [], index: -1 })).toBe("A.md");
  });

  it("does nothing with nowhere to go, and never pins the copy", () => {
    const t = walked();
    expect(stepInNewTab(t, 1)).toBe(t);
    const pinned = setPinned(t, t.active ?? "", true);
    const n = stepInNewTab(pinned, -1);
    expect(n.tabs.find((x) => x.id !== pinned.active)?.pinned).toBeFalsy();
  });
});
