/**
 * The first minute (30.51, 30.52, 30.54): the question, the tips, Open
 * Recent, and the welcome for someone with no agent.
 */
import type { Session } from "./app.ts";
import type { Check, Scenario } from "./scenarios.ts";

const NOTES = {
  "Research/Interviews.md":
    "# Interviews\n\n## Product managers\n\nFive of five chase status every week. Three have a budget for tools.\n\n## Builders\n\nThey feel it sharply, but only before a risky change.\n\n## Founders\n\nThey do both jobs, with less to spend.\n",
  "Strategy/Positioning.md":
    "# Positioning\n\n## Audiences\n\nThree so far: product managers, builders and founders. We haven't picked which is first.\n\n## Price\n\n$20 a month passes without sign-off.\n",
};

/** A prompt as someone really pastes one: long, and no good as a name. */
const BRIEF = `We're a small team with about six months of money and a prototype that people like when we show it, but we keep going round in circles on focus.

Last month we talked to product managers, builders and a few founders. Everyone was polite, some were excited, and it's hard to tell who would really pay. Product managers seemed to have the most regular pain. Builders had the sharpest stories. Founders got it fastest but have the least to spend.

Please read my notes and map out who we build for first. Give me the real options to pick from, with what each one costs us, so I can choose.`;

/** The tip on screen: what it says, what it rings, and whether it's clear of it. */
const tipNow = (s: Session, named: string | null) =>
  s.win.evaluate((sel) => {
    const q = (x: string) => document.querySelector<HTMLElement>(x);
    const b = q(".tour-bubble")?.getBoundingClientRect();
    const ring = q(".tour-ring")?.getBoundingClientRect();
    if (!b || !ring) return null;
    const on = (el: Element) => {
      const all = el.getBoundingClientRect();
      const f = el.closest(".map, .right-sidebar")?.getBoundingClientRect();
      // The part of it in sight, where a small window cuts it off.
      const r = {
        left: Math.max(all.left, f?.left ?? all.left),
        top: Math.max(all.top, f?.top ?? all.top),
        right: Math.min(all.right, f?.right ?? all.right),
        bottom: Math.min(all.bottom, f?.bottom ?? all.bottom),
      };
      const near = (a: number, b: number) => a - b > -1.5 && a - b < 5.5;
      return (
        near(r.left, ring.left) &&
        near(r.top, ring.top) &&
        near(ring.right, r.right) &&
        near(ring.bottom, r.bottom)
      );
    };
    return {
      title: q(".tour-bubble h4")?.innerText ?? "",
      pointsRight: sel ? [...document.querySelectorAll(sel)].some(on) : true,
      clear:
        b.right <= ring.left + 4 ||
        ring.right - 4 <= b.left ||
        b.bottom <= ring.top + 4 ||
        ring.bottom - 4 <= b.top,
      inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1,
    };
  }, named);

const good = (t: Awaited<ReturnType<typeof tipNow>>, title: string) =>
  !!t && t.title === title && t.pointsRight && t.clear && t.inside;

const OPTION = ".map-option:not(.not-picked):not(.edit):not(.map-step)";
/** An option on the map, or the thread it hangs off when the map can't show one. */
const PICK = `${OPTION}, .map-thread`;
/** The thread's one line naming the options it put on the map (31.1). */
const LINE = "aside.right-sidebar .think-offers-line";
const COMPOSER = ".right-sidebar .think-composer";
const SWITCH = '.segmented[aria-label="View"]';

/** Each tip at the usual size, the smallest window and in dark. */
async function tipEverywhere(s: Session, named: string | null, shot: string) {
  const out = [];
  await s.size(1440, 849);
  await s.win.waitForTimeout(700);
  out.push(await tipNow(s, named));
  await s.shot(shot);
  await s.size(900, 600);
  // As the person would in a window made small: Fit.
  await s.click(".map button", /^Fit$/);
  await s.win.mouse.move(450, 8);
  await s.win.waitForTimeout(1200);
  out.push(await tipNow(s, named));
  await s.shot(`${shot}-small`);
  await s.colours("dark");
  out.push(await tipNow(s, named));
  await s.shot(`${shot}-small-dark`);
  await s.colours("light");
  await s.size(1440, 849);
  await s.win.waitForTimeout(700);
  return out;
}

/** Settings → Show the tour, from the Page: the map comes back with a tip on it. */
async function tourAgain(s: Session, check: Check) {
  // Help's item needs the window in front, which an eval's needn't be.
  await s.click('[aria-label="Settings"]', /^/);
  await s.click(".settings-button", "Show the tour");
  await s.win.waitForTimeout(1500);
  const again = await tipNow(s, null);
  await s.shot("tour-again");
  check(
    "tour-again",
    !!again &&
      ["Pick what fits", "Start from a box"].includes(again.title) &&
      again.clear &&
      again.inside,
    "The tour shown again starts on the map, pointing at an option or a box",
    again,
  );
}

export const FIRST_MINUTE_SCENARIOS: readonly Scenario[] = [
  {
    name: "first-minute",
    about:
      "Someone new to Anur: the welcome, a real answer as options on a map, the three tips, each on what it names, and Open Recent",
    folder: {
      files: NOTES,
      open: "Research/Interviews.md",
      firstOpen: true,
      env: { ANUR_CHECK_TOUR: "1" },
    },
    async run(s, check) {
      await s.size(1440, 849);
      const first = await s.win.evaluate(() => {
        const q = (x: string) => document.querySelector<HTMLElement>(x);
        return {
          heading: q(".first-question h1")?.innerText ?? "",
          focused: document.activeElement === q(".first-question textarea"),
          panel: q("aside.right-sidebar")?.checkVisibility() ?? false,
          starters: document.querySelectorAll(".first-question-starters button").length,
          chat: q(".first-question-chat")?.innerText ?? "",
          tip: !!q(".tour-bubble"),
          tabs: document.querySelectorAll(".tab-title").length,
        };
      });
      await s.shot("question");
      check(
        "question-first",
        first.heading === "What's on your mind?" &&
          first.focused &&
          !first.panel &&
          first.starters === 4 &&
          first.chat.includes("/anur map") &&
          !first.tip &&
          first.tabs === 0,
        "Someone new starts on What's on your mind, ready to type, with nothing beside it",
        first,
      );
      await s.size(900, 600);
      await s.colours("dark");
      await s.shot("question-small-dark");
      await s.colours("light");
      await s.size(1440, 849);
      await s.click(".first-question-starters button", "Plan something");
      const filled = await s.win.evaluate(
        () => document.querySelector<HTMLTextAreaElement>(".first-question textarea")?.value ?? "",
      );
      check(
        "starter-fills",
        filled === "Help me plan ",
        "A starter begins the sentence without sending",
        filled,
      );

      // The agent's own mode and model, pickable before the first question, as in a side chat.
      for (let i = 0; i < 30; i++) {
        const ready = await s.win.evaluate(
          () => !!document.querySelector('.first-question-picks select[aria-label="Mode"]'),
        );
        if (ready) break;
        await s.win.waitForTimeout(1000);
      }
      const picks = await s.win.evaluate(() =>
        [...document.querySelectorAll<HTMLSelectElement>(".first-question-picks select")].map(
          (x) => ({ menu: x.getAttribute("aria-label"), choices: x.options.length }),
        ),
      );
      check(
        "question-picks",
        picks.some((p) => p.menu === "Mode" && p.choices > 1) &&
          picks.some((p) => p.menu === "Model" && p.choices > 1),
        "The first question offers the agent's modes and models to pick, not just names the current one",
        picks,
      );
      check(
        "question-effort",
        picks.some((p) => p.menu === "Effort" && p.choices > 1),
        "The first question offers the model's effort levels, as Claude Code's own /model does",
        picks,
      );
      // A model picked before any session brings its own choices (Kiro shows effort only then).
      const withModel = await s.win.evaluate(async () => {
        type O = { id: string; current: string; choices: { value: string }[] };
        const a = (window as unknown as { anur: { call(c: string, x: unknown): Promise<unknown> } })
          .anur;
        const now = ((await a.call("agent:options", { agent: "claude-code" })) as { options: O[] })
          .options;
        const model = now.find((o) => o.id === "model");
        const other = model?.choices.find((c) => c.value !== model.current)?.value ?? null;
        if (!other) return { other, got: null };
        const r = (await a.call("agent:options-with", {
          agent: "claude-code",
          picks: [{ id: "model", value: other }],
        })) as { options: O[] };
        return { other, got: r.options.map((o) => [o.id, o.current]) };
      });
      check(
        "question-model-choices",
        !!withModel.other &&
          !!withModel.got?.some(([id, cur]) => id === "model" && cur === withModel.other),
        "A model picked on the first question has its own choices read, with that model set",
        withModel,
      );

      // A new map starts in Auto before anything is picked, and a pick is kept for the next one.
      const modeSelect = s.win.locator('.first-question-picks select[aria-label="Mode"]');
      const startsIn = await modeSelect.inputValue();
      await modeSelect.selectOption("plan");
      const keptMode = await s.win.evaluate(
        () =>
          (
            JSON.parse(localStorage.getItem("anur.agentPicks") ?? "{}") as Record<
              string,
              Record<string, string>
            >
          )["claude-code"]?.mode ?? null,
      );
      await modeSelect.selectOption("auto");
      check(
        "question-mode-kept",
        startsIn === "auto" && keptMode === "plan",
        "A new map starts in Auto until a mode is picked, and keeps the last mode picked for the next",
        { startsIn, keptMode },
      );

      const box = s.win.locator(".first-question textarea");
      await box.fill(BRIEF);
      await box.press("Enter");
      await s.win.waitForTimeout(5000);
      await s.shot("working");
      const working = await s.win.evaluate(() => ({
        map: document.querySelector<HTMLElement>(".map-box.title")?.innerText ?? "",
        panel:
          document.querySelector<HTMLElement>("aside.right-sidebar .think-chat")?.innerText ?? "",
      }));
      check(
        "question-becomes-map",
        working.map.startsWith("New map") && working.panel.includes("who we build for first"),
        "A long prompt is a map at once, unnamed until the agent names it, its thread open beside it",
        working,
      );
      const duringAnswer = await tipNow(s, null);
      check("tip-waits", !duringAnswer, "No tip while the answer is still coming", duringAnswer);
      let calm = 0;
      for (let i = 0; i < 75 && calm < 2; i++) {
        await s.win.waitForTimeout(4000);
        const busy = await s.win.evaluate(async () => {
          const w = window as unknown as {
            anurView?: { state: { doc: { toString(): string } } };
            anur: { call(c: string, a: unknown): Promise<{ threads: { busy: boolean }[] }> };
          };
          const r = await w.anur.call("thread:list", {
            // Whichever it's called by now.
            path: `${document.querySelector(".tab-title")?.textContent ?? ""}.md`,
            text: w.anurView?.state.doc.toString() ?? "",
          });
          return r.threads.some((t) => t.busy);
        });
        calm = busy ? 0 : calm + 1;
      }
      await s.win.waitForTimeout(5000);
      const answered = await s.win.evaluate((sel) => document.querySelectorAll(sel).length, OPTION);
      await s.shot("answered");
      check(
        "answer-is-options",
        answered >= 2,
        "A real answer to the question hangs options on the map",
        answered,
      );
      const made = await s.docs();
      const named = await s.win.evaluate(() => {
        const text = (q: string) => document.querySelector<HTMLElement>(q)?.innerText.trim() ?? "";
        return {
          tab: text(".tab-title"),
          box: text(".map-box.title .map-box-name"),
          view: document.querySelector(".map") ? "map" : "page",
          thread: text("aside.right-sidebar .think-title"),
          chat: text("aside.right-sidebar .think-chat").includes("who we build for first"),
          options: document.querySelectorAll(
            ".map-option:not(.not-picked):not(.edit):not(.map-step)",
          ).length,
          line: !!document.querySelector("aside.right-sidebar .think-offers-line"),
        };
      });
      check(
        "named-by-agent",
        named.tab !== "New map" &&
          named.tab.length > 2 &&
          named.tab.split(" ").length <= 7 &&
          !named.tab.startsWith("We're a small team") &&
          named.box === named.tab &&
          made.includes(`${named.tab}.md`) &&
          !made.includes("New map.md"),
        "However long the prompt, the agent's short name is the map's, the file's and the tab's",
        { named, made },
      );
      check(
        "renamed-in-place",
        named.view === "map" && named.chat && named.options >= 2 && named.line,
        "Named, it's still on the map, its options faint on it and its thread open beside it",
        named,
      );

      const one = await tipEverywhere(s, PICK, "tip-1");
      check(
        "tip-pick",
        one.every((t) => good(t, "Pick what fits")),
        "Pick what fits is on an option and clear of it: usual, smallest and dark",
        one,
      );
      // Keep on a faint option, as a person uses one now (31.1): hover it, press Keep.
      const kept = await s.win.evaluate(
        (sel) =>
          document.querySelector(sel)?.querySelector(".map-box-name")?.textContent.trim() ?? "",
        OPTION,
      );
      await s.win.locator(OPTION).first().hover();
      await s.win.waitForTimeout(400);
      // Only the hovered option shows its buttons.
      await s.win
        .locator(".map-acts button:visible", { hasText: /^Keep$/ })
        .first()
        .click();
      await s.win.waitForTimeout(2500);
      await s.win.mouse.move(700, 8);
      await s.win.waitForTimeout(1500);
      const two = await tipEverywhere(s, COMPOSER, "tip-2");
      check(
        "tip-ask",
        two.every((t) => good(t, "Ask the next question here")),
        "Keeping an option brings Ask the next question, on the box you type in",
        two,
      );
      const said = (sel: string) =>
        s.win.evaluate(
          ([line, side]) => ({
            line: document.querySelector<HTMLElement>(line)?.innerText ?? "",
            ticked: [...document.querySelectorAll<HTMLElement>(`${line} .kept`)].map((e) =>
              e.innerText.trim(),
            ),
            words: document.querySelector<HTMLElement>(side)?.innerText ?? "",
          }),
          [LINE, sel] as const,
        );
      const onMap = await said("aside.right-sidebar");
      check(
        "used-says-map",
        !!kept &&
          /on the map/.test(onMap.line) &&
          onMap.ticked.some((t) => t.includes(kept)) &&
          !/In the doc|its own section|under this section/.test(onMap.words),
        "On the map, the thread's line ticks the kept option, in boxes rather than sections",
        { kept, ...onMap },
      );
      const decided = await s.win.evaluate(
        () =>
          // A decision would be named on the box's grey line, or kept in the chat.
          [...document.querySelectorAll(".think-about-line button")].filter((b) =>
            /decision/.test(b.textContent),
          ).length + document.querySelectorAll(".think-finding.kept").length,
      );
      check("pick-no-decision", decided === 0, "Using an option decides nothing", decided);
      await s.click(".tour-next", "Next");
      const three = await tipEverywhere(s, SWITCH, "tip-3");
      check(
        "tip-files",
        three.every((t) => good(t, "Read it as a page")),
        "Read it as a page is on Map and Page",
        three,
      );
      await s.click('[role="radio"]', /^Page$/);
      const onPage = await said("aside.right-sidebar");
      const page = await s.win.evaluate(
        () => document.querySelector<HTMLElement>(".cm-content")?.innerText ?? "",
      );
      check(
        "used-says-page",
        !!kept && onPage.ticked.some((t) => t.includes(kept)) && page.includes(kept),
        "On the page the same option is still ticked, and is in the page's text",
        { kept, ticked: onPage.ticked, page },
      );
      const live = await s.win.evaluate(
        () => !document.querySelector(".map") && !!document.querySelector(".tour-bubble"),
      );
      check("tips-block-nothing", live, "What a tip points at still works under it", live);
      await s.click(".tour-next", "Done");
      check("tips-end", (await s.win.locator(".tour-bubble").count()) === 0, "Done ends the tips");
      await tourAgain(s, check);
      const recent = await s.menuBar(["File", "Open Recent"]);
      check(
        "open-recent",
        recent[0] === "space",
        "File → Open Recent lists this space first",
        recent,
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
  {
    name: "first-minute-no-agent",
    about: "Someone new with no agent: the welcome asks to connect one, and nothing else",
    folder: {
      files: {},
      open: "",
      firstOpen: true,
      env: { ANUR_CLAUDE: "/nowhere/claude", ANUR_KIRO_CLI: "/nowhere/kiro" },
    },
    async run(s, check) {
      const said = await s.win.evaluate(
        () => document.querySelector<HTMLElement>(".first-question")?.innerText ?? "",
      );
      await s.shot("no-agent");
      check(
        "no-agent",
        /What's on your mind\?/.test(said) &&
          /Connect an agent/.test(said) &&
          !/example|notes|\/anur map/i.test(said),
        "With no agent, in an empty space, the welcome asks to connect one",
        said,
      );
      check("no-errors", s.errors.length === 0, "No errors in the window", s.errors);
    },
  },
];
