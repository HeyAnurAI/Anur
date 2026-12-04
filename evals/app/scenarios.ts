/**
 * The app eval's scenarios: a person working on a map with the agent, in the
 * built app. Each starts on a fresh copy of PLAN and records named checks; a
 * check states what should hold, so a failure says what broke. Found in a QA
 * pass on 2026-11-20 (Anur PRs 338, 339); `known` marks one not fixed yet.
 */
import { writeFile } from "node:fs/promises";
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
      check("task-slash", task.join() === "Check,Execute", "/ on a task: Check and Execute", task);
      const taskMenu = await s.pickInMenu(".map-box", "Email Arjun", "");
      check(
        "task-menu",
        taskMenu.slice(0, 2).join() === "Check,Execute" && !taskMenu.includes("Deeper"),
        "Right-click on a task offers the same two, no Deeper",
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
      "/plan on a box offers its tasks faint, each with ◌, and runs none; Keep writes one with ◌, and ⌘Z takes the Keep back whole (smart map 31.7; found 2026-12-04)",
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
      const tasks = await s.win.evaluate(() =>
        [...document.querySelectorAll(".map-option")]
          .filter((e) => e.querySelector(".map-mark.status"))
          .map((e) => e.querySelector(".map-box-name")?.textContent ?? ""),
      );
      check("tasks", tasks.length >= 3, "At least three faint tasks, each with ◌", tasks);
      check("none-run", (await s.file()) === before, "Planning runs nothing and edits nothing");
      const first = tasks[0] ?? "";
      await s.win.evaluate((name) => {
        const e = [...document.querySelectorAll(".map-option")].find(
          (x) => x.querySelector(".map-box-name")?.textContent === name,
        );
        [...(e?.querySelectorAll<HTMLElement>(".map-act") ?? [])]
          .find((b) => b.textContent === "Keep")
          ?.click();
      }, first);
      await s.win.waitForTimeout(2500);
      check(
        "kept-as-task",
        (await s.file()).includes(`${first} ◌`),
        "Keep writes the task as a heading with ◌",
        first,
      );
      await s.keys("Meta+z");
      await s.win.waitForTimeout(1500);
      check("undo-whole", (await s.file()) === before, "⌘Z takes the Keep back, text and all");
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
    about: "Three planned steps run by Execute on their box, then a skipped one stays off the run",
    async run(s, check) {
      await s.newThread("Launch steps");
      await s.ask(
        "Turn these launch steps into three actions I can run: draft the beta email, write the FAQ, and draft the two community posts, each as a note in this folder, not in Gmail or any other service. Don't do them yet.",
      );
      const planned = await s.steps();
      check(
        "planned",
        planned.length === 3 && planned.every((p, i) => p.startsWith(`${String(i + 1)}. `)),
        "Three numbered steps show under the box",
        planned,
      );
      const docsBefore = (await s.docs()).length;
      await s.press("Launch steps", "Execute");
      await s.shot("running");
      const running = await s.win.evaluate(() =>
        [...document.querySelectorAll(".map-step .map-action-waits")].map((e) => e.textContent),
      );
      check("next", running.length === 2, "The two after the first say Next", running);
      await s.idle();
      await s.shot("ran");
      check(
        "all-done",
        (await s.steps()).filter((p) => p.endsWith("· done")).length === 3,
        "Execute on the box runs all three in turn",
        await s.steps(),
      );
      const made = (await s.docs()).length - docsBefore;
      check("docs", made === 3, "Each step makes its doc beside the plan", await s.docs());
      // How a ran step and its box look hovered.
      await s.win.mouse.move(5, 5);
      await s.win.locator(".map-step").first().hover();
      await s.win.waitForTimeout(1200);
      await s.shot("hover-step");
      // Its line's two kinds of link: the note it made, and its chat.
      const note = await s.win.evaluate(
        () =>
          document.querySelector(".map-peek-run .link.made")?.textContent.replace("↗", "").trim() ??
          "",
      );
      await s.win.locator(".map-peek-run .link.made").first().click();
      await s.win.waitForTimeout(1500);
      const tabs = await s.win.evaluate(() =>
        [...document.querySelectorAll(".tab-title")].map((e) => e.textContent.trim()),
      );
      check("opens-made", tabs.includes(note), "The note's link opens that note", { note, tabs });
      // The note may open in the plan's own tab: open the plan again.
      await s.win.evaluate(() => {
        window.dispatchEvent(
          new CustomEvent("anur:open-path", { detail: { path: "Launch Plan.md" } }),
        );
      });
      await s.win.waitForTimeout(2000);
      await s.win.mouse.move(5, 5);
      await s.win.locator(".map-step").first().hover();
      await s.win.waitForTimeout(1200);
      await s.win.locator(".map-peek-run .link").first().click();
      await s.win.waitForTimeout(1500);
      const title = await s.win.evaluate(
        () => document.querySelector("aside.right-sidebar .think-title")?.textContent ?? "",
      );
      check("opens-chat", /^Execute/.test(title), "Its first words open its chat", title);
      await s.win.mouse.move(5, 5);
      await s.win.locator(".map-box", { hasText: "Launch steps" }).first().hover();
      await s.win.waitForTimeout(1200);
      await s.shot("hover-box");
      check(
        "status-done",
        (await s.win.locator(".map-box.is-done", { hasText: "Launch steps" }).count()) > 0,
        "The box's own status turns Done once its steps are done",
      );
      await s.newThread("Launch steps");
      await s.ask(
        "Plan two more actions here: a launch-day checklist note and a thank-you email draft for beta flats, each as a note in this folder, not in Gmail or any other service. Don't do them yet.",
      );
      const skipped = await s.press("thank-you", "Skip");
      check("skip", skipped, "A step can be skipped from the map");
      const builds = (await s.threads()).filter((t) => t.purpose === "build").length;
      await s.press("Launch steps", "Execute");
      await s.idle();
      await s.shot("built");
      const after = (await s.threads()).filter((t) => t.purpose === "build");
      check(
        "only-kept",
        after.length === builds + 1,
        "Execute runs only the step left, no free-form Build",
        after.map((t) => t.title),
      );
      check(
        "quiet",
        (await s.steps()).every((p) => p.endsWith("· done")) &&
          !(await s.steps()).some((p) => /thank/i.test(p)),
        "Every step left is done; the skipped one is off the map",
        await s.steps(),
      );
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
        (await s.steps()).length > 0 && (await s.overlaps()).length === 0,
        "Steps under a section with cards beside it make room too",
        { steps: await s.steps(), overlaps: await s.overlaps() },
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
        (await s.win.locator("aside.right-sidebar .think-option").count()) > 0,
        "A new thread offers its agent and options pickers",
      );
      check(
        "history",
        (await s.win.locator("aside.right-sidebar .think-history").count()) > 0,
        "The section's History shows under it",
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
];
