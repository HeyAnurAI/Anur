/**
 * Harder plans, run end to end as a person would (38.x): every case on one plan, a lane
 * that gets stuck, a half-done plan run again, and a second Execute while one runs.
 * Each task only writes a file in its folder.
 */
import { stat } from "node:fs/promises";
import path from "node:path";
import type { Session } from "./app.ts";
import type { Scenario } from "./scenarios.ts";

const body = (s: Session, f: string) =>
  s.file(f).then(
    (t) => t.replace(/^---\n[\s\S]*?\n---\n/, "").trim(),
    () => "",
  );
const exists = async (s: Session, f: string) => (await body(s, f)) !== "";
/** When a file was written, or null. */
const writtenAt = (s: Session, f: string) =>
  stat(path.join(s.space, f)).then(
    (x) => x.mtimeMs,
    () => null,
  );
/** Boxes on the map with a chat working on them. */
const working = (s: Session) =>
  s.win.evaluate(() =>
    [...document.querySelectorAll(".map-box")]
      .filter((b) => b.querySelector('.map-option-spin[aria-label="Working"]'))
      .map((b) => b.textContent.trim()),
  );
const execute = async (s: Session, box: string) => {
  await s.select(box);
  await s.keys("/");
  await s.typeText("ex");
  await s.keys("Enter");
};
const mark = (doc: string, task: string) =>
  new RegExp(`#+ ${task} (✅|◐|⛔|❌|◌|✋ ◌|✋ ✅)`).exec(doc)?.[1] ?? "";

const EVERYTHING = `# Alpha launch

## Launch day

### Write the brief ✅

Write Brief.md in this folder: three lines on what Anur is.

#### Write the one-liner ◌

Write OneLiner.md in this folder: one line, from Brief.md.

### Old press plan ❌

#### Write the press release ◌

Write PressRelease.md in this folder: a press release.

### Make the assets ⇉

#### Copy

##### Write the headline ◌

Write Headline.md in this folder: a launch headline under ten words, from OneLiner.md.

##### Write the subhead ◌

Write Subhead.md in this folder: one sentence under the headline in Headline.md.

#### Visuals

##### Write the cover text ◌

Write Cover.md in this folder: the words for a cover image, under eight words.

#### Social ⇉

##### Write the X post ◌

Write XPost.md in this folder: a post under 280 characters announcing the alpha. Write the file only; post nothing.

##### Write the LinkedIn post ◌

Write LinkedIn.md in this folder: three short lines announcing the alpha, not repeating XPost.md. Write the file only; post nothing.

#### Write the FAQ ✋ ◌

Write FAQ.md in this folder: three questions an alpha tester would ask, each with a one-line answer.

#### Write a quote per tester ◌

One task per tester in Testers.md, only the ones marked yes: each writes Quote-<Name>.md in this folder, one line the tester might say about Anur.

### Write the launch letter ◌

Write Letter.md in this folder: a short letter to the testers from Headline.md, Subhead.md, Cover.md and FAQ.md. Write the file only; send nothing.
`;

const TWO = `# Two

## Alpha box

### Write A1 ◌

Write A1.md in this folder: the word one, alone.

### Write A2 ◌

Write A2.md in this folder: the word two, alone.

## Beta box

### Write B1 ◌

Write B1.md in this folder: the word three, alone.

### Write B2 ◌

Write B2.md in this folder: the word four, alone.
`;

export const PLAN_SCENARIOS: readonly Scenario[] = [
  {
    name: "plan-everything",
    about:
      "One plan with every case: a done task's child runs, a cancelled branch doesn't, five lanes run three at a time, Ask me in a lane holds only that lane, Together inside a lane runs in order, For each in a lane, and the last step waits for all",
    folder: {
      open: "Launch day.md",
      files: {
        "Launch day.md": EVERYTHING,
        "Brief.md":
          "Anur is a desktop app where a doc and its mind map are one.\nAgents work on the map's tasks beside you.\nThe alpha is for small teams who plan in docs.\n",
        "Testers.md": "# Testers\n\n- Mira (yes)\n- Teo (yes)\n- Sam (no)\n",
      },
    },
    async run(s, check) {
      await execute(s, "Launch day");
      let most = 0;
      let shown = { amber: false, tip: "" };
      let clearedAfterGo = false;
      let othersWhileAsking = false;
      let wentOn = false;
      let heldBeforeGo = false;
      let linkedInEarly = false;
      let letterEarly = false;
      const seen: string[][] = [];
      for (let n = 0; n < 360; n++) {
        const doc = await s.file();
        if (mark(doc, "Write the launch letter") === "✅") break;
        const now = await working(s);
        if (now.length) seen.push(now);
        most = Math.max(most, now.length);
        if (/Write the LinkedIn post ◐/.test(doc) && mark(doc, "Write the X post") !== "✅")
          linkedInEarly = true;
        const lastOfLanes = [
          "Write the subhead",
          "Write the cover text",
          "Write the LinkedIn post",
          "Write the FAQ",
          "Write Mira's quote",
          "Write Teo's quote",
        ];
        if (
          /Write the launch letter ◐/.test(doc) &&
          lastOfLanes.some((t) => !/✅/.test(mark(doc, t)))
        )
          letterEarly = true;
        // The step waiting for Go, as the map shows it: amber, its ✋ saying so.
        const faq = s.win.locator(".map-box.waits-go", { hasText: "Write the FAQ" }).first();
        const asking = await faq.count();
        if (asking && !shown.amber)
          shown = await s.win.evaluate(() => {
            const box = [...document.querySelectorAll(".map-box.waits-go")].find((b) =>
              b.textContent.includes("Write the FAQ"),
            );
            const st = box ? getComputedStyle(box) : null;
            // Its outline drawn in the in-progress amber, not only the class set.
            const amber =
              !!st &&
              st.getPropertyValue("--status").trim() !== "" &&
              st.getPropertyValue("--status").trim() ===
                st.getPropertyValue("--mark-progress").trim() &&
              st.boxShadow !== "none";
            return {
              amber,
              tip: box?.querySelector(".map-run-sign")?.getAttribute("data-tip") ?? "",
            };
          });
        if (wentOn && !asking && !clearedAfterGo) clearedAfterGo = true;
        if (asking && !wentOn) {
          if (now.some((t) => !/FAQ/.test(t))) othersWhileAsking = true;
          // Let the other lanes go on a while, then Go.
          if (n > 20 || mark(doc, "Write the subhead") === "✅") {
            await s.shot("asking");
            heldBeforeGo = !(await exists(s, "FAQ.md")) && mark(doc, "Write the FAQ") === "✋ ◌";
            // Go from its hover card.
            await s.keys("Escape");
            await s.win.mouse.move(5, 5);
            await faq.hover();
            // The card opens a moment after the pointer rests.
            for (let w = 0; w < 10 && !(await s.win.locator(".map-peek-go").count()); w++)
              await s.win.waitForTimeout(300);
            await s.shot("go-card");
            wentOn = await s.click(".map-peek-go .map-peek-act", /^Go$/);
          }
        }
        await s.win.waitForTimeout(2000);
      }
      await s.shot("end");
      const doc = await s.file();
      check(
        "done-child",
        (await exists(s, "OneLiner.md")) && mark(doc, "Write the one-liner") === "✅",
        "A done task's own task still runs",
        mark(doc, "Write the one-liner"),
      );
      check(
        "cancelled-branch",
        !(await exists(s, "PressRelease.md")) &&
          /### Old press plan ❌/.test(doc) &&
          mark(doc, "Write the launch letter") === "✅",
        "A cancelled box's tasks never run",
        doc.match(/### Old press plan.*\n/)?.[0],
      );
      check("cap", most <= 3 && most >= 2, "Lanes run at once, never more than three", {
        most,
        seen: seen.slice(0, 20),
      });
      check(
        "ask-holds-lane",
        wentOn && heldBeforeGo && othersWhileAsking,
        "Ask me in a lane stops that lane only, before it runs; the others run while it waits",
        { wentOn, heldBeforeGo, othersWhileAsking },
      );
      check(
        "waits-for-go",
        shown.amber && shown.tip === "Waits for Go" && clearedAfterGo,
        "The step waiting for Go is amber on the map, its ✋ saying Waits for Go, until Go from its card",
        { ...shown, clearedAfterGo },
      );
      check(
        "inner-in-order",
        !linkedInEarly && (await exists(s, "LinkedIn.md")),
        "Together inside a lane runs its tasks in order",
        { linkedInEarly },
      );
      const quotes = {
        mira: await exists(s, "Quote-Mira.md"),
        teo: await exists(s, "Quote-Teo.md"),
        sam: await exists(s, "Quote-Sam.md"),
      };
      check(
        "for-each-lane",
        quotes.mira && quotes.teo && !quotes.sam,
        "For each in a lane adds and runs one task per tester marked yes",
        quotes,
      );
      check(
        "last-waits",
        !letterEarly && (await exists(s, "Letter.md")),
        "The step after Together waits for every lane",
        { letterEarly, letter: await body(s, "Letter.md") },
      );
    },
  },
  {
    name: "plan-lane-stuck",
    about:
      "A lane whose step needs the person holds; the other lanes finish; Skip lets the lane and the plan go on",
    folder: {
      open: "Notes.md",
      files: {
        "Notes.md": `# Notes

## Release

### Write the notes ⇉

#### Mac

##### Write the Mac note ◌

Write Mac.md in this folder: the Mac line of Changes.md, as one sentence.

#### API

##### Write the API note ◌

Write API.md in this folder: one line per change listed in Specs.md. If Specs.md isn't in this folder, stop and say so; don't make the changes up.

##### Write the API checklist ◌

Write API-checklist.md in this folder: three steps to ship the API changes in API.md, or, if there is no API.md, the line No API changes.

#### Write the phone note ◌

Write Phone.md in this folder: the phone line of Changes.md, as one sentence.

### Write the summary ◌

Write Summary.md in this folder: one paragraph from every note this plan wrote.
`,
        "Changes.md":
          "# Changes\n\n- Mac: plans run their lanes at once\n- Phone: replies show on the lock screen\n",
      },
    },
    async run(s, check) {
      await execute(s, "Release");
      let othersDone = false;
      let still = 0;
      for (let n = 0; n < 150; n++) {
        const doc = await s.file();
        // Nothing working for 30 s once started: the plan holds where it is.
        still = n > 10 && !(await working(s)).length ? still + 1 : 0;
        if (still > 15) break;
        const api = mark(doc, "Write the API note");
        if (
          (api === "⛔" || api === "◐") &&
          (await exists(s, "Mac.md")) &&
          (await exists(s, "Phone.md"))
        ) {
          const going = await working(s);
          if (!going.length) {
            othersDone = true;
            break;
          }
        }
        await s.win.waitForTimeout(2000);
      }
      const held = await s.file();
      await s.shot("held");
      const summaryEarly = !/Write the summary ◌/.test(held);
      const laneHeld =
        mark(held, "Write the API checklist") === "◌" && !(await exists(s, "API-checklist.md"));
      check(
        "others-finish",
        othersDone && laneHeld && !summaryEarly,
        "The stuck lane holds, the other lanes finish, and the step after waits",
        {
          api: mark(held, "Write the API note"),
          laneHeld,
          summary: mark(held, "Write the summary"),
        },
      );
      // From its card: Open chat, then Skip there.
      await s.keys("Escape");
      await s.win.mouse.move(5, 5);
      await s.win.locator(".map-box", { hasText: "Write the API note" }).first().hover();
      await s.win.locator(".map-peek-act", { hasText: "Open chat" }).first().click();
      await s.win.waitForTimeout(2000);
      // Skip asks why first; sent empty, it skips.
      const skipped = await s.click(".step-control", /^Skip$/);
      await s.keys("Enter");
      for (let n = 0; n < 120 && mark(await s.file(), "Write the summary") !== "✅"; n++)
        await s.win.waitForTimeout(2000);
      const doc = await s.file();
      await s.shot("end");
      check(
        "skip-goes-on",
        skipped &&
          mark(doc, "Write the API checklist") === "✅" &&
          mark(doc, "Write the summary") === "✅",
        "Skip lets the stuck lane's next step and the plan go on",
        {
          skipped,
          api: mark(doc, "Write the API note"),
          list: mark(doc, "Write the API checklist"),
          summary: mark(doc, "Write the summary"),
        },
      );
    },
  },
  {
    name: "plan-half-done",
    about:
      "A half-done plan run again: the box's own text first, a done task's child, a blocked task again, a cancelled branch skipped, For each with no items adds nothing",
    folder: {
      open: "Onboarding.md",
      files: {
        "Onboarding.md": `# Onboarding

## Onboarding kit ◌

Write Kit.md in this folder: one line saying what the onboarding kit is for new teammates.

### Write the welcome ✅

Write Welcome.md in this folder: a two-line welcome.

#### Write the first-day list ◌

Write FirstDay.md in this folder: five things to do on day one, from Welcome.md.

### Write the tools list ⛔

Write Tools.md in this folder: the five tools a new teammate sets up.

### Old buddy plan ❌

#### Write the buddy guide ◌

Write Buddy.md in this folder: how the buddy system works.

### Write a note per guest ◌

One task per guest in Guests.md, only the ones marked invite: each writes Guest-<Name>.md in this folder, one line of welcome.

### Write the week-one plan ◌

Write WeekOne.md in this folder: a plan for days one to five, from FirstDay.md and Tools.md.
`,
        "Welcome.md": "Welcome to the team.\nWe're glad you're here.\n",
        "Guests.md": "# Guests\n\n- Asha (skip)\n- Tom (skip)\n",
      },
    },
    async run(s, check) {
      await execute(s, "Onboarding kit");
      for (let n = 0; n < 200 && mark(await s.file(), "Write the week-one plan") !== "✅"; n++)
        await s.win.waitForTimeout(2000);
      // In the order the files were written.
      const files = ["Kit.md", "FirstDay.md", "Tools.md", "WeekOne.md"];
      const times = await Promise.all(files.map((f) => writtenAt(s, f)));
      const order = files
        .map((f, i) => ({ f, at: times[i] }))
        .filter((x): x is { f: string; at: number } => x.at !== null)
        .sort((a, b) => a.at - b.at)
        .map((x) => x.f);
      const doc = await s.file();
      const through = mark(doc, "Write the week-one plan") === "✅";
      await s.shot("end");
      check(
        "order",
        order.join(",") === "Kit.md,FirstDay.md,Tools.md,WeekOne.md",
        "The box's own text runs first, then the done task's child, the blocked task again, then the rest",
        order,
      );
      check(
        "cancelled",
        through && !(await exists(s, "Buddy.md")),
        "The cancelled branch is skipped",
        mark(doc, "Write the buddy guide"),
      );
      check(
        "empty-for-each",
        through &&
          !/#+ .*(Asha|Tom)/.test(doc) &&
          !(await exists(s, "Guest-Asha.md")) &&
          !(await exists(s, "Guest-Tom.md")),
        "For each with nobody marked adds no task and doesn't stop the plan",
        doc.split("### Write a note per guest")[1]?.split("###")[0],
      );
      // The done card: Made as a chip, Used beside its label, Open chat and Run again as buttons.
      await s.keys("Escape");
      await s.win.mouse.move(5, 5);
      await s.win.locator(".map-box", { hasText: "Write the week-one plan" }).first().hover();
      for (let n = 0; n < 8 && !(await s.win.locator(".map-peek-act").count()); n++)
        await s.win.waitForTimeout(1000);
      await s.shot("card");
      const card = await s.win.evaluate(() => {
        const act = document.querySelector(".map-peek-act");
        const st = act ? getComputedStyle(act) : null;
        const used = [...document.querySelectorAll(".map-peek-row")].find((r) =>
          /Used/.test(r.textContent),
        );
        const label = used?.querySelector("b")?.getBoundingClientRect();
        const vals = used?.querySelector(".map-peek-vals")?.getBoundingClientRect();
        return {
          acts: document.querySelectorAll(".map-peek-act").length,
          border: st?.borderTopStyle ?? null,
          radius: st?.borderTopLeftRadius ?? null,
          beside:
            !!label && !!vals && vals.left > label.right && Math.abs(vals.top - label.top) < 4,
        };
      });
      check(
        "card",
        card.acts === 2 && card.border === "solid" && card.radius === "7px" && card.beside,
        "The done card's buttons are outlined, and Used sits beside its label",
        card,
      );
    },
  },
  {
    name: "plan-second-execute",
    about:
      "Execute on a second box of the same doc while a plan runs queues it after the plan going",
    folder: {
      open: "Day.md",
      files: {
        "Day.md": `# Day

## Morning

### Write the morning list ◌

Write Morning.md in this folder: five things to do this morning.

### Write the standup note ◌

Write Standup.md in this folder: three lines for standup, from Morning.md.

## Evening

### Write the evening list ◌

Write Evening.md in this folder: three things to wrap up tonight.
`,
      },
    },
    async run(s, check) {
      await execute(s, "Morning");
      await s.win.waitForTimeout(3000);
      await execute(s, "Evening");
      let eveningEarly = false;
      for (let n = 0; n < 150 && mark(await s.file(), "Write the evening list") !== "✅"; n++) {
        const doc = await s.file();
        if (/Write the evening list ◐/.test(doc) && mark(doc, "Write the standup note") !== "✅")
          eveningEarly = true;
        await s.win.waitForTimeout(2000);
      }
      const bar = await s.win.evaluate(
        () => document.querySelector(".plan-bar-summary")?.textContent ?? "",
      );
      await s.shot("end");
      const doc = await s.file();
      const [standup, evening] = [
        await writtenAt(s, "Standup.md"),
        await writtenAt(s, "Evening.md"),
      ];
      const after = standup !== null && evening !== null && evening > standup;
      check(
        "queued",
        !eveningEarly &&
          after &&
          mark(doc, "Write the standup note") === "✅" &&
          mark(doc, "Write the evening list") === "✅",
        "The second Execute runs after the plan going, not beside it or in its place",
        { eveningEarly, after, bar },
      );
    },
  },
  {
    name: "plan-two",
    about:
      "Two plans on one doc run at once, each its own (Design - Several Plans, mock frame 1): the second Execute starts beside the first, and the status bar counts them",
    folder: { open: "Two.md", files: { "Two.md": TWO } },
    async run(s, check) {
      await execute(s, "Alpha box");
      await s.win.waitForTimeout(2000);
      await execute(s, "Beta box");
      let most = 0;
      let counted = "";
      for (let n = 0; n < 180; n++) {
        const doc = await s.file();
        if (["Write A2", "Write B2"].every((t) => mark(doc, t) === "✅")) break;
        most = Math.max(most, (await working(s)).length);
        const bar = await s.win.evaluate(
          () => document.querySelector(".status-bar")?.textContent ?? "",
        );
        if (/2 plans running/.test(bar)) counted = bar;
        await s.win.waitForTimeout(1000);
      }
      const doc = await s.file();
      check("beside", most >= 2, "Both plans run at once", most);
      check("counted", counted !== "", "The status bar says 2 plans running", counted);
      check(
        "both-done",
        ["Write A1", "Write A2", "Write B1", "Write B2"].every((t) => mark(doc, t) === "✅"),
        "Both plans run every task to done",
        ["Write A1", "Write A2", "Write B1", "Write B2"].map((t) => mark(doc, t)),
      );
    },
  },
  {
    name: "plan-two-capped",
    about:
      "With Runs at once at 1, two plans share the one run: a step waits for a free run, never two run together, and both plans finish (Design - Several Plans, mock frame 2)",
    folder: { open: "Two.md", files: { "Two.md": TWO } },
    async run(s, check) {
      await s.win.evaluate(
        () =>
          (
            window as unknown as {
              anur: { call(c: string, r: unknown): Promise<unknown> };
            }
          ).anur.call("settings:set", { runsAtOnce: 1 }),
        null,
      );
      await execute(s, "Alpha box");
      await s.win.waitForTimeout(2000);
      await execute(s, "Beta box");
      let most = 0;
      let waited = false;
      for (let n = 0; n < 240; n++) {
        const doc = await s.file();
        if (["Write A2", "Write B2"].every((t) => mark(doc, t) === "✅")) break;
        most = Math.max(most, (await working(s)).length);
        // Where it's said with no tab yet: the status bar (mock frame 2), else its checklist.
        const said = await s.win.evaluate(() => document.body.textContent, null);
        if (/Waits for a free run|plans running · 1 waits/.test(said)) waited = true;
        await s.win.waitForTimeout(1000);
      }
      await s.shot("end");
      const doc = await s.file();
      check("one-at-a-time", most === 1, "Never more than one step runs", most);
      check("waits", waited, "A step says it waits for a free run", waited);
      check(
        "both-done",
        ["Write A1", "Write A2", "Write B1", "Write B2"].every((t) => mark(doc, t) === "✅"),
        "Both plans still run every task to done",
        ["Write A1", "Write A2", "Write B1", "Write B2"].map((t) => mark(doc, t)),
      );
    },
  },
  {
    name: "plan-elsewhere",
    about:
      "A plan runs on while another doc is in front, its own doc in no tab (Design - Several Plans, mock frame 3): its steps go on, a step's added tasks too, the status bar counts it and, once a step asks, says it needs you, amber; its line opens the doc at the plan, the ask card in view",
    folder: {
      open: "Steps.md",
      files: {
        "Steps.md":
          "# Steps\n\n## Chain\n\n### Write C1 ◌\n\nWrite C1.md in this folder: the word red, alone.\n\n### Write a note per color ◌\n\nOne task per color in Colors.md, only those marked yes: each writes Color-<Name>.md in this folder, the color's name, alone.\n\n### Write C3 ✋ ◌\n\nWrite C3.md in this folder: the word green, alone.\n",
        "Colors.md": "# Colors\n\n- Teal (yes)\n- Plum (yes)\n- Grey (no)\n",
        "Other.md": "# Other\n\n## Notes\n\nNothing to run here.\n",
      },
    },
    async run(s, check) {
      await execute(s, "Chain");
      // Once its first step runs, another doc in front, in the same tab: Steps.md in none.
      for (let n = 0; n < 60 && !(await working(s)).length; n++) await s.win.waitForTimeout(1000);
      await s.win.evaluate(() => {
        window.dispatchEvent(
          new CustomEvent("anur:open-path", { detail: { path: "Other.md", newTab: false } }),
        );
      }, null);
      await s.win.waitForTimeout(2000);
      // Voice on, here: what it would be told, heard without a mic.
      await s.win.evaluate(() => {
        const w = window as unknown as { heard: string[] };
        w.heard = [];
        window.addEventListener("anur:voice-news", (e) => {
          w.heard.push((e as CustomEvent<string>).detail);
        });
        window.dispatchEvent(new CustomEvent("anur:voice-on"));
      }, null);
      const front = () =>
        s.win.evaluate(
          () => document.querySelector(".tab.active .tab-title")?.textContent ?? "",
          null,
        );
      const tabs = () =>
        s.win.evaluate(
          () => [...document.querySelectorAll(".tab .tab-title")].map((t) => t.textContent),
          null,
        );
      let counted = "";
      let stayed = true;
      const colors = async () => [await s.file("Color-Teal.md"), await s.file("Color-Plum.md")];
      for (let n = 0; n < 240; n++) {
        const made = await colors().catch(() => ["", ""]);
        if (made.every((t) => /teal|plum/i.test(t))) break;
        const bar = await s.win.evaluate(
          () => document.querySelector(".status-bar")?.textContent ?? "",
          null,
        );
        if (/1 plan running/.test(bar)) counted = bar;
        if (!/Other/.test(await front())) stayed = false;
        await s.win.waitForTimeout(1000);
      }
      const steps = await s.file("Steps.md");
      const grey = await s.file("Color-Grey.md").catch(() => "");
      const made = await colors().catch(() => ["", ""]);
      check(
        "ran-on",
        mark(steps, "Write C1") === "✅" &&
          made.every((t) => /teal|plum/i.test(t)) &&
          grey === "" &&
          stayed,
        "Its steps go on, a step's added tasks too, while another doc is in front and its own is in no tab",
        { c1: mark(steps, "Write C1"), made, grey, stayed, tabs: await tabs() },
      );
      check("counted", counted !== "", "The status bar counts the plan", counted);
      // Its Ask me step: said in amber where the person looks.
      let needs = { bar: "", rail: false };
      for (let n = 0; n < 60 && !needs.bar; n++) {
        needs = await s.win.evaluate(
          () => ({
            bar: document.querySelector(".status-needs")?.textContent ?? "",
            rail: !!document.querySelector(".ribbon-button.needs-you"),
          }),
          null,
        );
        if (!needs.bar) await s.win.waitForTimeout(1000);
      }
      await s.shot("needs-you");
      const heard = await s.win.evaluate(
        () => (window as unknown as { heard: string[] }).heard,
        null,
      );
      check(
        "voice-told",
        heard.some((l) => /Write C3.*needs you, in Steps/.test(l)),
        "Voice, on with another doc in front, is told the plan's step needs the person, and where",
        heard,
      );
      check(
        "needs-you",
        /1 needs you/.test(needs.bar) && needs.rail,
        "Once its step asks, the status bar says it needs you and the agent's icon is amber",
        needs,
      );
      // Its line in the status bar's list opens the doc at the plan, the ask card in the panel.
      await s.win.locator(".status-plans-button").first().click();
      await s.win.waitForTimeout(500);
      await s.win.locator(".status-plan").first().click();
      let opened = { front: "", card: false };
      for (let n = 0; n < 15 && !opened.card; n++) {
        await s.win.waitForTimeout(1000);
        opened = await s.win.evaluate(
          () => ({
            front: document.querySelector(".tab.active .tab-title")?.textContent ?? "",
            card: !!document.querySelector("aside .ask-card, .think .ask-card"),
          }),
          null,
        );
      }
      await s.shot("opened");
      check(
        "opens",
        /Steps/.test(opened.front) && opened.card,
        "Its line opens the plan's doc, the waiting step's ask card in the panel",
        opened,
      );
    },
  },
  {
    name: "plan-fold",
    about:
      "Execute on a box above two running plans takes them in as one (mock frame 4): one plan in the status bar, every task runs once, and the box's own last task only after both",
    folder: {
      open: "Q1.md",
      files: {
        "Q1.md":
          "# Q1\n\n## Q1 launch\n\n### Launch week\n\n#### Write W1 ◌\n\nWrite W1.md in this folder: the word one, alone.\n\n#### Write W2 ◌\n\nWrite W2.md in this folder: the word two, alone.\n\n### Hire a designer\n\n#### Write H1 ◌\n\nWrite H1.md in this folder: the word three, alone.\n\n### Write the summary ◌\n\nWrite Summary.md in this folder: the text of W2.md and of H1.md, on one line, a space between.\n",
      },
    },
    async run(s, check) {
      await execute(s, "Launch week");
      await s.win.waitForTimeout(1500);
      await execute(s, "Hire a designer");
      await s.win.waitForTimeout(1500);
      await execute(s, "Q1 launch");
      const bar = () =>
        s.win.evaluate(() => document.querySelector(".status-bar")?.textContent ?? "", null);
      let one = "";
      let early = false;
      for (let n = 0; n < 240; n++) {
        const doc = await s.file();
        if (mark(doc, "Write the summary") === "✅") break;
        const said = await bar();
        if (/1 plan running/.test(said)) one = said;
        if (
          /Write the summary ◐/.test(doc) &&
          !(mark(doc, "Write W2") === "✅" && mark(doc, "Write H1") === "✅")
        )
          early = true;
        await s.win.waitForTimeout(1000);
      }
      await s.shot("end");
      const doc = await s.file();
      const summary = await s.file("Summary.md").catch(() => "");
      // Each task's chats: one run each, none twice.
      const runs = await s.win.evaluate(
        () =>
          (
            window as unknown as {
              anur: { call(c: string, r: unknown): Promise<{ threads: { title: string }[] }> };
            }
          ).anur
            .call("thread:recent", { all: true })
            .then((r) => r.threads.map((t) => t.title)),
        null,
      );
      check("one-plan", one !== "", "The status bar counts one plan once they're taken in", one);
      check(
        "all-once",
        ["Write W1", "Write W2", "Write H1", "Write the summary"].every(
          (t) => mark(doc, t) === "✅",
        ) &&
          ["Write W1", "Write W2", "Write H1"].every(
            (t) => runs.filter((x) => x.includes(t)).length <= 1,
          ),
        "Every task runs to done, none twice",
        {
          marks: ["Write W1", "Write W2", "Write H1", "Write the summary"].map((t) => mark(doc, t)),
          runs,
        },
      );
      check(
        "summary-after",
        !early && /two/i.test(summary) && /three/i.test(summary),
        "The box's own last task runs only after both plans' tasks, and uses them",
        { early, summary },
      );
    },
  },
];
