/**
 * Layout checks: the built app, opened on a fixture map with its chats already
 * made, measured for things a CSS or placement change can quietly break. No
 * agent runs, nothing is spent, so it runs in a minute on your Mac, never in CI.
 *
 *   pnpm check:ui            builds the app first
 *   node evals/ui/run.ts     on an app already built
 *
 * The fixture (fixture/) is a real Anur folder: Launch.md and its .anur, with
 * /deeper ideas, /plan tasks, a /check and kept tasks in every status. Each
 * check runs at a wide and a narrow window. A failure names what it measured.
 */
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { tempDir } from "../temp.ts";

type Rect = { left: number; top: number; right: number; bottom: number };
interface Page {
  evaluate<R, A = unknown>(fn: (a: A) => R | Promise<R>, arg?: A): Promise<R>;
  mouse: {
    move(x: number, y: number, o?: { steps: number }): Promise<void>;
    click(x: number, y: number): Promise<void>;
    down(): Promise<void>;
    up(): Promise<void>;
  };
  keyboard: { press(key: string): Promise<void>; type(text: string): Promise<void> };
  waitForTimeout(ms: number): Promise<void>;
}
interface Win {
  setSize(w: number, h: number): void;
  getParentWindow(): Win | null;
  destroy(): void;
  webContents: { send(channel: string, payload: unknown): void };
}
interface ElectronApp {
  firstWindow(): Promise<Page>;
  evaluate<R, A = unknown>(
    fn: (electron: { BrowserWindow: { getAllWindows(): Win[] } }, a: A) => R,
    arg?: A,
  ): Promise<R>;
  close(): Promise<void>;
}
interface PW {
  _electron: {
    launch(o: {
      args: string[];
      cwd: string;
      env: Record<string, string | undefined>;
    }): Promise<ElectronApp>;
  };
}

const APP_DIR = path.join(import.meta.dirname, "../../packages/desktop");
const desktop = createRequire(new URL("../../packages/desktop/package.json", import.meta.url));
const { _electron } = desktop("playwright") as PW;

const results: { size: string; id: string; holds: boolean; says: string; seen?: unknown }[] = [];
let size = "";
const check = (id: string, holds: boolean, says: string, seen?: unknown) => {
  results.push({ size, id, holds, says, ...(holds ? {} : { seen }) });
  console.log(`  ${holds ? "✓" : "✗"} ${says}${holds ? "" : `  ${JSON.stringify(seen)}`}`);
};
const overlaps = (a: Rect, b: Rect) =>
  a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
const inside = (a: Rect, b: Rect) =>
  a.left >= b.left - 1 && a.top >= b.top - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1;

const root = await tempDir("anur-ui-check-");
const space = path.join(root, "space");
await mkdir(space);
await cp(path.join(import.meta.dirname, "fixture"), space, { recursive: true });
const app = await _electron.launch({
  args: ["."],
  cwd: APP_DIR,
  env: {
    ...process.env,
    ANUR_CHECK_PROFILE: path.join(root, "profile"),
    ANUR_OPEN_FOLDER: space,
    ANUR_CHECK_OPEN_FILE: path.join(space, "Launch.md"),
    ANUR_SCREENSHOT: path.join(root, "exit.png"),
    // Checks don't see the tour unless they ask; this one plays it first, then it is over.
    ANUR_CHECK_TOUR: "1",
    // An agent that is there but never runs: a chat shows its message box, which the
    // next question's tip points at, and no check spends a turn.
    ANUR_CLAUDE: "/usr/bin/false",
    ANUR_SCREENSHOT_PROBE: "new Promise((r) => setTimeout(r, 3600000))",
  },
});
const page = await app.firstWindow();
await page.waitForTimeout(6000);

/** Every thing drawn on the map, by kind and name, on screen. */
const drawn = () =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".map-box, .map-option")].map((e) => {
      const r = e.getBoundingClientRect();
      return {
        kind: e.classList.contains("map-option")
          ? "option"
          : e.classList.contains("title")
            ? "title"
            : "box",
        name: (e.querySelector(".map-box-name")?.textContent ?? "").trim(),
        task: e.classList.contains("task"),
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      };
    }),
  );
const mapRect = () =>
  page.evaluate(() => {
    const r = document.querySelector(".map")?.getBoundingClientRect() ?? new DOMRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });
const centre = (r: Rect) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
const away = async () => {
  await page.keyboard.press("Escape");
  await page.mouse.move(2, 2);
  await page.waitForTimeout(700);
};

/** Opens a chat from the title's list of chats under it, wherever the map has moved the title. */
const openAChat = async () => {
  await away();
  const title = (await drawn()).find((t) => t.kind === "title");
  if (title) {
    const c = centre(title.rect);
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(800);
  }
  await page.evaluate(() => {
    [...document.querySelectorAll<HTMLElement>(".think button.think-thread")]
      .find((b) => /\/deeper|\/plan/.test(b.textContent))
      ?.click();
  });
  await page.waitForTimeout(1200);
};

// The tour: none of it at the start of a window, then each tip at its moment, pointing
// at what it is about and never over it. Once per run: a tip seen doesn't come back.
size = "tour";
console.log("\ntour");
{
  const tip = () =>
    page.evaluate(() => {
      const b = document.querySelector<HTMLElement>(".tour-bubble");
      const r = document.querySelector(".tour-ring");
      if (!b || !r || b.style.visibility === "hidden") return null;
      const rect = (e: Element) => {
        const x = e.getBoundingClientRect();
        return { left: x.left, top: x.top, right: x.right, bottom: x.bottom };
      };
      return { title: b.querySelector("h4")?.textContent ?? "", bubble: rect(b), ring: rect(r) };
    });
  const win = await page.evaluate(() => ({
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  }));
  const good = (t: Awaited<ReturnType<typeof tip>>, title: RegExp) =>
    !!t && title.test(t.title) && inside(t.bubble, win) && !overlaps(t.bubble, t.ring);
  const gotIt = async () => {
    await page.evaluate(() => {
      document.querySelector<HTMLElement>(".tour-bubble .tour-next")?.click();
    });
    await page.waitForTimeout(700);
  };
  // The fixture's answers left ideas on the map, so the first moment has already come.
  const first = await tip();
  check(
    "tip-pick",
    good(first, /^Pick what fits/),
    "Ideas on the map bring “Pick what fits”",
    first,
  );
  await gotIt();
  // An answer has ended here, but the panel lists the chats, with no message box: the
  // next question's tip waits for a chat to be open, and holds back no other tip.
  const none = await tip();
  // A box picked brings the actions' tip, on that box; pressing / is what it teaches.
  const box = (await drawn()).find((t) => t.kind === "box" && t.name === "Competitors");
  if (box) {
    await page.mouse.click(box.rect.left + 6, centre(box.rect).y);
    await page.waitForTimeout(1200);
    const third = await tip();
    check(
      "tip-actions",
      none === null && good(third, /^Press \//) && !!third && overlaps(third.ring, box.rect),
      "A box picked brings “Press / for what your agent can do here”, on that box",
      { none, third },
    );
    await page.keyboard.press("/");
    await page.waitForTimeout(700);
    const gone = await tip();
    await page.keyboard.press("Escape");
    check(
      "tip-done",
      gone === null,
      "Pressing / puts that tip away: it taught what was just done",
      gone,
    );
  }
  // A chat opened: now its message box is where the next question goes.
  await openAChat();
  const ask = await tip();
  check(
    "tip-ask",
    good(ask, /^Ask the next question/),
    "An answer ended brings “Ask the next question here” once a chat is open",
    ask,
  );
  await gotIt();
  await page.evaluate(() => {
    [...document.querySelectorAll<HTMLElement>(".think button")]
      .find((b) => /^Chats on/.test(b.getAttribute("aria-label") ?? ""))
      ?.click();
  });
  await away();
}

const SIZES: [number, number][] = [
  [1440, 900],
  [1100, 760],
];
for (const [w, h] of SIZES) {
  size = `${String(w)}×${String(h)}`;
  console.log(`\n${size}`);
  await app.evaluate(
    ({ BrowserWindow }, s: [number, number]) =>
      BrowserWindow.getAllWindows()[0]?.setSize(s[0], s[1]),
    [w, h] as [number, number],
  );
  await page.waitForTimeout(1200);
  const map = await mapRect();
  const things = await drawn();

  // Hover cards: always whole on the map and never over their own box. On a dense map a
  // card may have to cover a neighbour (layout/card-place.ts takes the fewest): counted, not failed.
  const wrong: Record<string, string> = {};
  const covers: Record<string, number> = {};
  for (const b of things.filter((t) => t.kind === "box")) {
    await away();
    const c = centre(b.rect);
    await page.mouse.move(c.x, c.y);
    await page.waitForTimeout(900);
    // This box's card, by its label: the one before may still be fading out.
    const card = await page.evaluate((name) => {
      const e = [...document.querySelectorAll(".map-peek")].find((p) =>
        (p.getAttribute("aria-label") ?? "").startsWith(`${name}:`),
      );
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }, b.name);
    if (!card) continue;
    if (!inside(card, map)) wrong[b.name] = "off the map";
    else if (overlaps(card, b.rect)) wrong[b.name] = "over its own box";
    const n = things.filter((t) => t.name !== b.name && overlaps(card, t.rect)).length;
    if (n) covers[b.name] = n;
  }
  check(
    "cards",
    Object.keys(wrong).length === 0,
    "A box's hover card is whole on the map, never over its own box",
    wrong,
  );
  const total = Object.values(covers).reduce((a, n) => a + n, 0);
  console.log(
    `    (cards that had to cover a neighbour: ${String(Object.keys(covers).length)}, ${String(total)} things covered in all)`,
  );

  // Dragging a card's corner makes it taller under the pointer, and the card stays:
  // one that opened above its box used to grow upward, away from the pointer, and close.
  const cardNow = () =>
    page.evaluate(() => {
      const c = document.querySelector(".map-peek");
      const e = c?.querySelector(".map-peek-edit");
      if (!c || !e) return null;
      const r = c.getBoundingClientRect();
      const t = e.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        grip: { x: t.right - 5, y: t.bottom - 5 },
        more: e.scrollHeight > e.clientHeight + 1,
      };
    });
  const dragged: Record<string, string> = {};
  let tried = 0;
  for (const b of things.filter((t) => t.kind === "box")) {
    await away();
    const c = centre(b.rect);
    await page.mouse.move(c.x, c.y);
    await page.waitForTimeout(900);
    const was = await cardNow();
    // A card with more text than it shows: the one a person drags taller.
    if (!was?.more) continue;
    tried++;
    await page.mouse.move(was.grip.x, was.grip.y, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(was.grip.x, was.grip.y + 60, { steps: 12 });
    await page.waitForTimeout(600);
    const during = await cardNow();
    await page.mouse.up();
    await page.waitForTimeout(600);
    const after = await cardNow();
    if (!during || !after) dragged[b.name] = "closed";
    else if (Math.abs(after.top - was.top) > 1) dragged[b.name] = "moved";
    else if (after.bottom - was.bottom < 40) dragged[b.name] = "no taller under the pointer";
  }
  check(
    "card-corner",
    tried > 0 && Object.keys(dragged).length === 0,
    "A card's corner drags it taller where it is, and the card stays open",
    tried > 0 ? dragged : "no card with more text than it shows",
  );

  // A picked box's panel: its name, one grey line, then its chats. What agents follow,
  // the sources and its history stay behind their words until one is clicked.
  const pricing = things.find((t) => t.kind === "box" && t.name === "Pricing");
  if (pricing) {
    await away();
    await page.mouse.click(pricing.rect.left + 6, centre(pricing.rect).y);
    await page.waitForTimeout(1500);
    const panel = () =>
      page.evaluate(() => {
        const p = document.querySelector("aside.right-sidebar");
        return {
          words: [...(p?.querySelectorAll(".think-about-line button") ?? [])].map(
            (b) => b.textContent,
          ),
          listed: p?.querySelectorAll(".think-about-open li, details.think-inputs li").length ?? 0,
        };
      });
    const calm = await panel();
    await page.evaluate(() => {
      document.querySelector<HTMLElement>(".think-about-line button")?.click();
    });
    await page.waitForTimeout(500);
    const opened = await panel();
    await page.evaluate(() => {
      document
        .querySelector<HTMLElement>('.think-about-line button[aria-expanded="true"]')
        ?.click();
    });
    await page.waitForTimeout(300);
    check(
      "panel-line",
      calm.words.length > 0 && calm.listed === 0 && opened.listed > 0,
      "A box's panel names what it has on one line, and lists it only when a word is clicked",
      { calm, opened },
    );
  }

  // A chat row's last reply opens beside the row, left of the panel: whole in the window,
  // over none of the list's rows. It used to open under its row, over the rows below.
  const title = things.find((t) => t.kind === "title");
  if (title) {
    await away();
    const c = centre(title.rect);
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(1500);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll("aside.right-sidebar .think-thread")].map((e) => {
        const r = e.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }),
    );
    const first = rows[0];
    if (first && rows.length > 1) {
      await page.mouse.move(first.left + 40, (first.top + first.bottom) / 2);
      await page.waitForTimeout(800);
      const card = await page.evaluate(() => {
        const e = document.querySelector<HTMLElement>(
          "aside.right-sidebar .think-thread:hover .think-thread-more",
        );
        if (!e || getComputedStyle(e).visibility !== "visible") return null;
        const r = e.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      });
      const win = await page.evaluate(() => ({
        left: 0,
        top: 0,
        right: window.innerWidth,
        bottom: window.innerHeight,
      }));
      check(
        "reply-card",
        !!card && inside(card, win) && !rows.some((r) => overlaps(card, r)),
        "A chat row's reply opens beside it, whole in the window, over no row of the list",
        { card, rows: rows.length },
      );
      await page.mouse.move(2, 2);
    }
  }

  // Keep · Drop on each faint line: whole, inside the map, over no other line.
  const bars: Record<string, string> = {};
  for (const o of things.filter((t) => t.kind === "option")) {
    await away();
    const c = centre(o.rect);
    await page.mouse.move(c.x, c.y);
    await page.waitForTimeout(500);
    const bar = await page.evaluate(() => {
      const e = [...document.querySelectorAll(".map-pop")].find(
        (p) => /Keep/.test(p.textContent) && p.getBoundingClientRect().width > 0,
      );
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
    if (!bar) continue;
    const hit = things.filter(
      (t) => t.kind === "option" && t.name !== o.name && overlaps(bar, t.rect),
    );
    if (!inside(bar, map)) bars[o.name] = "off the map";
    else if (hit.length) bars[o.name] = `over ${hit.map((t) => t.name).join(", ")}`;
  }
  check(
    "bars",
    Object.keys(bars).length === 0,
    "Keep · Drop stays whole, inside the map, over no other line",
    bars,
  );

  // A task's bar: Execute at every open status, none once done (In progress once had only Done).
  const taskBars: Record<string, string[]> = {};
  for (const name of [
    "Write the run sheet",
    "Mock the screens in Figma",
    "Book the launch call",
    "Email the alpha testers",
  ]) {
    await away();
    const task = things.find((t) => t.kind === "box" && t.name === name);
    if (!task) continue;
    // Its inner end: in a narrow window the rail covers the rest.
    await page.mouse.move(task.rect.right - 10, centre(task.rect).y);
    await page.waitForTimeout(500);
    taskBars[name] = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".map-box-tools .map-act")]
        .filter((b) => b.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
        .map((b) => b.textContent.trim()),
    );
  }
  check(
    "task-bars",
    JSON.stringify(Object.values(taskBars)) ===
      JSON.stringify([["Execute", "Done"], ["Execute", "Done"], ["Execute", "Done"], []]),
    "A task's bar has Execute while it's pending, in progress or blocked, and nothing once done",
    taskBars,
  );

  // The / list on a box: inside the map.
  await away();
  const audience = things.find((t) => t.name === "Audience");
  if (audience) {
    const c = centre(audience.rect);
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(300);
    await page.keyboard.press("/");
    await page.waitForTimeout(500);
    const list = await page.evaluate(() => {
      const e = document.querySelector("[role=listbox]");
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
    check("slash", !!list && inside(list, map), "The / list opens whole, inside the map", {
      list,
      map,
    });
    await page.keyboard.press("Escape");
  }

  // Style: an icon on the panel's rail under the agent's. It shows every mark for the picked
  // box at once, each with its key, in the right panel; picking a box never switches the
  // panel, and a mark set there leaves the keys with the map.
  {
    await away();
    const read = () =>
      page.evaluate(() => {
        const rect = (e: Element | null) => {
          if (!e) return null;
          const r = e.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        };
        return {
          panel: rect(document.querySelector("aside.right-sidebar")),
          style: rect(document.querySelector("#map-style-panel .style-panel")),
          icons: [...document.querySelectorAll(".right-rail .ribbon-button")].map((e) => ({
            face: e.getAttribute("data-face") ?? "chat",
            pressed: e.classList.contains("pressed"),
            rect: rect(e),
          })),
          // The words of its first line, not the line's box, which runs under the icons.
          target: (() => {
            const e = document.querySelector(".style-target");
            if (!e?.firstChild) return null;
            const words = document.createRange();
            words.selectNodeContents(e);
            const r = words.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          })(),
          says: document.querySelector(".style-target")?.textContent ?? null,
          parts: [...document.querySelectorAll(".style-panel h3")].map((h) =>
            h.textContent.replace(/\s+/g, " ").trim(),
          ),
          statuses: document.querySelectorAll('.style-row[aria-label="Status"] .style-choice')
            .length,
          chat: !!document.querySelector("aside.right-sidebar .think")?.checkVisibility(),
          bar: !!document.querySelector(".map-style-bar, .map-look-button"),
          strip: [...document.querySelectorAll(".map-keys kbd")].map((k) => k.textContent),
          keysOn: document.activeElement?.className.toString().split(" ")[0] ?? "",
          done: !!document.querySelector(".map-box.selected.status-done"),
          // Every box that shows a status, and which.
          marked: [...document.querySelectorAll(".map-box")].flatMap((e) => {
            const status = e.querySelector(".map-mark.status")?.getAttribute("aria-label");
            const name = e.querySelector(".map-box-name")?.textContent.trim() ?? "";
            return status ? [`${name}, ${status}`] : [];
          }),
        };
      });
    const press = async (q: string, n = 0) => {
      await page.evaluate(
        ([q, n]) => {
          document.querySelectorAll<HTMLElement>(q)[n]?.click();
        },
        [q, n] as [string, number],
      );
      await page.waitForTimeout(400);
    };
    /** A real click on the status "Done": the pointer, so where the keys go after is the app's doing. */
    const clickDone = async () => {
      const r = await page.evaluate(() => {
        const e = document.querySelector('.style-row[aria-label="Status"] [aria-label="Done"]');
        const b = e?.getBoundingClientRect();
        return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
      });
      if (r) await page.mouse.click(r.x, r.y);
      await page.waitForTimeout(600);
    };
    const chatFirst = await read();
    await press('.right-rail [data-face="style"]');
    const title = things.find((t) => t.kind === "title");
    if (title) await page.mouse.click(centre(title.rect).x, centre(title.rect).y);
    await page.waitForTimeout(500);
    const onTitle = await read();
    const box = things.find((t) => t.kind === "box" && t.name === "Pricing");
    if (box) await page.mouse.click(centre(box.rect).x, centre(box.rect).y);
    await page.waitForTimeout(500);
    const picked = await read();
    await clickDone();
    const set = await read();
    // Off again: the fixture's boxes stay as the other checks expect them.
    await clickDone();
    const unset = await read();
    await press(".right-rail .ribbon-button", 0);
    const back = await read();
    const icon = (o: typeof picked, face: string) => o.icons.find((x) => x.face === face);
    /** Each below the one before, on one line down. */
    const stacked = (rects: (Rect | null)[]) =>
      rects.every(
        (r, i) =>
          !!r &&
          (i === 0 ||
            (r.top >= (rects[i - 1]?.bottom ?? 0) &&
              Math.abs(r.left - (rects[i - 1]?.left ?? 0)) < 1)),
      );
    check(
      "style-panel",
      chatFirst.chat &&
        !chatFirst.style &&
        chatFirst.icons.map((x) => x.face).join(" ") === "chat style view" &&
        // A column down the window's edge, one under the other, over the open panel's corner.
        stacked(chatFirst.icons.map((x) => x.rect)) &&
        !!chatFirst.panel &&
        chatFirst.icons.every((x) => !!x.rect && inside(x.rect, chatFirst.panel as Rect)) &&
        !!icon(chatFirst, "chat")?.pressed &&
        // Nothing to style: the map's own look, and a line saying so.
        !!onTitle.style &&
        !onTitle.chat &&
        !!icon(onTitle, "style")?.pressed &&
        onTitle.parts.join(" | ") === "Canvas | Drawn" &&
        // A box picked: the panel stays on Style, with every mark and its key.
        !!picked.style &&
        !!picked.panel &&
        inside(picked.style, picked.panel) &&
        picked.says === "Pricing" &&
        picked.parts.slice(0, 5).join(" | ") ===
          "Person (⌘A) | Plan | Status (⌘S) | Priority (⌘⇧P) | Color" &&
        picked.statuses === 5 &&
        stacked(picked.icons.map((x) => x.rect)) &&
        // What the panel shows stops short of the icons' column: nothing runs under them.
        picked.icons.every((x) => !!x.rect && (picked.style?.right ?? Infinity) <= x.rect.left) &&
        // One click sets a mark, and the keys are the map's again.
        set.done &&
        set.keysOn === "map" &&
        !unset.done &&
        // No bar on the map, and no mark keys in its strip.
        !picked.bar &&
        !picked.strip.includes("⌘S") &&
        // The agent's icon: the chat again.
        back.chat &&
        !back.style,
      "Style is an icon on the panel's rail: every mark with its key for the picked box, one click to set one, the keys left with the map",
      { chatFirst, onTitle, picked, set, unset, back },
    );
    // Tasks an agent just landed lost theirs when any other box's status was set (2027-01-01).
    const others = set.marked.filter((m) => !m.startsWith("Pricing,"));
    check(
      "status-holds",
      picked.marked.length === 10 &&
        others.join("|") === picked.marked.join("|") &&
        set.marked.length === 11 &&
        unset.marked.join("|") === picked.marked.join("|"),
      "A status set on one box leaves every other box's status on the map",
      { before: picked.marked, set: set.marked, unset: unset.marked },
    );
  }

  // Shut, the panel leaves the rail no column: the map runs to the window's edge and the icons
  // float over its corner, where they were, so one pressed again is still under the pointer.
  {
    await away();
    const read = () =>
      page.evaluate(() => {
        const rect = (e: Element | null) => {
          if (!e) return null;
          const r = e.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        };
        return {
          window: window.innerWidth,
          map: rect(document.querySelector(".map")),
          panel: !!document.querySelector("aside.right-sidebar:not([hidden])"),
          icons: [...document.querySelectorAll(".right-rail .ribbon-button")].map((e) => rect(e)),
          header: rect([...document.querySelectorAll(".path-row > *")].at(-1) ?? null),
          styleShown: !!document.querySelector("#map-style-panel .style-panel"),
        };
      });
    const spot = (o: Awaited<ReturnType<typeof read>>) =>
      o.icons
        .map((r) => (r ? `${String(Math.round(r.left))},${String(Math.round(r.top))}` : ""))
        .join(" ");
    /** A real press on a rail icon, by its place: the pointer stays where it pressed. */
    const pressAt = async (r: Rect | null) => {
      if (!r) return;
      await page.mouse.click(centre(r).x, centre(r).y);
      await page.waitForTimeout(700);
    };
    const open = await read();
    await pressAt(open.icons[0] ?? null);
    await page.mouse.move(map.left + 200, map.top + 300);
    await page.waitForTimeout(1500);
    const shut = await read();
    // Style pressed, and pressed again without moving the pointer: opens on Style, then shuts.
    await pressAt(shut.icons[1] ?? null);
    const onStyle = await read();
    await page.mouse.click(centre(shut.icons[1] as Rect).x, centre(shut.icons[1] as Rect).y);
    await page.waitForTimeout(700);
    await page.mouse.move(map.left + 200, map.top + 300);
    await page.waitForTimeout(1500);
    const shutAgain = await read();
    await pressAt(shutAgain.icons[0] ?? null);
    const back = await read();
    check(
      "rail-floats",
      open.panel &&
        !shut.panel &&
        // The map takes the width the rail had, and the icons haven't moved.
        Math.round(shut.map?.right ?? 0) === shut.window &&
        spot(shut) === spot(open) &&
        // The header's own buttons end before the agent's icon.
        !!shut.header &&
        !!shut.icons[0] &&
        shut.header.right <= shut.icons[0].left &&
        onStyle.panel &&
        onStyle.styleShown &&
        spot(onStyle) === spot(open) &&
        !shutAgain.panel &&
        back.panel &&
        !back.styleShown,
      "Shut, the panel leaves the map the whole width and the rail's icons float where they were",
      { open, shut, onStyle, shutAgain, back },
    );
  }

  // View: the rail's third icon. A status picked there fades every box that doesn't match,
  // where it is: nothing hides, nothing moves, and the icon says the map is filtered.
  {
    await away();
    const read = () =>
      page.evaluate(() => {
        const name = (e: Element) => (e.querySelector(".map-box-name")?.textContent ?? "").trim();
        const boxes = [...document.querySelectorAll<HTMLElement>(".map-box")];
        return {
          panel: !!document.querySelector("#map-view-panel .view-panel"),
          says: document.querySelector(".view-panel .style-target")?.textContent ?? null,
          standing: boxes
            .filter((e) => !e.classList.contains("filtered-out") && !e.classList.contains("title"))
            .map(name),
          faded: boxes.filter((e) => e.classList.contains("filtered-out")).length,
          dim: Math.max(
            0,
            ...boxes
              .filter((e) => e.classList.contains("filtered-out"))
              .map((e) => Number(getComputedStyle(e).opacity)),
          ),
          title: boxes.some(
            (e) => e.classList.contains("title") && !e.classList.contains("filtered-out"),
          ),
          places: boxes
            .map((e) => {
              const r = e.getBoundingClientRect();
              return `${name(e)}@${String(Math.round(r.left))},${String(Math.round(r.top))}`;
            })
            .join("|"),
          icon: document
            .querySelector('.right-rail [data-face="view"]')
            ?.hasAttribute("data-filtered"),
          chat: !!document.querySelector("aside.right-sidebar .think")?.checkVisibility(),
          // The tasks listed under the filters, and the box picked on the map.
          rows: [...document.querySelectorAll(".view-task")].map(
            (e) =>
              `${e.classList.contains("picked") ? "*" : ""}${e.querySelector(".view-task-name")?.textContent ?? ""}`,
          ),
          branch: document.querySelector(".view-branch")?.textContent ?? null,
          pickedBox: (
            document.querySelector(".map-box.selected .map-box-name")?.textContent ?? ""
          ).trim(),
          // Whether the done task's box is whole on the map: at a narrow window it starts past the edge.
          inSight: (() => {
            const e = boxes.find((b) => name(b) === "Email the alpha testers");
            const r = e?.getBoundingClientRect();
            const m = document.querySelector(".map")?.getBoundingClientRect();
            return (
              !!r &&
              !!m &&
              r.left >= m.left &&
              r.right <= m.right &&
              r.top >= m.top &&
              r.bottom <= m.bottom
            );
          })(),
        };
      });
    const press = async (q: string) => {
      await page.evaluate((q) => {
        document.querySelector<HTMLElement>(q)?.click();
      }, q);
      await page.waitForTimeout(500);
    };
    await press('.right-rail [data-face="view"]');
    const open = await read();
    await press('.view-panel .style-row[aria-label="Status"] [aria-label="Done"]');
    const done = await read();
    // Its one row is the box: a click on it picks that box on the map. In sight already, nothing
    // moves; out of sight, the map goes to it.
    await press(".view-task");
    await page.waitForTimeout(1200);
    const rowPicked = await read();
    await press(".right-rail .ribbon-button");
    const onChat = await read();
    await press('.right-rail [data-face="view"]');
    await press(".view-panel .view-clear");
    const cleared = await read();
    // Hide takes the done task off the map, leaves a chip for it, and Show brings it back.
    const closed = () =>
      page.evaluate(() => ({
        done: [...document.querySelectorAll(".map-box .map-box-name")].some(
          (e) => e.textContent.trim() === "Email the alpha testers",
        ),
        chips: [...document.querySelectorAll(".map-closed")].map((e) => e.textContent.trim()),
        off: [
          ...document.querySelectorAll('.view-panel .style-row[aria-label="Status"] :disabled'),
        ].map((e) => e.getAttribute("aria-label")),
        icon: document
          .querySelector('.right-rail [data-face="view"]')
          ?.hasAttribute("data-filtered"),
      }));
    await press(".view-closed .style-choice:nth-child(2)");
    const hid = await closed();
    await press(".map-closed");
    const chipOpen = await closed();
    await press(".view-closed .style-choice:nth-child(1)");
    const back = await closed();
    check(
      "view-hide",
      hid.chips.join("|") === "1 hidden" &&
        !hid.done &&
        hid.off.join("|") === "Done|Cancelled" &&
        hid.icon === true &&
        chipOpen.done &&
        chipOpen.chips.join("|") === "Hide 1" &&
        back.done &&
        back.chips.length === 0 &&
        back.off.length === 0 &&
        back.icon === false,
      "View's Hide takes done and cancelled boxes off the map behind a chip, and Show brings them back",
      { hid, chipOpen, back },
    );
    await press(".right-rail .ribbon-button");
    check(
      "view-filter",
      open.panel &&
        open.faded === 0 &&
        open.icon === false &&
        // Only the done task stands; every other box is there, faded, where it was.
        done.standing.join("|") === "Email the alpha testers" &&
        done.faded > 5 &&
        done.dim < 0.5 &&
        done.title &&
        done.places === open.places &&
        done.icon === true &&
        /^Showing 1 of \d+ tasks$/.test(done.says ?? "") &&
        // With no filter set the open tasks are listed, the done one left out; filtered,
        // the matching one, under its branch, and its row is its box.
        open.rows.join("|") ===
          [
            "Write the run sheet",
            "Mock the screens in Figma",
            "Book the launch call",
            // The /plan's tasks: they land on the map by themselves (2026-12-17).
            "Shortlist the launch channels",
            "Draft the posts in Google Docs",
            "Make the launch visuals in Figma",
            "Add channel tracking links in PostHog",
            "Add the channel posts to the run sheet",
            "Draft the Slack announcement",
          ].join("|") &&
        open.says === "9 open tasks" &&
        cleared.rows.join("|") === open.rows.join("|") &&
        done.rows.join("|") === "Email the alpha testers" &&
        done.branch === "Launch day" &&
        rowPicked.pickedBox === "Email the alpha testers" &&
        rowPicked.rows.join("|") === "*Email the alpha testers" &&
        (done.inSight ? rowPicked.places === open.places : rowPicked.inSight) &&
        // Back on the chat the map is still filtered, and the icon still says so.
        onChat.chat &&
        onChat.faded === done.faded &&
        onChat.icon === true &&
        cleared.faded === 0 &&
        cleared.icon === false,
      "View fades the boxes its filter doesn't ask for and moves none, a row goes to its box, and its icon says the map is filtered",
      { open, done, rowPicked, onChat, cleared },
    );
  }

  // A chat's header: its title has room, not squeezed beside the way back.
  {
    // A chat, opened from the title's list of chats under it. All of the map in sight first: a
    // task picked in View may have taken the map to it, and the title past its edge.
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Fit")?.click();
    });
    await page.waitForTimeout(900);
    await openAChat();
    const head = await page.evaluate(() => {
      const main = document.querySelector(".think-head .think-title");
      const think = document.querySelector(".think");
      const row = document.querySelector(".think-head");
      const menu = document.querySelector(".think-head .think-chat-menu");
      if (!main || !think || !row) return null;
      const t = main.getBoundingClientRect();
      return {
        main: t.width,
        think: think.getBoundingClientRect().width,
        // What the header holds, less its own padding: one line is under 34px.
        line:
          row.getBoundingClientRect().height -
          parseFloat(getComputedStyle(row).paddingTop) -
          parseFloat(getComputedStyle(row).paddingBottom),
        menuBeside: !!menu && menu.getBoundingClientRect().top < t.bottom,
      };
    });
    check(
      "header",
      !!head && head.main >= head.think * 0.5,
      "A chat's title takes at least half the panel's width",
      head,
    );
    check(
      "header-line",
      !!head && head.line < 34 && head.menuBeside,
      "An open chat's header is one line: the way back, its name, its menu",
      head,
    );
    // Back to the box's chats, so the next opens afresh.
    await page.evaluate(() => {
      [...document.querySelectorAll<HTMLElement>(".think button")]
        .find((b) => /^Chats on/.test(b.getAttribute("aria-label") ?? ""))
        ?.click();
    });
  }

  // Ideas and tasks look different (Harshit, 2026-12-04). A task lands on the map by itself
  // (2026-12-17), so an idea is the only thing there still to keep.
  const looks = await page.evaluate(() => {
    const style = (sel: string) => {
      const e = document.querySelector(sel);
      if (!e) return null;
      const s = getComputedStyle(e);
      return { color: s.color, italic: s.fontStyle };
    };
    return { idea: style(".map-option"), task: style(".map-box.status-pending") };
  });
  check(
    "kinds",
    !!looks.idea &&
      !!looks.task &&
      looks.idea.color !== looks.task.color &&
      looks.idea.italic !== looks.task.italic,
    "An idea and a task differ in colour and slant",
    looks,
  );
  // A task's status is its icon, each in its own colours (2026-12-20; its outline before).
  const icons = await page.evaluate(() =>
    ["pending", "in_progress", "done", "blocked"].map((status) => {
      const e = document.querySelector(`.map-box.status-${status} .map-mark-status`);
      if (!e?.getBoundingClientRect().width) return null;
      const colours = [...e.querySelectorAll("*")].flatMap((x) => {
        const s = getComputedStyle(x);
        return [s.fill, s.stroke].filter((c) => c !== "none");
      });
      return [...new Set(colours)].sort().join(" ");
    }),
  );
  check(
    "statuses",
    icons.every((c) => !!c) && new Set(icons).size === 4,
    "A task's status icon has its own colours for each of four statuses",
    icons,
  );

  // Boxes are pills, the only shape since 2026-12-13 (Harshit). A colored box, picked, shows
  // it by its border, not its color's thin one, which all but vanished on the picked highlight.
  {
    const counts = await page.evaluate(() => ({
      // Sections and options: a proposed edit is a line of text.
      pills: document.querySelectorAll(".map-box.pill, .map-option.pill").length,
      lines: document.querySelectorAll(".map-box.textual[class*='status-'], .map-option.textual")
        .length,
    }));
    const edge = (sel: string) =>
      page.evaluate((q) => {
        const e = document.querySelector(q);
        if (!e) return null;
        const r = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        return {
          x: (r.left + r.right) / 2,
          y: (r.top + r.bottom) / 2,
          width: s.borderBottomWidth,
          color: s.borderBottomColor,
        };
      }, sel);
    await away();
    // All of the map in sight: at a narrow window the box may sit past the map's edge.
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Fit")?.click();
    });
    await page.waitForTimeout(900);
    const sel = ".map-box.pill.tinted:not([class*='status-'])";
    const rest = await edge(sel);
    if (rest) await page.mouse.click(rest.x, rest.y);
    await page.waitForTimeout(500);
    const picked = await edge(sel);
    await away();
    check("shape", counts.pills > 0 && counts.lines === 0, "Boxes are pills", counts);
    check(
      "picked-color",
      !!rest && !!picked && picked.color !== rest.color,
      "A colored box, picked, shows it by its border",
      { rest, picked },
    );
  }
}

// Printing follows the map: what a look changes on screen, it changes on paper.
size = "print";
console.log("\nprint");
{
  // Print (⌘P) shows the map as the screen does: the same boxes with the same look, all of
  // them on the sheet, and none of the parts for editing. A new look has to print too.
  {
    await away();
    const waiting = page.evaluate(
      () =>
        new Promise<unknown>((resolve) => {
          const look = (e: Element) => {
            const s = getComputedStyle(e);
            const name = (e.querySelector(".map-box-name")?.textContent ?? e.textContent).trim();
            return [name, s.borderRadius, s.backgroundColor, s.borderStyle, s.boxShadow, s.color]
              .concat(s.fontStyle)
              .join(" | ");
          };
          const things = ".map-box:not(.carried), .map-option";
          // A picked box prints unpicked: its look is left out of the comparison.
          const picked = [...document.querySelectorAll(".map-world .selected")].map(
            (e) => look(e).split(" | ")[0],
          );
          const rest = (looks: string[]) =>
            looks.filter((l) => !picked.includes(l.split(" | ")[0])).sort();
          const shown = rest([...document.querySelectorAll(`.map-world ${things}`)].map(look));
          const watch = new MutationObserver(() => {
            const root = document.querySelector<HTMLElement>(".print-root");
            if (!root?.querySelector(".print-map")) return;
            watch.disconnect();
            // Laid out for a moment, to measure: off paper it is not shown.
            root.style.display = "block";
            const frame = (root.querySelector(".print-map") as Element).getBoundingClientRect();
            const printed = [...root.querySelectorAll(things)];
            const done = (v: unknown) => {
              root.style.display = "";
              resolve(v);
            };
            done({
              shown,
              printed: rest(printed.map(look)),
              // Past the sheet's frame, a box is cut off.
              cut: printed.filter((e) => {
                const r = e.getBoundingClientRect();
                return (
                  r.width === 0 ||
                  r.left < frame.left - 1 ||
                  r.right > frame.right + 1 ||
                  r.top < frame.top - 1 ||
                  r.bottom > frame.bottom + 1
                );
              }).length,
              tools: root.querySelectorAll(".map-branch-fold, .map-fold, .map-handle, .map-peek")
                .length,
            });
          });
          watch.observe(document.body, { childList: true });
          setTimeout(() => {
            watch.disconnect();
            resolve(null);
          }, 8000);
        }),
    );
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => !w.getParentWindow())
        ?.webContents.send("app:command", { command: "print" });
    });
    const seen = await waiting;
    // The preview window it opens: shut, so the window under test is the only one again.
    await page.waitForTimeout(2500);
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) if (w.getParentWindow()) w.destroy();
    });
    const p = seen as { shown: string[]; printed: string[]; cut: number; tools: number } | null;
    check(
      "print-map",
      !!p &&
        p.shown.length > 5 &&
        p.printed.join("\n") === p.shown.join("\n") &&
        p.cut === 0 &&
        p.tools === 0,
      "The printed map has every box as the screen shows it, none cut off, no parts for editing",
      p && {
        cut: p.cut,
        tools: p.tools,
        n: [p.shown.length, p.printed.length],
        differs: p.printed.filter((x, i) => x !== p.shown[i]).slice(0, 3),
        was: p.shown.filter((x, i) => x !== p.printed[i]).slice(0, 3),
      },
    );
  }
}

// The map moves only when the person moves it (docs/maps.md). Through what they do on it
// (a drop that lands nowhere, Escape, a new box, a fold) it holds still, and an edit from
// elsewhere moves it around the picked box. Last of all: these change the doc.
size = "holds still";
console.log("\nholds still");
{
  const doc = path.join(space, "Launch.md");
  const at = async (name: string) => {
    const r = (await drawn()).find((t) => t.name.startsWith(name))?.rect;
    if (!r) throw new Error(`no box named ${name}`);
    return r;
  };
  const spot = (r: Rect) => `${String(Math.round(r.left))},${String(Math.round(r.top))}`;
  const titleAt = async () => {
    const t = (await drawn()).find((x) => x.kind === "title");
    return t ? spot(t.rect) : "";
  };
  /** `act` is something the person does on the map: the title is where it was after it. */
  const still = async (id: string, says: string, act: () => Promise<void>) => {
    const was = await titleAt();
    await act();
    await page.waitForTimeout(900);
    const now = await titleAt();
    check(id, was !== "" && now === was, says, { was, now });
  };
  const hold = async (name: string) => {
    const r = await at(name);
    // By its name: a task's status icon sits at its near end, and that is a button.
    await page.mouse.move(centre(r).x, centre(r).y);
    await page.mouse.down();
  };
  const press = async (label: RegExp) => {
    const r = await page.evaluate((src) => {
      const e = [...document.querySelectorAll("button")].find((b) =>
        new RegExp(src).test(b.textContent.trim()),
      );
      const x = e?.getBoundingClientRect();
      return x ? { left: x.left, top: x.top, right: x.right, bottom: x.bottom } : null;
    }, label.source);
    if (!r) throw new Error(`no button ${label.source}`);
    await page.mouse.click(centre(r).x, centre(r).y);
  };
  const headings = async () =>
    (await readFile(doc, "utf8")).split("\n").filter((l) => l.startsWith("#"));

  // A wide window, all of the map in it: nothing is out of sight for the map to go to.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 900));
  await page.waitForTimeout(1200);
  await press(/^Fit$/);
  await away();
  await still("hold-miss", "A drop that lands nowhere leaves the map where it was", async () => {
    const title = await at("Launch");
    await hold("Write the run sheet");
    // Against the title's bottom edge, off it: no landing, and the box goes back.
    await page.mouse.move(centre(title).x, title.bottom + 8, { steps: 10 });
    await page.mouse.up();
  });
  await still("hold-escape", "Escape mid-drag leaves the map where it was", async () => {
    const to = await at("Competitors");
    await hold("Write the run sheet");
    await page.mouse.move(centre(to).x, centre(to).y, { steps: 10 });
    await page.keyboard.press("Escape");
    await page.mouse.up();
  });
  await still("hold-drop", "A drop that lands leaves the map where it was", async () => {
    const title = await at("Launch");
    await hold("Write the run sheet");
    // The title's lower edge, right of its middle: all of the title takes a drop.
    await page.mouse.move(title.left + (title.right - title.left) * 0.7, title.bottom - 4, {
      steps: 10,
    });
    await page.mouse.up();
  });
  await page.waitForTimeout(1500);
  const heads = await headings();
  check(
    "drop-title",
    heads.includes("## Write the run sheet ◌"),
    "A box dropped on the title's lower edge goes under the title",
    heads,
  );
  await still("hold-add", "A box added with Tab leaves the map where it was", async () => {
    const r = await at("Pricing");
    await page.mouse.click(r.left + 14, centre(r).y);
    await page.waitForTimeout(300);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(300);
    await page.keyboard.type("Tiers");
    await page.keyboard.press("Enter");
  });
  await still("hold-fold", "Collapse all leaves the map where it was", async () => {
    await press(/^Collapse all$/);
  });
  await still("hold-unfold", "Expand all leaves the map where it was", async () => {
    await press(/^(Expand all|Collapse all)$/);
  });
  // The other way round: an edit from elsewhere moves the map, never the picked box.
  {
    const r = await at("Audience");
    await page.mouse.click(r.left + 14, centre(r).y);
    await page.waitForTimeout(1500);
    const was = { title: await titleAt(), picked: spot(await at("Audience")) };
    const text = await readFile(doc, "utf8");
    await writeFile(doc, text.replace("## Pricing", "## Zero\n\n### One\n\n### Two\n\n## Pricing"));
    await page.waitForTimeout(2500);
    const now = { title: await titleAt(), picked: spot(await at("Audience")) };
    check(
      "hold-picked",
      now.picked === was.picked && now.title !== was.title,
      "An edit from elsewhere moves the map around the picked box",
      { was, now },
    );
  }
}

// A fold changes only when the person folds or opens it (docs/maps.md): never from a key
// that lands on its circle after a click there, nor from a box added beside it.
size = "folds hold";
console.log("\nfolds hold");
{
  const NAME = "Launch day";
  const state = () =>
    page.evaluate((name) => {
      const c = [...document.querySelectorAll<HTMLElement>(".map-branch-fold")].find((e) =>
        (e.getAttribute("aria-label") ?? "").endsWith(` ${name}`),
      );
      const b = [...document.querySelectorAll<HTMLElement>(".map-box")].find(
        (e) => (e.querySelector(".map-box-name")?.textContent ?? "").trim() === name,
      );
      const rect = (e?: HTMLElement) => {
        const r = e?.getBoundingClientRect();
        return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
      };
      return {
        circle: rect(c),
        box: rect(b),
        shut: !!c?.classList.contains("shut"),
        keysOn: document.activeElement?.className.toString().split(" ")[0] ?? "",
      };
    }, NAME);
  const pressOn = async (r: Rect | null) => {
    if (!r) throw new Error("nothing to press");
    await page.mouse.click(centre(r).x, centre(r).y);
    await page.waitForTimeout(500);
  };
  await away();
  if ((await state()).shut) await pressOn((await state()).circle);
  await pressOn((await state()).circle);
  const folded = await state();
  check(
    "fold-keys-to-map",
    folded.shut && folded.keysOn === "map",
    "A click on a fold's circle folds it and leaves the keys with the map",
    folded,
  );
  // Nothing picked: the map takes no Return, and none reaches the circle. One key at a
  // time: two presses of the circle would fold it again and look like nothing happened.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);
  const afterReturn = (await state()).shut;
  await page.keyboard.press(" ");
  await page.waitForTimeout(600);
  const afterSpace = (await state()).shut;
  check(
    "fold-stray-keys",
    afterReturn && afterSpace,
    "Return and Space after a click on a fold's circle never press it again",
    { afterReturn, afterSpace },
  );
  if (!(await state()).shut) await pressOn((await state()).circle);
  // Return on the folded box: one beside it, and every box picked on the way is named.
  await pressOn((await state()).box);
  await page.evaluate(() => {
    const w = window as unknown as { __picked: string[]; __watch: MutationObserver };
    w.__picked = [];
    const note = () => {
      const now = (
        document.querySelector(".map-box.selected .map-box-name")?.textContent ?? ""
      ).trim();
      if (w.__picked.at(-1) !== now) w.__picked.push(now);
    };
    note();
    w.__watch = new MutationObserver(note);
    const map = document.querySelector(".map");
    if (map)
      w.__watch.observe(map, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["class"],
      });
  });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  const trail = await page.evaluate(() => {
    const w = window as unknown as { __picked: string[]; __watch: MutationObserver };
    w.__watch.disconnect();
    return w.__picked.filter(Boolean);
  });
  await page.keyboard.type("Beside it");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
  check(
    "fold-enter",
    (await state()).shut && trail.length === 2 && trail[0] === NAME,
    "Return on a folded box adds one beside it, keeps it folded, and picks no other box on the way",
    { shut: (await state()).shut, trail },
  );
  // Tab on it: the new box is under it, so it opens to show it.
  await pressOn((await state()).box);
  await page.keyboard.press("Tab");
  await page.waitForTimeout(600);
  await page.keyboard.type("Under it");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
  check("fold-tab", !(await state()).shut, "Tab on a folded box opens it to show the new box", {
    shut: (await state()).shut,
  });
}

// A person's mark sits centred on their name in a doc's properties, as on the map: it was
// nudged by pixels and sat 3.5px low once its size changed (2026-12-13, style-nudges.test.ts).
size = "people";
console.log("\npeople");
{
  await writeFile(
    path.join(space, "Owners.md"),
    "---\ntags: [launch]\nowner:\n  - Harshit Khandelwal\n---\n# Owners\n\n## Plan\n\nOne.\n",
  );
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("anur:open-path", { detail: { path: "Owners.md", view: "page" } }),
    );
  });
  await page.waitForTimeout(2500);
  const chip = await page.evaluate(() => {
    const el = [...document.querySelectorAll<HTMLElement>(".cm-lp-tag[data-owner]")].find(
      (e) => e.offsetParent !== null,
    );
    const mark = el?.querySelector<HTMLElement>(".map-owner");
    const name = el?.lastChild;
    if (!el || !mark || !name) return null;
    const words = document.createRange();
    words.selectNodeContents(name);
    const mid = (r: DOMRect) => r.top + r.height / 2;
    return {
      off: mid(mark.getBoundingClientRect()) - mid(words.getBoundingClientRect()),
      size: mark.getBoundingClientRect().height,
    };
  });
  check(
    "owner-chip",
    !!chip && Math.abs(chip.off) <= 1 && chip.size === 16,
    "An owner's mark in a doc's properties is 16px and centred on their name",
    chip,
  );
}

await app.close();
const failed = results.filter((r) => !r.holds);
console.log(
  `\n${String(results.length - failed.length)} of ${String(results.length)} hold${failed.length ? `; failed: ${failed.map((f) => `${f.id} at ${f.size}`).join(", ")}` : ""}`,
);
process.exit(failed.length ? 1 : 0);
