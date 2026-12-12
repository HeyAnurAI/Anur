/**
 * How soon a new map and a /plan show something (2026-12-07): seconds from
 * sending to the first box or option on the map, and to the turn's end.
 * Run each on main and on a branch to compare; the times are in `seen`.
 */
import type { Session } from "./app.ts";
import type { Scenario } from "./scenarios.ts";

const OPTION = ".map-option:not(.not-picked):not(.edit):not(.map-step)";

/** Boxes besides the title, faint options and whether any thread is still busy. */
const look = (s: Session) =>
  s.win.evaluate(async (option) => {
    const w = window as unknown as {
      anurView?: { state: { doc: { toString(): string } } };
      anur: { call(c: string, a: unknown): Promise<{ threads: { busy: boolean }[] }> };
    };
    const r = await w.anur
      .call("thread:list", {
        path: `${document.querySelector(".tab-title")?.textContent ?? ""}.md`,
        text: w.anurView?.state.doc.toString() ?? "",
      })
      .catch(() => ({ threads: [] }));
    return {
      boxes: document.querySelectorAll(".map-box:not(.title):not(.map-option)").length,
      options: document.querySelectorAll(option).length,
      busy: r.threads.some((t) => t.busy),
    };
  }, OPTION);

/** Polls until the turn is over: when the first result showed, and when it ended. */
async function timeIt(s: Session, sentAt: number, boxesBefore: number) {
  let first: number | null = null;
  let calm = 0;
  let last = { boxes: 0, options: 0, busy: true };
  for (let i = 0; i < 600 && calm < 4; i++) {
    await s.win.waitForTimeout(500);
    last = await look(s);
    if (first === null && (last.boxes > boxesBefore || last.options > 0))
      first = (Date.now() - sentAt) / 1000;
    calm = last.busy ? 0 : calm + 1;
  }
  return { firstSecs: first, endSecs: (Date.now() - sentAt) / 1000 - 2, ...last };
}

export const SPEED_SCENARIOS: Scenario[] = [
  {
    name: "speed-new-map",
    about: "A new map from a planning ask: seconds to its first box, and to the end",
    folder: { files: { "Notes.md": "# Notes\n" }, open: "Notes.md", firstOpen: true },
    async run(s, check) {
      await s.size(1440, 849);
      const box = s.win.locator(".first-question textarea");
      for (let i = 0; i < 60; i++) {
        if (await s.win.evaluate(() => !!document.querySelector(".first-question textarea"))) break;
        await s.win.waitForTimeout(500);
      }
      await box.fill(
        "Map out the launch plan for our beta in March: the channels, a week-by-week timeline, who owns what, and the risks. Write it as the map.",
      );
      // SPEED_EFFORT / SPEED_MODEL pick from the box's menus, to compare against the defaults.
      const picks = ".first-question-picks";
      for (const [label, want] of [
        ["Model", process.env.SPEED_MODEL],
        ["Effort", process.env.SPEED_EFFORT],
      ] as const) {
        if (!want) continue;
        await s.pick(picks, label, want);
      }
      const picked = (await s.picks(picks)).map(
        (m) => `${m.menu}=${m.current ?? ""} of ${m.values.join("/")}`,
      );
      console.log("  PICKS", JSON.stringify(picked));
      // SPEED_WAIT: seconds a person might take to type, so the spare session is open.
      await s.win.waitForTimeout(Number(process.env.SPEED_WAIT ?? 0) * 1000);
      const sentAt = Date.now();
      await box.press("Enter");
      const t = await timeIt(s, sentAt, 0);
      // The map is renamed once the turn ends: its boxes are counted again after that.
      await s.win.waitForTimeout(4000);
      const settled = (await look(s)).boxes;
      await s.shot("done");
      console.log("  TIMES", JSON.stringify({ ...t, settled }));
      check("shows", t.firstSecs !== null, "Something showed on the map", t);
      check("stays", settled > 0, "The map still shows its boxes once renamed", { settled });
    },
  },
  {
    name: "speed-plan",
    about: "/plan on a box: seconds to its first faint task, and to the end",
    folder: {
      open: "Launch.md",
      files: {
        "Launch.md":
          "# Launch\n\n## Launch day\n\n- **Announce:** a graphic made in Figma.\n- **Testers:** email them the invite in Gmail.\n- **Team:** a demo on the calendar.\n",
      },
    },
    async run(s, check) {
      const before = (await look(s)).boxes;
      await s.select("Launch day");
      await s.keys("/");
      await s.typeText("pl");
      const sentAt = Date.now();
      await s.win.keyboard.press("Enter");
      const t = await timeIt(s, sentAt, before);
      await s.shot("done");
      console.log("  TIMES", JSON.stringify(t));
      check("shows", t.firstSecs !== null, "Faint tasks showed on the map", t);
    },
  },
  {
    name: "speed-research",
    about:
      "A research ask with web fetches, where a chat may hand work to subagents: seconds to the end",
    folder: {
      open: "Pricing.md",
      files: {
        "Pricing.md":
          "# Pricing\n\n## Competitors\n\nWhat note-taking and mind-map tools charge a team today.\n",
      },
    },
    async run(s, check) {
      const sentAt = Date.now();
      const id = await s.startWith(
        "Competitors",
        "Look up what Miro, Whimsical and XMind charge a team of five per month today, from their pricing pages, and give one line each with the link.",
      );
      const endSecs = (Date.now() - sentAt) / 1000;
      const { text, tools } = await s.replyOf(id);
      // Steps are named by what they did: a subagent's shows its task ("Fetch three pricing pages").
      // What the turn cost: every tool's definition rides on each prompt, so a tool shows here.
      const tokens = (await s.threads()).find((t) => t.id === id)?.tokens ?? null;
      console.log("  TIMES", JSON.stringify({ endSecs, tools, tokens }));
      check("answered", /miro/i.test(text) && /xmind/i.test(text), "It answered for each tool", {
        said: text.slice(0, 200),
      });
    },
  },
];
