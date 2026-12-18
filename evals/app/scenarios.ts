/**
 * The app eval's scenarios: a person working on a map with the agent, in the
 * built app. Each starts on a fresh copy of PLAN and records named checks; a
 * check states what should hold, so a failure says what broke. Found in a QA
 * pass on 2026-11-20 (Anur PRs 338, 339); `known` marks one not fixed yet.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Session } from "./app.ts";

export const PLAN = `# Launch Plan

We launch Tally, a shared expense tracker for flatmates, to our 400-person beta list in March.

## Audience

Flatmates aged 20–30 who split rent and bills. Most already use a group chat and a spreadsheet.

## Pricing

Free for up to 3 people in a flat. We haven't decided the paid tier yet.

## Launch steps

- Email the beta list
- Write the FAQ
- Post in two flat-hunting communities

## Risks

- Splitwise is free and well known.
- Bank linking may slip past March.
`;

export type Check = (id: string, holds: boolean, says: string, seen?: unknown) => void;

export type Scenario = {
  name: string;
  about: string;
  /** A check here is a known open issue: reported, not counted as a regression. */
  known?: Record<string, string>;
  /** The folder it starts on, by path, and the doc opened; PLAN as Launch Plan.md when left out. */
  folder?: {
    files: Record<string, string>;
    open: string;
    /** Opened with no doc asked for, as the first time; `open` is then unused. */
    firstOpen?: boolean;
    env?: Record<string, string>;
  };
  run: (s: Session, check: Check) => Promise<void>;
};

const section = (doc: string, name: string) =>
  doc.split(`## ${name}`)[1]?.split(/\n## /)[0]?.trim() ?? "";

export const SCENARIOS: readonly Scenario[] = [
  {
    name: "no-unasked-cards",
    about: "An open question gets a reply and no options; settling a point offers that one point",
    async run(s, check) {
      await s.select("Risks");
      await s.ask("What is the biggest risk to the March launch?");
      await s.shot("question");
      const asked = await s.optionRows();
      check(
        "question-no-cards",
        asked.length === 0,
        "An open question gets its answer in the reply, with no options",
        asked.map((r) => r.text),
      );
      await s.ask("Let's go with bank linking slipping as the main risk.");
      await s.shot("settled");
      const settled = await s.optionRows();
      check(
        "settled-one-card",
        settled.length === 1,
        "Settling a point offers that one point as one option",
        settled.map((r) => r.text),
      );
    },
  },
  {
    name: "gestures",
    about:
      "One meaning per gesture (Design - Smart Map): / and right-click list the same commands, a task's without Deeper; ⌘-click opens a box in the panel; the right button never moves the map (found 2026-12-03)",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch\n\n## Channels\n\nWhere users come from.\n\n## Email Arjun the beta link ◌\n",
      },
    },
    async run(s, check) {
      const names = () =>
        s.win.evaluate(() =>
          [...document.querySelectorAll(".map-box .map-run-offer-item > span:first-child")].map(
            (e) => e.textContent.trim(),
          ),
        );
      await s.select("Channels");
      await s.keys("/");
      const box = await names();
      await s.keys("Escape");
      check(
        "box-slash",
        box.join() === "Deeper,Check,Plan,Execute",
        "/ on a box: Deeper, Check, Plan, Execute",
        box,
      );
      const menu = await s.pickInMenu(".map-box", "Channels", "");
      check(
        "box-menu",
        menu.slice(0, 4).join() === "Deeper,Check,Plan,Execute",
        "Right-click on a box starts with the same four",
        menu,
      );
      await s.select("Email Arjun");
      await s.keys("/");
      const task = await names();
      await s.keys("Escape");
      check(
        "task-slash",
        task.join() === "Fact-check,Execute",
        "/ on a task: Fact-check and Execute",
        task,
      );
      const taskMenu = await s.pickInMenu(".map-box", "Email Arjun", "");
      check(
        "task-menu",
        taskMenu.slice(0, 2).join() === "Fact-check,Execute" && !taskMenu.includes("Go deeper"),
        "Right-click on a task offers the same two, no Go deeper",
        taskMenu,
      );
      await s.win
        .locator(".map-box", { hasText: "Channels" })
        .first()
        .click({ modifiers: ["Meta"] });
      await s.win.waitForTimeout(600);
      const ask =
        (await s.win.locator("aside.right-sidebar textarea").first().getAttribute("placeholder")) ??
        "";
      check(
        "box-cmd-click",
        ask === "Ask about Channels…",
        "⌘-click on a box opens it in the panel",
        ask,
      );
      const at = () =>
        s.win.evaluate(() => document.querySelector<HTMLElement>(".map-world")?.style.transform);
      const before = await at();
      await s.win.mouse.move(600, 400);
      await s.win.mouse.down({ button: "right" });
      await s.win.mouse.move(700, 480, { steps: 5 });
      await s.win.mouse.up({ button: "right" });
      check(
        "right-no-pan",
        (await at()) === before,
        "A right-button drag leaves the map where it was",
      );
    },
  },
  {
    name: "plan",
    about:
      "/plan on a box lands its tasks under it, each with ◌, and runs none; one ⌘Z takes the whole set back (smart map 31.7; tasks land at once since 2026-12-17)",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch\n\n## Launch day\n\n- **Announce:** a graphic made in Figma.\n- **Testers:** email them the invite in Gmail.\n- **Team:** a demo on the calendar.\n",
      },
    },
    async run(s, check) {
      const before = await s.file();
      await s.select("Launch day");
      await s.keys("/");
      await s.typeText("pl");
      await s.keys("Enter");
      await s.idle();
      const after = await s.file();
      const tasks = [...after.matchAll(/^###\s+(.+?)\s+◌\s*$/gm)].map((m) => m[1] ?? "");
      check(
        "tasks",
        tasks.length >= 3,
        "At least three tasks land under the box, each with ◌",
        tasks,
      );
      check(
        "none-run",
        !/[◐✅]/.test(after) && after.startsWith(before.trimEnd()),
        "Planning runs nothing: the doc only gains the tasks",
        after,
      );
      await s.click(".map-box", "Launch day");
      await s.keys("Meta+z");
      await s.win.waitForTimeout(1500);
      check("undo-whole", (await s.file()) === before, "One ⌘Z takes the whole set back");
    },
  },
  {
    name: "plan-finish",
    about:
      "/plan on a goal that ends in work of its own (a pick after interviews) proposes that work as a task of its own, after the tasks it waits on (38.27)",
    folder: {
      open: "Hiring.md",
      files: {
        "Hiring.md":
          "# Hiring\n\n## Hire a product designer\n\nInterview 3 designers, then pick one.\n",
      },
    },
    async run(s, check) {
      await s.select("Hire a product designer");
      await s.keys("/");
      await s.typeText("pl");
      await s.keys("Enter");
      // Its tasks land in the doc as headings with ◌, in the order they'd be done.
      const read = async () =>
        [...(await s.file()).matchAll(/^###\s+(.+?)\s+◌\s*$/gm)].map((m) => m[1] ?? "");
      await s.idle();
      let tasks = await read();
      for (let n = 0; n < 30 && tasks.length === 0; n++) {
        await s.win.waitForTimeout(2000);
        tasks = await read();
      }
      await s.shot("plan");
      const pick = /\b(pick|choose|decide|select)\b/i;
      const interviews = tasks.flatMap((t, n) =>
        /interview/i.test(t) && !pick.test(t) ? [n] : [],
      );
      // A pick after every interview task; one before them (choose whom to interview) isn't it.
      const ok =
        interviews.length > 0 &&
        tasks.some(
          (t, i) => pick.test(t) && !/interview/i.test(t) && interviews.every((n) => n < i),
        );
      check(
        "pick-after",
        ok,
        "Picking the designer is a task of its own, after every interview task",
        tasks,
      );
    },
  },
  {
    name: "run-outcome",
    about:
      "A task's status says how its run ended, as its agent reported it: one with nothing to do stays ◌, never ✅ (smart map 31.16; found 2026-12-04)",
    folder: {
      open: "Launch.md",
      files: { "Launch.md": "# Launch\n\n## Run\n\n### Nothing here yet ◌\n" },
    },
    async run(s, check) {
      await s.select("Nothing here yet");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      await s.idle();
      const after = await s.file();
      check(
        "nothing-stays",
        after.includes("### Nothing here yet ◌") && !after.includes("Nothing here yet ✅"),
        "Execute with nothing to do leaves the task ◌",
        after,
      );
    },
  },
  {
    name: "run-all",
    about:
      "Execute on a box with tasks under it runs those still ◌, in order, each to ✅; again, with none left, it runs nothing (smart map 31.8)",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch of Anur\n\nAnur is a desktop app where a doc and its mind map are one: people brainstorm with their own agent on the map, and what they keep lands in the doc. It launches to alpha testers on Thursday.\n\n## Prep\n\n### Write a one-line tagline ◌\n\n### Write a one-line reminder that uses the tagline ◌\n",
      },
    },
    async run(s, check) {
      await s.select("Prep");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      // Two runs, one after the other.
      for (let n = 0; n < 120 && !/reminder that uses the tagline ✅/.test(await s.file()); n++)
        await s.win.waitForTimeout(2000);
      const after = await s.file();
      check(
        "both-done",
        after.includes("### Write a one-line tagline ✅") &&
          after.includes("### Write a one-line reminder that uses the tagline ✅"),
        "Both tasks run, each to ✅",
        after,
      );
      await s.select("Prep");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      await s.win.waitForTimeout(3000);
      check("none-left", (await s.file()) === after, "With none left, Execute runs nothing");
    },
  },
  {
    name: "plan-held",
    about:
      "A plan holds on a step that needs the person: the plan's checklist says so, and I did it with a note carries the plan on to the next step (38.10, 38.11)",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch of Anur\n\nAnur is a desktop app where a doc and its mind map are one.\n\n## Prep\n\n### Email the investors this month's update ◌\n\nSend the investors this month's update: 3 pilots live.\n\n### Write a one-line thank-you note ◌\n\nWrite Thanks.md in this folder: one line thanking the investors.\n",
      },
    },
    async run(s, check) {
      await s.select("Prep");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      // No addresses anywhere: the first step waits on the person, and the plan holds there.
      for (let n = 0; n < 90 && (await s.win.locator(".step-controls").count()) === 0; n++) {
        await s.win.waitForTimeout(2000);
        await s.click(".chat-tab", /Email the investors/).catch(() => false);
      }
      await s.shot("held");
      await s.win.locator(".plan-bar-fold").first().click();
      await s.shot("held-checklist");
      const summary = await s.win.evaluate(
        () => document.querySelector(".plan-bar-summary")?.textContent ?? "",
      );
      check(
        "held",
        /^Prep · 0 of 2 · Email the investors this month's update (needs you|failed)$/.test(
          summary,
        ),
        "The plan holds on the step that needs the person, and its checklist says so",
        summary,
      );
      check(
        "not-past",
        !(await s.file()).includes("Write a one-line thank-you note ✅"),
        "No step after it ran",
      );
      await s.click(".step-control", "I did it");
      await s.typeText("Sent it from my own mail.");
      await s.keys("Enter");
      for (let n = 0; n < 90 && !/thank-you note ✅/.test(await s.file()); n++)
        await s.win.waitForTimeout(2000);
      const after = await s.file();
      check(
        "went-on",
        after.includes("### Email the investors this month's update ✅") &&
          after.includes("Done ") &&
          after.includes("Sent it from my own mail.") &&
          after.includes("### Write a one-line thank-you note ✅"),
        "I did it marks the step done with the note, and the plan goes on to the next step",
        after,
      );
    },
  },
  {
    name: "plan-told",
    about:
      "With Anur in the background, a plan says on the Mac when a step needs the person and when it's done; the click opens that step's chat and picks its box (38.24)",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch of Anur\n\nAnur is a desktop app where a doc and its mind map are one.\n\n## Prep\n\n### Email the investors this month's update ◌\n\nSend the investors this month's update: 3 pilots live.\n\n### Write a one-line thank-you note ◌\n\nWrite Thanks.md in this folder: one line thanking the investors.\n",
      },
    },
    async run(s, check) {
      // What Anur asks macOS to show, recorded, with its window behind another app's.
      await s.win.evaluate(() => {
        const told: { title: string; body: string; onclick: (() => void) | null }[] = [];
        (window as unknown as { told: typeof told }).told = told;
        class Told {
          static permission = "granted";
          title: string;
          body: string;
          onclick: (() => void) | null = null;
          constructor(title: string, o: { body: string }) {
            this.title = title;
            this.body = o.body;
            told.push(this);
          }
        }
        (window as unknown as { Notification: unknown }).Notification = Told;
        document.hasFocus = () => false;
      });
      const told = () =>
        s.win.evaluate(() =>
          (window as unknown as { told: { title: string; body: string }[] }).told.map(
            (t) => `${t.title}: ${t.body}`,
          ),
        );
      await s.select("Prep");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      for (let n = 0; n < 90 && (await told()).length === 0; n++) await s.win.waitForTimeout(2000);
      const first = await told();
      check(
        "needs-you",
        first.length === 1 &&
          /^Prep: Email the investors this month's update (needs you|failed)$/.test(first[0] ?? ""),
        "Told once, by plan and step, when the step needs the person",
        first,
      );
      // Elsewhere on the map, then the click on what it said.
      await s.select("Launch of Anur");
      await s.win.evaluate(() => {
        (window as unknown as { told: { onclick: (() => void) | null }[] }).told[0]?.onclick?.();
      });
      await s.win.waitForTimeout(1500);
      await s.shot("clicked");
      const shown = await s.win.evaluate(() => ({
        picked: document.querySelector(".map-box.selected")?.textContent ?? "",
        tab: document.querySelector('.chat-tab[aria-selected="true"]')?.textContent ?? "",
        controls: !!document.querySelector(".step-controls"),
      }));
      check(
        "click-opens",
        /Email the investors/.test(shown.picked) && shown.controls,
        "The click picks the step's box and opens its chat, Retry, Skip and I did it in view",
        shown,
      );
      await s.click(".step-control", "I did it");
      await s.typeText("Sent it from my own mail.");
      await s.keys("Enter");
      for (let n = 0; n < 90 && !(await told()).some((t) => t.includes("Plan done")); n++)
        await s.win.waitForTimeout(2000);
      const all = await told();
      check(
        "done",
        all.at(-1) === "Prep: Plan done · 2 of 2" && all.length === 2,
        "Told once more when the plan is done, and nothing in between",
        all,
      );
    },
  },
  {
    name: "plan-kept",
    about:
      "A plan holding on a step is kept through a renamed step and a restart: after it, I did it carries it on, and the renamed step runs (38.8)",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch of Anur\n\nAnur is a desktop app where a doc and its mind map are one.\n\n## Prep\n\n### Email the investors this month's update ◌\n\nSend the investors this month's update: 3 pilots live.\n\n### Write a one-line thank-you note ◌\n\nWrite Thanks.md in this folder: one line thanking the investors.\n\n### Write a one-line goodbye note ◌\n\nWrite Bye.md in this folder: one line saying goodbye for the year.\n",
      },
    },
    async run(s, check) {
      await s.select("Prep");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      // No addresses anywhere: the first step waits on the person, and the plan holds there.
      for (let n = 0; n < 90 && (await s.win.locator(".step-controls").count()) === 0; n++) {
        await s.win.waitForTimeout(2000);
        await s.click(".chat-tab", /Email the investors/).catch(() => false);
      }
      // A step renamed outside the app, then Anur quit and opened again.
      const doc = path.join(s.space, "Launch.md");
      await writeFile(doc, (await readFile(doc, "utf8")).replace("goodbye note", "farewell note"));
      await s.win.waitForTimeout(3000);
      await s.restart();
      await s.select("Email the investors this month's update");
      await s.click(".chat-tab", /Email the investors/).catch(() => false);
      for (let n = 0; n < 15 && (await s.win.locator(".step-controls").count()) === 0; n++)
        await s.win.waitForTimeout(1000);
      await s.shot("after-restart");
      const summary = await s.win.evaluate(
        () => document.querySelector(".plan-bar-summary")?.textContent ?? "",
      );
      check(
        "kept",
        /^Prep · 0 of 3 · Email the investors this month's update (needs you|failed)$/.test(
          summary,
        ),
        "After the restart the plan is there, held on the same step",
        summary,
      );
      await s.click(".step-control", "I did it");
      await s.typeText("Sent it from my own mail.");
      await s.keys("Enter");
      for (let n = 0; n < 120 && !/farewell note ✅/.test(await s.file()); n++)
        await s.win.waitForTimeout(2000);
      const after = await s.file();
      check(
        "went-on",
        after.includes("### Write a one-line thank-you note ✅") &&
          after.includes("### Write a one-line farewell note ✅"),
        "I did it carries the plan on, and the renamed step runs under its new name",
        after,
      );
    },
  },
  {
    name: "roll-up",
    about:
      "A parent task follows the tasks under it as a person marks them with the keys: ◐ once one is done, ✅ when all are (38.16)",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch\n\n## Hire a designer ◌\n\n### Write the job post ◌\n\n### Ask Sam for referrals ◌\n",
      },
    },
    async run(s, check) {
      const until = async (has: string) => {
        for (let n = 0; n < 20 && !(await s.file()).includes(has); n++)
          await s.win.waitForTimeout(250);
        return s.file();
      };
      await s.select("Write the job post");
      await s.keys("Meta+s");
      await s.keys("3");
      const one = await until("## Hire a designer ◐");
      check(
        "one-done",
        one.includes("## Hire a designer ◐"),
        "One done: the parent is in progress",
        one,
      );
      await s.select("Ask Sam for referrals");
      await s.keys("Meta+s");
      await s.keys("3");
      const both = await until("## Hire a designer ✅");
      check(
        "all-done",
        both.includes("## Hire a designer ✅"),
        "Both done: the parent is done",
        both,
      );
      await s.keys("Meta+z");
      const back = await until("## Hire a designer ◐");
      check(
        "undo",
        back.includes("## Hire a designer ◐") && back.includes("Ask Sam for referrals ◌"),
        "⌘Z takes the second back, and the parent with it",
        back,
      );
      await s.keys("Meta+z");
      const start = await until("## Hire a designer ◌");
      check(
        "undo-first",
        start.includes("## Hire a designer ◌") && start.includes("Write the job post ◌"),
        "⌘Z again takes the first back, and the parent is as it was",
        start,
      );
      // A parent marked by hand keeps what it was set to.
      await s.select("Hire a designer");
      await s.keys("Meta+s");
      await s.keys("3");
      const own = await until("## Hire a designer ✅");
      check(
        "by-hand",
        own.includes("## Hire a designer ✅"),
        "A parent set ✅ by hand stays ✅",
        own,
      );
      // Set ⛔ by hand, a task under it moves it, and ⌘Z brings the ⛔ back exactly.
      await s.keys("Meta+s");
      await s.keys("4");
      await until("## Hire a designer ⛔");
      await s.select("Write the job post");
      await s.keys("Meta+s");
      await s.keys("2");
      const moved = await until("## Hire a designer ◐");
      check(
        "moved",
        moved.includes("## Hire a designer ◐"),
        "A task under it in progress moves the parent",
        moved,
      );
      await s.keys("Meta+z");
      const kept = await until("## Hire a designer ⛔");
      check(
        "undo-hand",
        kept.includes("## Hire a designer ⛔") && kept.includes("Write the job post ◌"),
        "⌘Z brings back the ⛔ set by hand, not a worked-out status",
        kept,
      );
    },
  },
  {
    name: "status-sign",
    about:
      "In progress is written ◐ (38.29), set from the keys as a person sets it; a task written 🚧 before still shows as in progress, its line untouched",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md": "# Launch\n\n## Prep\n\n### Write the tagline ◌\n\n### Book the venue 🚧\n",
      },
    },
    async run(s, check) {
      await s.select("Write the tagline");
      await s.keys("Meta+s");
      await s.keys("2");
      for (let n = 0; n < 20 && !(await s.file()).includes("### Write the tagline ◐"); n++)
        await s.win.waitForTimeout(250);
      const after = await s.file();
      check(
        "writes-half",
        after.includes("### Write the tagline ◐"),
        "In progress is written ◐",
        after,
      );
      check(
        "old-kept",
        after.includes("### Book the venue 🚧"),
        "A task written 🚧 before keeps its line",
        after,
      );
      const marked = await s.win.evaluate(() =>
        [...document.querySelectorAll(".map-box")]
          .filter((e) => e.textContent.includes("Book the venue"))
          .some((e) => e.querySelector(".map-mark.status") !== null),
      );
      check("old-reads", marked, "It still shows a status mark on the map", marked);
    },
  },
  {
    name: "plan-signs",
    about:
      "Together ⇉ and Ask me ✋ set from Style as a person sets them: written at the heading's end, a glyph on the box, and Ask me greyed on a section (38.18)",
    folder: {
      open: "Launch.md",
      files: { "Launch.md": "# Launch\n\n## Assets\n\n### Cover image ◌\n\n### 30 s cut ◌\n" },
    },
    async run(s, check) {
      const press = (label: string) =>
        s.win.evaluate((l) => {
          const b = [...document.querySelectorAll<HTMLButtonElement>(".style-panel button")].find(
            (x) => x.textContent.trim().endsWith(l),
          );
          if (b && !b.disabled) b.click();
          return b ? !b.disabled : null;
        }, label);
      await s.select("Assets");
      await s.win.evaluate(() => {
        document.querySelector<HTMLButtonElement>('.right-rail button[data-face="style"]')?.click();
      });
      await s.win.waitForTimeout(400);
      const askOff = (await press("Ask me")) === false;
      check("ask-greyed", askOff, "Ask me is greyed on a section", askOff);
      await press("Together");
      await s.select("30 s cut");
      await s.win.waitForTimeout(400);
      await press("Ask me");
      for (let n = 0; n < 20 && !(await s.file()).includes("### 30 s cut ✋ ◌"); n++)
        await s.win.waitForTimeout(250);
      const after = await s.file();
      check(
        "written",
        after.includes("## Assets ⇉\n") && after.includes("### 30 s cut ✋ ◌\n"),
        "Both are written at the heading's end, before the status",
        after,
      );
      const glyphs = await s.win.evaluate(() =>
        [...document.querySelectorAll(".map-box")].map((e) => [
          e.querySelector(".map-box-name")?.textContent ?? "",
          [...e.querySelectorAll(".map-run-sign")].map((g) => g.getAttribute("data-tip")).join(","),
        ]),
      );
      const on = (name: string) => glyphs.find(([n]) => n === name)?.[1];
      check(
        "glyphs",
        on("Assets") === "Together" && on("30 s cut") === "Ask me" && on("Cover image") === "",
        "The box shows a glyph only, its name on hover, and the name stays clean",
        glyphs,
      );
      await s.shot("signs");
      // Its status cleared, Ask me still turns off (review of 38.18).
      await s.win.evaluate(() => {
        document
          .querySelector<HTMLButtonElement>(
            '.style-panel [aria-label="Status"] button[aria-pressed="true"]',
          )
          ?.click();
      });
      for (let n = 0; n < 20 && !(await s.file()).includes("### 30 s cut ✋\n"); n++)
        await s.win.waitForTimeout(250);
      await press("Ask me");
      for (let n = 0; n < 20 && !(await s.file()).includes("### 30 s cut\n"); n++)
        await s.win.waitForTimeout(250);
      const off = await s.file();
      check(
        "ask-off",
        off.includes("### 30 s cut\n"),
        "With no status, Ask me still turns off",
        off,
      );
    },
  },
  {
    name: "plan-ask",
    about:
      "A plan stops before a task marked Ask me: nothing of it runs before Go, its card shows what it will do, and Go with a note runs it with the note (38.22)",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch\n\n## Prep\n\n### Write the tagline ◌\n\nWrite Tagline.md in this folder: a one-line tagline for Anur, a desktop app where a doc and its mind map are one. The line alone.\n\n### Post the tagline ✋ ◌\n\nWrite Posted.md in this folder: the tagline from Tagline.md, word for word.\n",
      },
    },
    async run(s, check) {
      await s.select("Prep");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      for (let n = 0; n < 120 && !/### Write the tagline ✅/.test(await s.file()); n++)
        await s.win.waitForTimeout(2000);
      // Time it would take to start, had it not stopped.
      await s.win.waitForTimeout(8000);
      const before = await s.file();
      const posted = await s.file("Posted.md").catch(() => null);
      check(
        "stopped",
        before.includes("### Post the tagline ✋ ◌") && posted === null,
        "Nothing of the Ask me task runs before Go",
        { posted, before },
      );
      await s.select("Post the tagline");
      await s.win.waitForTimeout(600);
      const card = await s.win.evaluate(
        () => document.querySelector(".ask-card")?.textContent ?? "",
      );
      check(
        "card",
        card.includes("Post the tagline") && card.includes("Posted.md") && card.includes("Go"),
        "Its card shows the task and what it will do, with Go and Skip",
        card,
      );
      await s.shot("asks");
      await s.win.evaluate(() => {
        document.querySelector<HTMLInputElement>(".ask-card .step-note")?.focus();
      });
      await s.typeText("Then add a second line: Alpha.");
      await s.keys("Enter");
      for (let n = 0; n < 120 && !/### Post the tagline ✋ ✅/.test(await s.file()); n++)
        await s.win.waitForTimeout(2000);
      const after = await s.file();
      const out = (await s.file("Posted.md").catch(() => "")).trim();
      // Without the frontmatter Anur may add to a file it sees.
      const tagline = (await s.file("Tagline.md").catch(() => ""))
        .replace(/^---\n[\s\S]*?\n---\n/, "")
        .trim();
      check(
        "went",
        after.includes("### Post the tagline ✋ ✅") &&
          !!tagline &&
          out.includes(tagline.split("\n")[0] ?? "") &&
          /alpha/i.test(out),
        "Go runs it, with the note given before Go",
        { out, tagline },
      );
    },
  },
  {
    name: "plan-together",
    about:
      "A box marked Together runs its lanes at once, each in order, and the box after it waits for every lane (38.19)",
    folder: {
      open: "Ship.md",
      files: {
        "Ship.md":
          "# Ship\n\n## Plan\n\n### Release ⇉\n\n#### Greek\n\n##### Write Alpha ◌\n\nWrite Alpha.md in this folder: the word alpha, alone.\n\n##### Write Alpha two ◌\n\nWrite Alpha2.md in this folder: the word in Alpha.md, then the digit 2, no space.\n\n#### Latin\n\n##### Write Beta ◌\n\nWrite Beta.md in this folder: the word beta, alone.\n\n### Write Both ◌\n\nWrite Both.md in this folder: the text of Alpha2.md and of Beta.md, on one line, a space between.\n",
      },
    },
    async run(s, check) {
      await s.select("Plan");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      const body = (f: string) =>
        s.file(f).then(
          (t) => t.replace(/^---\n[\s\S]*?\n---\n/, "").trim(),
          () => "",
        );
      let together = false;
      let bothBeforeLanes = false;
      const seenTabs = new Set<string>();
      let ownTabs = false;
      for (let n = 0; n < 240 && !/### Write Both ✅/.test(await s.file()); n++) {
        const doc = await s.file();
        // Two chats working at once, each in its tab, as the person sees them.
        // As the person sees it: two boxes working at once, and a tab each, some
        // behind the strip's "more" when the panel is narrow.
        const seen = await s.win.evaluate(() => ({
          // Boxes on the map with a chat working on them, each its spinner.
          running: document.querySelectorAll('.map-box .map-option-spin[aria-label="Working"]')
            .length,
          tabs:
            (document.querySelector(".chat-tabs-row")?.querySelectorAll(".chat-tab").length ?? 0) +
            Number(document.querySelector(".chat-tabs-count")?.textContent ?? 0),
        }));
        seenTabs.add(JSON.stringify(seen));
        if (seen.running >= 2) together = true;
        if (seen.tabs >= 3) ownTabs = true;
        if (
          /Write Both ◐/.test(doc) &&
          !(/Write Alpha two ✅/.test(doc) && /Write Beta ✅/.test(doc))
        )
          bothBeforeLanes = true;
        await s.win.waitForTimeout(500);
      }
      const doc = await s.file();
      check("at-once", together, "The two lanes' first steps run at the same time", [...seenTabs]);
      check("own-tabs", ownTabs, "Each running step has a tab of its own", [...seenTabs]);
      const a2 = await body("Alpha2.md");
      check(
        "lane-order",
        /alpha2/i.test(a2),
        "In a lane, the second step runs after the first and uses it",
        a2,
      );
      const both = await body("Both.md");
      check(
        "sibling-waits",
        !bothBeforeLanes &&
          /alpha2/i.test(both) &&
          /beta/i.test(both) &&
          /### Write Both ✅/.test(doc),
        "The box after Together starts only once every lane is through",
        { both, doc },
      );
    },
  },
  {
    name: "plan-limit",
    about:
      "A step that hits a usage limit holds the plan and says when it starts again; at the reset the plan runs it and goes on by itself (38.25)",
    folder: {
      open: "Notes.md",
      files: {
        "Notes.md":
          "# Notes\n\n## Words\n\n### Write Alpha ◌\n\nWrite Alpha.md in this folder: the word alpha, alone.\n\n### Write Beta ◌\n\nWrite Beta.md in this folder: the word beta, alone.\n",
      },
      // The first turn hits a limit that resets 30 s later.
      env: { ANUR_CHECK_LIMIT: "30" },
    },
    async run(s, check) {
      await s.select("Words");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      let held = "";
      for (let n = 0; n < 30 && !/Usage limit/.test(held); n++) {
        await s.win.waitForTimeout(1000);
        await s.click(".chat-tab", /Write Alpha/).catch(() => false);
        held = await s.win.evaluate(
          () => document.querySelector(".plan-bar-summary")?.textContent ?? "",
        );
      }
      await s.win.locator(".plan-bar-fold").first().click();
      await s.shot("limit");
      const doc0 = await s.file();
      const seen = await s.win.evaluate(() => ({
        chat: [...document.querySelectorAll(".think-error")].map((e) => e.textContent).join(" "),
        line: document.querySelector(".plan-current .plan-line-mark")?.getAttribute("aria-label"),
        roll: document.querySelector(".map-roll")?.textContent,
      }));
      check(
        "held",
        /^Words · 0 of 2 · Usage limit · starts again \d/.test(held),
        "The plan's line says it waits for the limit and when it starts again",
        held,
      );
      check(
        "said",
        /You've hit your usage limit\. It resets at \d{1,2}:\d\d/.test(seen.chat) &&
          seen.line === "Waits for the usage limit" &&
          seen.roll === "0 of 2" &&
          /### Write Alpha ◌/.test(doc0),
        "The chat and checklist say it in words; the task is as it was before the run, not blocked",
        { seen, doc0 },
      );
      check(
        "not-past",
        !(await s.file()).includes("Write Beta ✅") && !(await s.file()).includes("Write Beta ◐"),
        "No step after it ran while it waited",
      );
      for (let n = 0; n < 120 && !/### Write Beta ✅/.test(await s.file()); n++)
        await s.win.waitForTimeout(2000);
      await s.shot("after");
      const doc = await s.file();
      check(
        "went-on",
        /### Write Alpha ✅/.test(doc) && /### Write Beta ✅/.test(doc),
        "At the reset the plan ran the step again and went on, with nothing pressed",
        doc,
      );
    },
  },
  {
    name: "plan-check",
    about:
      "A plan whose task's tool needs sign-in stops before it starts, with a card naming it (Connect where Anur knows the page), the rest ready; Skip runs the rest (38.26)",
    folder: {
      open: "Ops.md",
      files: {
        "Ops.md":
          "# Ops\n\n## Weekly ops\n\n### Triage the Sentry errors ◌\n\nList this week's top Sentry errors.\n\n### Write a one-line ops note ◌\n\nWrite Note.md in this folder: one line, Ops checked.\n",
      },
      // The agent's tools as Claude Code would list them: Sentry signed out on claude.ai.
      env: {
        ANUR_CHECK_TOOLS: JSON.stringify([
          { name: "claude.ai Sentry", status: "needs-auth" },
          { name: "claude.ai Gmail", status: "connected" },
        ]),
      },
    },
    async run(s, check) {
      const before = await s.file();
      await s.win.waitForTimeout(3000);
      await s.select("Weekly ops");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      await s.win.waitForTimeout(4000);
      await s.shot("check");
      const card = await s.win.evaluate(
        () => document.querySelector<HTMLElement>(".check-card")?.innerText ?? "",
      );
      check(
        "card",
        /Triage the Sentry errors/.test(card) &&
          /Sentry needs sign-in/.test(card) &&
          /Connect Sentry/.test(card) &&
          /1 ready/.test(card),
        "The card names the task and its tool, with Connect, the rest folded as ready",
        card,
      );
      check("none-run", (await s.file()) === before, "Nothing runs before the person answers");
      await s.click(".check-card .step-control", "Skip Triage the Sentry errors");
      for (let n = 0; n < 90 && !/ops note ✅/.test(await s.file()); n++)
        await s.win.waitForTimeout(2000);
      const after = await s.file();
      check(
        "skip-runs-rest",
        after.includes("### Write a one-line ops note ✅") &&
          after.includes("### Triage the Sentry errors ◌"),
        "Skip runs the rest; the skipped task stays as it was",
        after,
      );
    },
  },
  {
    name: "plan-check-ready",
    about:
      "With this Mac's own Claude Code tools read, a Gmail task's plan starts with no card (Gmail connected through claude.ai; a plugin's failed Gmail is no alarm), and a Sentry task's gets one (Sentry signed out on claude.ai here) (38.26)",
    folder: {
      open: "Mail.md",
      files: {
        // ✋ Ask me stops it before it runs, so nothing is sent.
        "Mail.md":
          "# Mail\n\n## Send the update\n\n### Email the team this week's update in Gmail ✋ ◌\n\nA short update: 3 pilots live.\n\n## Errors\n\n### Triage the Sentry errors ✋ ◌\n\nList this week's top Sentry errors.\n",
      },
    },
    async run(s, check) {
      // The tools are read once the app is up; a few seconds, as claude.ai lists its connectors late.
      await s.win.waitForTimeout(10_000);
      await s.select("Send the update");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      await s.win.waitForTimeout(3000);
      const check0 = await s.win.evaluate(() => !!document.querySelector(".check-card"));
      // Its Ask me card shows on the task's own box.
      await s.select("Email the team this week's update in Gmail");
      await s.win.waitForTimeout(1000);
      await s.shot("ready");
      const seen = await s.win.evaluate(
        (c) => ({
          check: c || !!document.querySelector(".check-card"),
          ask: !!document.querySelector(".ask-card:not(.check-card)"),
        }),
        check0,
      );
      check(
        "no-card",
        !seen.check && seen.ask,
        "No check card: the plan goes straight on, to its Ask me stop",
        seen,
      );
      // The same read, where it should speak: Sentry needs sign-in on this Mac.
      await s.select("Errors");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      await s.win.waitForTimeout(3000);
      await s.shot("sentry");
      const card = await s.win.evaluate(
        () => document.querySelector<HTMLElement>(".check-card")?.innerText ?? "",
      );
      check(
        "card-when-signed-out",
        /Sentry needs sign-in/.test(card) && /Connect Sentry/.test(card),
        "A task whose tool is signed out gets the card, from the same real read",
        card,
      );
    },
  },
  {
    name: "plan-order",
    about:
      "Picking a box with tasks under it numbers them in run order, done ones too; at rest the map shows no numbers (38.21)",
    folder: {
      open: "Q1.md",
      files: {
        "Q1.md":
          "# Q1\n\n## Hire a designer\n\n### Write the job post ✅\n\nFor a senior product designer.\n\n#### Post on LinkedIn ✅\n\n### Sourcing\n\n#### Ask Sam for referrals ◌\n\n### Interview loop\n\n#### Schedule 3 calls ◌\n\n## Budget\n",
      },
    },
    async run(s, check) {
      const numbers = () =>
        s.win.evaluate(() =>
          [...document.querySelectorAll(".map-box")].flatMap((e) => {
            const n = e.querySelector(".map-run-order")?.textContent;
            return n ? [`${e.querySelector(".map-box-name")?.textContent ?? ""}=${n}`] : [];
          }),
        );
      const rest = await numbers();
      check("none-at-rest", rest.length === 0, "At rest the map shows no numbers", rest);
      await s.select("Hire a designer");
      await s.win.waitForTimeout(300);
      const picked = await numbers();
      check(
        "numbered",
        picked.join(",") ===
          "Write the job post=1,Post on LinkedIn=2,Ask Sam for referrals=3,Schedule 3 calls=4",
        "Picked, its tasks show their run order; sections and the box itself none",
        picked,
      );
      // Resting the pointer on a numbered task keeps its plan's numbers (review of 38.21).
      await s.win.locator(".map-box", { hasText: "Ask Sam for referrals" }).first().hover();
      await s.win.waitForTimeout(1200);
      const pointed = await numbers();
      check(
        "kept-on-hover",
        pointed.length === 4,
        "Pointing at a numbered task keeps the numbers",
        pointed,
      );
      await s.win.mouse.move(5, 5);
      await s.select("Budget");
      await s.win.waitForTimeout(300);
      const other = await numbers();
      check("gone", other.length === 0, "Picking a box with no tasks shows none", other);
      await s.select("Hire a designer");
      await s.shot("numbered");
    },
  },
  {
    name: "map-light",
    about:
      'A 30-box map after its plan has run differs only in status signs and the ↗ count, and no "2 of 4" stays (38.23)',
    folder: {
      open: "Plan.md",
      files: {
        "Plan.md":
          "# Plan\n\n## Area 1\n\n### Note 1a\n\nA line.\n\n### Note 1b\n\nA line.\n\n### Note 1c\n\nA line.\n\n### Note 1d\n\nA line.\n\n## Area 2\n\n### Note 2a\n\nA line.\n\n### Note 2b\n\nA line.\n\n### Note 2c\n\nA line.\n\n### Note 2d\n\nA line.\n\n## Area 3\n\n### Note 3a\n\nA line.\n\n### Note 3b\n\nA line.\n\n### Note 3c\n\nA line.\n\n### Note 3d\n\nA line.\n\n## Area 4\n\n### Note 4a\n\nA line.\n\n### Note 4b\n\nA line.\n\n### Note 4c\n\nA line.\n\n### Note 4d\n\nA line.\n\n## Area 5\n\n### Note 5a\n\nA line.\n\n### Note 5b\n\nA line.\n\n### Note 5c\n\nA line.\n\n### Note 5d\n\nA line.\n\n## Extra\n\nA line.\n\n## Do\n\n### Write One ◌\n\nWrite One.md in this folder: the word one, alone.\n\n### Write Two ◌\n\nWrite Two.md in this folder: the word two, alone.\n",
      },
    },
    async run(s, check) {
      const boxes = () =>
        s.win.evaluate(() =>
          [...document.querySelectorAll(".map-box")].map((e) =>
            (e as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
          ),
        );
      const before = await boxes();
      await s.select("Do");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      let rolled = false;
      for (let n = 0; n < 120 && !/### Write Two ✅/.test(await s.file()); n++) {
        if ((await boxes()).some((t) => /^Do .*\b\d of 2\b/.test(t))) rolled = true;
        await s.win.waitForTimeout(1000);
      }
      await s.select("Area 1");
      await s.win.waitForTimeout(500);
      const after = await boxes();
      const plain = (t: string) => t.replace(/\s*↗\s*\d+/g, "").trim();
      check(
        "count",
        before.length >= 30 && after.length === before.length,
        "The map keeps its 30-odd boxes",
        {
          before: before.length,
          after: after.length,
        },
      );
      check(
        "same",
        after.map(plain).join("|") === before.map(plain).join("|"),
        "Each box reads as before, but for the ↗ count",
        { before, after },
      );
      check(
        "no-roll",
        !after.some((t) => /\d+ of \d+/.test(t)),
        'No "2 of 4" stays once the plan ends',
        after,
      );
      check("rolled", rolled, "While it ran, its box said how far on", rolled);
      await s.shot("after");
    },
  },
  {
    name: "plan-for-each",
    about:
      "Execute on a task that asks for one task per item of a list adds exactly those tasks under it, and the plan runs each; a task that isn't a list adds none (38.20)",
    folder: {
      open: "Trip.md",
      files: {
        "Trip.md":
          "# Trip\n\n## Write a note per city ◌\n\nOne task per city in Cities.md, only the ones marked visit: each writes <City>.md in this folder, one line on why to go.\n\n## Write the packing list ◌\n\nWrite Packing.md in this folder: five things to pack, one per line.\n",
        "Cities.md": "# Cities\n\n- Pune (visit)\n- Oslo (skip)\n- Lima (visit)\n- Kyoto (visit)\n",
      },
    },
    async run(s, check) {
      await s.select("Write a note per city");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      const done = (t: string) =>
        ["Pune", "Lima", "Kyoto"].every((c) => new RegExp(`#+ .*${c}.* ✅`).test(t));
      for (let n = 0; n < 150 && !done(await s.file()); n++) await s.win.waitForTimeout(2000);
      const doc = await s.file();
      const under = doc.split("## Write the packing list")[0] ?? "";
      const added = [...under.matchAll(/^###+ (.+)$/gm)].map((m) => m[1] ?? "");
      check(
        "added",
        added.length === 3 &&
          ["Pune", "Lima", "Kyoto"].every((c) => added.some((a) => a.includes(c))) &&
          !added.some((a) => a.includes("Oslo")),
        "It adds one task under it per city to visit, none for the one to skip",
        added,
      );
      const notes = await Promise.all(
        ["Pune", "Lima", "Kyoto", "Oslo"].map((c) => s.file(`${c}.md`).catch(() => "")),
      );
      check(
        "ran",
        done(doc) && notes.slice(0, 3).every((n) => n.trim().length > 0) && notes[3] === "",
        "The plan runs each added task to ✅, each writing its note",
        { doc, notes },
      );
      await s.select("Write the packing list");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      for (let n = 0; n < 90 && !/## Write the packing list ✅/.test(await s.file()); n++)
        await s.win.waitForTimeout(2000);
      const after = await s.file();
      const tail = after.split("## Write the packing list")[1] ?? "";
      check(
        "not-a-list",
        /^ ✅/.test(tail) && !/^#{3,} /m.test(tail),
        "A task that isn't a list runs as itself and adds none",
        tail,
      );
      await s.shot("after");
    },
  },
  {
    name: "run-nested",
    about:
      "Execute on a box runs every task under it in reading order, through sections: a task with text before the task under it, which gets its result; sections and notes never run (38.7)",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch of Anur\n\nAnur is a desktop app where a doc and its mind map are one. It launches to alpha testers on Thursday.\n\n## Prep\n\n### Write the tagline ◌\n\nWrite a one-line tagline for the alpha into Tagline.md in this folder, the line alone.\n\n#### Write the reminder ◌\n\nWrite Reminder.md in this folder: one line for testers that quotes the tagline from Tagline.md word for word.\n\n### Outreach\n\n#### Write the welcome note ◌\n\nWrite Welcome.md in this folder: two plain lines welcoming the testers.\n\n### Tone\n\nPlain words, no hype.\n",
      },
    },
    async run(s, check) {
      await s.select("Prep");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      for (let n = 0; n < 180 && !/Write the welcome note ✅/.test(await s.file()); n++)
        await s.win.waitForTimeout(2000);
      const after = await s.file();
      check(
        "all-done",
        [
          "### Write the tagline ✅",
          "#### Write the reminder ✅",
          "#### Write the welcome note ✅",
        ].every((t) => after.includes(t)),
        "The task with text, the task under it and the task in a section each run to ✅",
        after,
      );
      check(
        "result-lines",
        (after.match(/^Done \d{1,2} [A-Z][a-z]{2}: /gm) ?? []).length === 3 &&
          !/^Built\b/m.test(after),
        "Each task ends with one result line Anur wrote, and none the agent wrote (38.13)",
        after,
      );
      check(
        "no-status-on-others",
        after.includes("### Outreach\n") &&
          after.includes("### Tone\n") &&
          after.includes("## Prep\n"),
        "The section, the notes and the box run on keep no status",
        after,
      );
      // Anur gives a new note frontmatter: the tagline is the body.
      const tagline = (await s.file("Tagline.md").catch(() => ""))
        .replace(/^---\n[\s\S]*?\n---\n/, "")
        .trim()
        .replace(/^["“]|["”]$/g, "");
      const reminder = await s.file("Reminder.md").catch(() => "");
      check(
        "chain-uses-result",
        tagline.length > 0 && reminder.toLowerCase().includes(tagline.toLowerCase().slice(0, 25)),
        "The task under the tagline ran after it and quotes its tagline",
        { tagline, reminder },
      );
      await s.select("Prep");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      await s.win.waitForTimeout(3000);
      check("none-left", (await s.file()) === after, "With none left, Execute runs nothing");
    },
  },
  {
    name: "line-commands",
    about:
      "A command typed on a new line runs on the box above; the line never reaches the doc, and ⌘Z after it leaves no empty box (smart map 31.5; found 2026-12-03)",
    async run(s, check) {
      const before = await s.file();
      await s.select("Pricing");
      await s.keys("Tab");
      await s.typeText("/check");
      await s.keys("Enter");
      await s.idle();
      // Only the line: the check it runs is a real agent, which may write on its own.
      const after = await s.file();
      check(
        "command-no-line",
        !after.includes("/check") && !after.includes("New section"),
        "A /check line never reaches the doc",
        after === before ? "doc unchanged" : after,
      );
      await s.keys("Meta+z");
      check(
        "command-undo-clean",
        !(await s.file()).includes("New section"),
        "⌘Z after a command leaves no empty box",
      );
      // A task written with /execute keeps its name as its run starts (found 2026-12-04:
      // the run's status, written to the file, took the unsaved name back to "New section").
      await s.select("Pricing");
      await s.keys("Tab");
      await s.typeText("/execute Write a one-line note on pricing risk");
      await s.keys("Enter");
      await s.idle();
      const task = await s.file();
      check(
        "task-keeps-name",
        task.includes("Write a one-line note on pricing risk") && !task.includes("New section"),
        "A task written with /execute keeps its name once it runs",
      );
    },
  },
  {
    name: "options",
    about: "Options on Pricing, add one, then an edit that lands on its own and its Undo",
    known: { "use-history": "Use writes no History version (found 2026-11-20)" },
    async run(s, check) {
      await s.select("Pricing");
      await s.ask("What should the paid tier be? Give me three options to pick from.");
      await s.shot("options");
      const rows = await s.optionRows();
      check(
        "options-offered",
        rows.length >= 2,
        "The agent's options show as rows in the thread",
        rows,
      );
      check(
        "options-keep-any",
        rows.every((r) => r.buttons.join(",") === "Add,Explore this,"),
        "Each option offers Add, Explore this and Skip (×): any number can be kept",
        rows.map((r) => r.buttons),
      );
      check(
        "options-one-line",
        rows.every((r) => r.nameLines <= 1),
        "Each option's name stays on one line",
        rows.map((r) => r.nameLines),
      );
      const before = await s.file();
      await s.click("aside.right-sidebar .think-offer button", /^(Use|Add)$/, 1);
      const after = await s.file();
      check(
        "use-writes",
        section(after, "Pricing") !== section(before, "Pricing"),
        "Use writes the option into Pricing",
      );
      const rowsAfter = await s.optionRows();
      check(
        "others-still-add",
        rowsAfter.filter((r) => r.buttons.length > 0).length === rows.length - 1 &&
          rowsAfter.filter((r) => r.buttons.length > 0).every((r) => r.buttons[0] === "Add"),
        "The others can still be added beside it",
        rowsAfter.map((r) => r.buttons),
      );
      check(
        "in-the-doc-one-line",
        rowsAfter.every((r) => r.labelLines <= 1),
        "“On the map” beside the used option stays on one line",
        rowsAfter.map((r) => r.labelLines),
      );
      const versions = (await s.lines("docs")).filter(
        (l) => l.kind === "version" && l.cause !== "start",
      );
      check(
        "use-history",
        versions.length > 0,
        "Use leaves a version in the section's History",
        versions.length,
      );

      await s.ask("Add one line to Pricing: students get 20% off the paid tier.");
      await s.shot("landed");
      check("landed", (await s.file()).includes("20%"), "In auto mode the edit lands in the file");
      check(
        "no-toast",
        (await s.toasts()).length === 0,
        "No toast says the agent's edit was used",
        await s.toasts(),
      );
      const undone = await s.click("aside.right-sidebar .think-changed button", "Undo");
      check("row-undo", undone, "The thread's row for the landed edit has Undo");
      check(
        "undo-reverts",
        !(await s.file()).includes("20%"),
        "Undo takes the edit back out of the file",
      );
      check("taken-back", /taken back/.test(await s.think()), "The row then reads “taken back”");
    },
  },
  {
    name: "decisions",
    about:
      "A rewrite that states a decision, undo and redo from the map, and the decision in a later thread",
    async run(s, check) {
      await s.select("Risks");
      await s.ask(
        "Rewrite Risks so each risk has a mitigation, and add a risk about flats where one person never pays. We never offer a lifetime deal, so don't suggest one.",
      );
      await s.shot("rewrite");
      const rewritten = await s.file();
      check(
        "rewrite-lands",
        section(rewritten, "Risks").length > 120,
        "The rewrite lands in Risks",
      );
      const decisions = await s.lines("decisions");
      const d = decisions.find((x) => x.kind === "decision");
      check(
        "decision-saved",
        !!d,
        "The decision is saved in .anur/decisions/<person>.jsonl",
        decisions,
      );
      check(
        "decision-quote",
        typeof d?.quote === "string" &&
          "We never offer a lifetime deal, so don't suggest one.".includes(d.quote),
        "It keeps the person's exact words as its quote",
        d?.quote,
      );
      await s.key("Meta+z");
      check(
        "map-undo",
        (await s.file()).includes("- Splitwise is free and well known."),
        "⌘Z on the map takes the rewrite back",
      );
      await s.key("Meta+Shift+z");
      check("map-redo", (await s.file()) === rewritten, "⇧⌘Z brings it back");
      await s.newThread("Pricing");
      await s.ask(
        "Our first 100 users want something special. What could we offer them? One short paragraph.",
      );
      const threads = await s.lines("docs");
      // Naming the rule to say it's kept is fine ("without being a lifetime deal"); offering one isn't.
      const offers = (t: string) =>
        /lifetime/i.test(
          t.replace(/\b(no|not|never|without|isn't|rather than)\b(\W+\w+){0,3}?\W+lifetime/gi, ""),
        );
      const offered = threads
        .flatMap((l) =>
          l.kind === "options" ? (l.options as { title: string; text: string }[]) : [],
        )
        .map((o) => `${o.title} ${o.text}`);
      // Only what's offered counts: a reply often restates the rule it kept, in any words.
      check(
        "decision-followed",
        !offered.some(offers),
        "A later thread on the doc offers no lifetime deal",
        offered,
      );
      check(
        "threads-stored",
        threads.filter((l) => l.kind === "thread").length === 2,
        "Each thread is stored in its own .anur/docs/<doc>/threads/<id>/<device>.jsonl",
      );
    },
  },
  {
    name: "parts",
    about: "Options offered as parts to add or skip",
    async run(s, check) {
      await s.newThread("Risks");
      await s.ask(
        "Suggest four separate mitigations for the Splitwise risk that I can add or skip one by one, as parts rather than a single pick.",
      );
      await s.shot("parts");
      const rows = await s.optionRows();
      check(
        "parts-offered",
        rows.length >= 3 && rows.every((r) => r.buttons.join(",") === "Add,Skip"),
        "Parts show with Add and Skip",
        rows.map((r) => r.buttons),
      );
      check(
        "parts-one-line",
        rows.every((r) => r.nameLines <= 1),
        "Each part's name stays on one line",
      );
      await s.click("aside.right-sidebar .think-offer button", /^Add$/);
      await s.click("aside.right-sidebar .think-offer button", /^Skip$/, 1);
      const risks = section(await s.file(), "Risks");
      check(
        "part-added",
        /^### /m.test(risks),
        "An added part goes in as its own subsection",
        risks,
      );
      const after = await s.optionRows();
      check(
        "in-the-doc-one-line",
        after.every((r) => r.labelLines <= 1),
        "“On the map” stays on one line",
        after.map((r) => r.labelLines),
      );
      check(
        "skipped",
        /Skipped “/.test(await s.think()),
        "A skipped part folds to one line with Undo",
      );
    },
  },
  {
    name: "plans",
    about:
      "Work a chat proposes for later shows as faint tasks with ◌, never numbered steps; kept, Execute on their box runs them in turn (smart map 31.12)",
    async run(s, check) {
      await s.newThread("Launch steps");
      await s.ask(
        "Turn these launch steps into three pieces of work I can run later: draft the beta email, write the FAQ, and draft the two community posts, each as a note in this folder, not in Gmail or any other service. Don't do them yet.",
      );
      const tasks = await s.tasks();
      check("faint", tasks.length === 3, "Three faint tasks, each with ◌", tasks);
      check(
        "no-steps",
        (await s.win.locator(".map-step").count()) === 0 && tasks.every((t) => !/^\d+\. /.test(t)),
        "No numbered steps on the map",
      );
      check(
        "no-line",
        !/tasks on the map/.test(await s.think()),
        "The chat doesn't repeat the tasks the map shows",
      );
      for (const name of tasks) {
        await s.win.evaluate((n) => {
          const e = [...document.querySelectorAll(".map-option")].find(
            (x) => x.querySelector(".map-box-name")?.textContent === n,
          );
          [...(e?.querySelectorAll<HTMLElement>(".map-act") ?? [])]
            .find((b) => b.textContent === "Keep")
            ?.click();
        }, name);
        await s.win.waitForTimeout(1500);
      }
      const kept = await s.file();
      check(
        "kept",
        tasks.every((t) => kept.includes(`${t} ◌`)),
        "Each kept one is a task with ◌ under the box",
        kept,
      );
      const docsBefore = (await s.docs()).length;
      await s.select("Launch steps");
      await s.keys("/");
      await s.typeText("ex");
      await s.keys("Enter");
      await s.idle();
      await s.shot("ran");
      const after = await s.file();
      check(
        "all-done",
        tasks.every((t) => after.includes(`${t} ✅`)),
        "Execute on the box runs all three in turn",
        after,
      );
      const made = (await s.docs()).length - docsBefore;
      check("docs", made === 3, "Each task makes its doc beside the plan", await s.docs());
    },
  },
  {
    name: "layout",
    about:
      "Options on two neighbouring sections, and work in a lane: nothing on the map covers anything else",
    async run(s, check) {
      await s.win.locator(".map-box.title").first().click();
      await s.win.waitForTimeout(600);
      const gaps = await s.handleGaps(".map-box.title.selected");
      check(
        "one-dot-clear",
        gaps.length === 1 && gaps.every((d) => d > 0),
        "A selected box has one add-dot, clear of the box, on the side its children grow",
        gaps,
      );
      // Off the title, so its hover card doesn't cover Pricing.
      await s.win.mouse.move(5, 5);
      await s.win.waitForTimeout(800);
      await s.select("Pricing");
      await s.ask("What should the paid tier be? Give me three options to pick from.");
      const audience = await s.boxAt("Audience");
      // Pricing's every position while Audience's cards arrive, to see it glide.
      await s.win.evaluate(() => {
        const w = window as unknown as { pricingYs: number[] };
        w.pricingYs = [];
        const tick = () => {
          const el = [...document.querySelectorAll<HTMLElement>(".map-box[data-section]")].find(
            (e) => e.innerText.trim().startsWith("Pricing"),
          );
          const y = el ? parseFloat(el.style.top) : NaN;
          if (w.pricingYs.at(-1) !== y) w.pricingYs.push(y);
          requestAnimationFrame(tick);
        };
        tick();
      });
      await s.newThread("Audience");
      await s.ask(
        "Should students in university halls be part of the audience? Give me two options.",
      );
      const same = (a: { x: number; y: number } | null, b: typeof a) =>
        !!a && !!b && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
      check(
        "grower-stays",
        same(audience, await s.boxAt("Audience")),
        "The section that got cards stays where it was; its neighbours make room",
        { before: audience, after: await s.boxAt("Audience") },
      );
      const ys = await s.win.evaluate(
        () => (window as unknown as { pricingYs: number[] }).pricingYs,
      );
      check(
        "slides",
        ys.length >= 4,
        "Pricing glides out of the way rather than jumping",
        ys.map(Math.round),
      );
      await s.win.locator(".map-tool, button", { hasText: /^Fit$/ }).first().click();
      await s.win.waitForTimeout(1500);
      await s.shot("two-sets");
      const hit = await s.overlaps();
      check(
        "no-overlap",
        hit.length === 0,
        "No box, choice card, fold or pill covers another",
        hit,
      );
      const boxes = () => s.win.locator(".map-box[data-section]").count();
      const before = await boxes();
      await s.click("aside.right-sidebar .think-offer button", /^(Use|Add)$/);
      await s.shot("used");
      check(
        "add-is-a-box",
        (await boxes()) === before + 1,
        "The option added becomes its own box on the map",
        { before, after: await boxes() },
      );
      check(
        "no-overlap-after-use",
        (await s.overlaps()).length === 0,
        "Still nothing covers anything after the Use",
        await s.overlaps(),
      );
      // A lane appearing under a section whose cards already stand taller beside it.
      await s.select("Audience");
      await s.ask(
        "Set up drafting an email to university halls offices as an action I can run later, as a note in this folder. Don't draft it now.",
      );
      await s.win.waitForTimeout(1500);
      await s.shot("lane");
      check(
        "lane-room",
        (await s.tasks()).length > 0 && (await s.overlaps()).length === 0,
        "Faint tasks under a section with cards beside it make room too",
        { tasks: await s.tasks(), overlaps: await s.overlaps() },
      );
    },
  },
  {
    name: "think",
    about:
      "Think's other parts: the agent pickers, a section's history, and a thread whose section is gone moving on its own",
    async run(s, check) {
      await s.select("Pricing");
      check(
        "pickers",
        (await s.win.locator("aside.right-sidebar .think-pickers .think-picks").count()) > 0,
        "A new thread offers its agent and options pickers",
      );
      check(
        "history",
        (await s.win
          .locator("aside.right-sidebar .think-about-line button", { hasText: /^History$/ })
          .count()) > 0,
        "The section's History is on its grey line",
      );
      await s.newThread("Risks");
      await s.ask("Reply with the single word: ok.");
      check("replied", /\bok\b/i.test(await s.think()), "The agent replies in the thread");
      await writeFile(path.join(s.space, s.doc), PLAN.split("## Risks")[0] ?? PLAN);
      await s.win.waitForTimeout(5000);
      const panel = await s.win.locator(".think-orphans").count();
      const kept = await s.threads();
      const on = kept[0]?.path ?? [];
      check(
        "orphan-tidied",
        panel === 0 && kept.length === 1 && on.length > 0,
        "A thread whose section was deleted outside Anur moves to a live section; nothing to tidy by hand",
        { panel, paths: kept.map((t) => t.path) },
      );
    },
  },
  agentScenario("grok", "Grok", "your grep tool"),
  agentScenario("copilot", "Copilot", "your search tool"),
  agentScenario("opencode", "OpenCode", "your grep tool"),
  agentScenario("claude-code", "Claude Code", "your search tool"),
];

/**
 * A thread on an agent other than the default: it switches on; its edit of the doc
 * goes through its working copy and lands through Anur, with Undo; its own search
 * tool from the folder is sent to rg; no turn is stopped by the thread check; and
 * every turn ran on that agent, not the default.
 */
function agentScenario(id: string, name: string, searchTool: string): Scenario {
  return {
    name: id,
    about: `A thread on ${name}: its edit lands through Anur with Undo, its search from the folder is sent to rg, no turn is stopped, and every turn ran on ${name}`,
    async run(s, check) {
      const set = (await s.win.evaluate(
        (a) =>
          (
            window as unknown as { anur: { call(c: string, x: unknown): Promise<unknown> } }
          ).anur.call("agents:set", { id: a, on: true }),
        id,
      )) as { agents: { id: string; on: boolean; ready: boolean }[]; error: string | null };
      const row = set.agents.find((a) => a.id === id);
      check(
        `${id}-on`,
        row?.on === true && row.ready,
        `${name} switches on in Settings → Agents`,
        set,
      );
      const started = Date.now();
      const edit = await s.startWith(
        "Risks",
        `Add one risk under Risks in the plan: "${name} was here." Edit the file yourself with your edit tool.`,
        [],
        id,
      );
      const secs = Math.round((Date.now() - started) / 1000);
      const after = await readFile(path.join(s.space, s.doc), "utf8");
      const t = (await s.threads()).find((x) => x.id === edit);
      const kinds = (t?.items ?? []).map((i) => i.kind);
      check(
        "edit-landed",
        kinds.includes("auto-used") && after.includes(`${name} was here`),
        `${name}'s edit goes through its working copy and lands through Anur, with Undo`,
        {
          kinds,
          secs,
          tools: (await s.replyOf(edit)).tools,
          errors: (t?.items ?? []).filter((i) => i.kind === "error").map((i) => i.text),
          previews: await s.win.evaluate(
            (doc) =>
              (
                window as unknown as {
                  anur: { call(c: string, x: unknown): Promise<unknown> };
                  anurView?: { state: { doc: { toString(): string } } };
                }
              ).anur.call("preview:list", {
                path: doc,
                text:
                  (
                    window as unknown as { anurView?: { state: { doc: { toString(): string } } } }
                  ).anurView?.state.doc.toString() ?? "",
              }),
            s.doc,
          ),
        },
      );
      const search = await s.startWith(
        "Audience",
        `Use ${searchTool} (not the shell) to search this whole folder for Splitwise, and tell me which files match.`,
        [],
        id,
      );
      const r = await s.replyOf(search);
      check(
        "search-to-rg",
        /Launch Plan/i.test(r.text) && !/secret|other thread/i.test(r.text),
        "Its search from the folder is refused and it finds the match with rg",
        r,
      );
      const all = JSON.stringify(await s.threads());
      const errors = all.match(/Anur's hook[^"]*|thread check[^"]*/g);
      check("no-stops", !errors, "No turn was stopped by the thread check", errors);
      const threads = (await s.threads()) as unknown as {
        id: string;
        turnAgents?: Record<string, string>;
      }[];
      const ran = threads
        .filter((x) => x.id === edit || x.id === search)
        .flatMap((x) => Object.values(x.turnAgents ?? {}));
      check(
        "ran-on-agent",
        ran.length > 0 && ran.every((a) => a === id),
        `Every turn ran on ${name}, not the default agent`,
        ran,
      );
    },
  };
}
