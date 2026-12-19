/**
 * The web map's plans, run end to end (38.6, the web host): the web map from this checkout
 * in a real browser, paired with Anur Connect built from it, running the person's own agent.
 * Connect gets a port, a data folder, a lock folder, a voice folder and a folder pick of its
 * own, so the installed Anur Connect runs on beside it, untouched. Each task only writes a
 * file in a throwaway folder.
 *
 *   pnpm eval:web [scenario,…]
 *
 * It spends the person's tokens (a few agent turns per scenario), so it runs on demand, never
 * in CI. Results go to evals/web/results/<time>.json, with screenshots; none is committed.
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import path from "node:path";
import { createInterface } from "node:readline";
import { shared } from "../../packages/helper/src/shared.ts";
import { buildHost } from "../../packages/helper/scripts/build-host.mjs";
import { tempDir } from "../temp.ts";

type Page = {
  goto(url: string): Promise<unknown>;
  reload(): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
  screenshot(o: { path: string }): Promise<unknown>;
  keyboard: { press(key: string): Promise<void> };
  mouse: { move(x: number, y: number): Promise<void> };
  locator(
    selector: string,
    o?: { hasText?: string | RegExp },
  ): {
    first(): { hover(): Promise<void>; click(): Promise<void>; count(): Promise<number> };
    count(): Promise<number>;
  };
  on(event: "pageerror", f: (e: Error) => void): void;
};
type Browser = {
  newPage(o: { viewport: { width: number; height: number } }): Promise<Page>;
  close(): Promise<void>;
};
type PW = { chromium: { launch(o: { headless: boolean }): Promise<Browser> } };

const ROOT = path.join(import.meta.dirname, "../..");
const desktop = createRequire(path.join(ROOT, "packages/desktop/package.json"));
const { chromium } = desktop("playwright") as PW;

type Result = { id: string; holds: boolean; says: string; known: string | null; seen?: unknown };
type Check = (id: string, holds: boolean, says: string, seen?: unknown) => void;
type Space = {
  dir: string;
  /** A file's text in the folder, or "" when it isn't there. */
  file: (name: string) => string;
  /** A screenshot beside the results. */
  shot: (name: string) => Promise<void>;
  /** The scenario can't run on this Mac: why, reported and not counted. */
  skip: (why: string) => void;
};
type Scenario = {
  name: string;
  about: string;
  doc: string;
  text: string;
  run: (p: Page, s: Space, check: Check) => Promise<void>;
};

/** A task's mark in the doc's heading: "✅", "◌", "✋ ◌"… */
const mark = (doc: string, task: string) =>
  new RegExp(`#+ ${task} (✅|◐|⛔|❌|◌|✋ ◌|✋ ◐|✋ ✅)`).exec(doc)?.[1] ?? "";

/** The web map's `window.anur`, as the page has it. */
type Anur = { anur: { call(channel: string, request: unknown): Promise<unknown> } };

/**
 * Execute on a box, as a person does: pick it, then `/ex` and Return, at the app eval's pace;
 * then wait for the plan to show, so a missed key fails here rather than minutes later.
 */
async function execute(p: Page, box: string) {
  await p.locator(".map-box", { hasText: box }).first().click();
  await p.waitForTimeout(800);
  await p.keyboard.press("/");
  await p.waitForTimeout(1500);
  for (const k of "ex") {
    await p.keyboard.press(k);
    await p.waitForTimeout(600);
  }
  await p.keyboard.press("Enter");
  for (let n = 0; n < 20; n++) {
    const going = await p.evaluate(
      () =>
        !!document.querySelector(
          ".map-roll, .map-box.waits-go, [aria-label$='before it starts'], .map-option-spin[aria-label='Working']",
        ),
      null,
    );
    if (going) return;
    await p.waitForTimeout(500);
  }
  throw new Error(`Execute on "${box}" started nothing`);
}

const SCENARIOS: Scenario[] = [
  {
    name: "web-plan-kept",
    about:
      "On the web, a plan held before its Ask me task is kept through a reload, and Go on the box's card carries it on (38.8, 38.22)",
    doc: "Launch.md",
    text: "# Launch\n\n## Week\n\n### Write the tagline ◌\n\nWrite Tagline.md in this folder: one line, a tagline for Anur. Write the file only.\n\n### Write the announcement ✋ ◌\n\nWrite Announcement.md in this folder: two sentences announcing Anur, using Tagline.md. Write the file only; send nothing.\n",
    async run(p, s, check) {
      await execute(p, "Week");
      const waiting = () =>
        p.locator(".map-box.waits-go", { hasText: "Write the announcement" }).count();
      for (let n = 0; n < 90 && !(await waiting()); n++) await p.waitForTimeout(2000);
      const before = {
        tagline: mark(s.file("Launch.md"), "Write the tagline"),
        waits: await waiting(),
      };
      await p.reload();
      for (let n = 0; n < 30 && !(await waiting()); n++) await p.waitForTimeout(1000);
      const after = {
        waits: await waiting(),
        roll: await p.evaluate(() => document.querySelector(".map-roll")?.textContent ?? "", null),
      };
      await s.shot("reloaded");
      check(
        "kept",
        before.tagline === "✅" && before.waits > 0 && after.waits > 0 && after.roll === "1 of 2",
        "The plan holds at its Ask me task, and after a reload it is there, held at the same step",
        { before, after },
      );
      await p.mouse.move(5, 5);
      await p.locator(".map-box.waits-go", { hasText: "Write the announcement" }).first().hover();
      for (let n = 0; n < 10 && !(await p.locator(".map-peek-go").count()); n++)
        await p.waitForTimeout(300);
      await p.locator(".map-peek-go .map-peek-act", { hasText: /^Go$/ }).first().click();
      for (
        let n = 0;
        n < 90 && mark(s.file("Launch.md"), "Write the announcement") !== "✋ ✅";
        n++
      )
        await p.waitForTimeout(2000);
      const doc = s.file("Launch.md");
      check(
        "go-after-reload",
        mark(doc, "Write the announcement") === "✋ ✅" && s.file("Announcement.md") !== "",
        "Go on the box's card, after the reload, runs the step to done",
        mark(doc, "Write the announcement"),
      );
    },
  },
  {
    name: "web-plan-check",
    about:
      "On the web, a plan whose task's tool needs a sign-in stops before anything starts, with a card naming it, read through Anur Connect (38.26)",
    doc: "Ops.md",
    // The harmless task first: without the check, it would run at once.
    text: "# Ops\n\n## Weekly ops\n\n### Write a one-line ops note ◌\n\nWrite Note.md in this folder: one line, Ops checked.\n\n### Triage the Sentry errors ✋ ◌\n\nList this week's top Sentry errors.\n",
    async run(p, s, check) {
      // Needs a Sentry the person's own agent has and is signed out of, as Harshit's Mac has.
      const tools = (await p.evaluate(
        () => (window as unknown as Anur).anur.call("agent:tools", { agent: "claude-code" }),
        null,
      )) as { tools: { name: string; state: string }[] };
      // An empty read is the read broken, not a Mac without Sentry: every agent has some tool.
      check("read", tools.tools.length > 0, "Connect reads the agent's tools", tools);
      if (!tools.tools.length) return;
      if (!tools.tools.some((t) => /sentry/i.test(t.name) && t.state === "sign-in")) {
        s.skip("This Mac's Claude Code has no Sentry signed out");
        return;
      }
      await execute(p, "Weekly ops");
      let says = "";
      for (let n = 0; n < 30 && !says; n++) {
        says = await p.evaluate(
          () => document.querySelector("[aria-label$='before it starts']")?.textContent ?? "",
          null,
        );
        if (!says) await p.waitForTimeout(1000);
      }
      await s.shot("card");
      check(
        "card",
        /Sentry needs sign-in/.test(says) && /1 ready/.test(says),
        "The card names the Sentry task and its sign-in, the rest folded as ready",
        says,
      );
      await p.waitForTimeout(5000);
      check(
        "none-run",
        mark(s.file("Ops.md"), "Write a one-line ops note") === "◌" && s.file("Note.md") === "",
        "Nothing runs before the person answers, the task before it included",
        mark(s.file("Ops.md"), "Write a one-line ops note"),
      );
      await p
        .locator("[aria-label$='before it starts'] button", { hasText: /^Cancel$/ })
        .first()
        .click();
    },
  },
  {
    name: "web-plan-together",
    about:
      "On the web, a Together box runs its lanes at once through Connect, and the step after waits for both (38.19)",
    doc: "Ship.md",
    text: "# Ship\n\n## Release\n\n### Lanes ⇉\n\n#### Greek\n\n##### Write Alpha ◌\n\nWrite Alpha.md in this folder: the word alpha, alone.\n\n#### Latin\n\n##### Write Beta ◌\n\nWrite Beta.md in this folder: the word beta, alone.\n\n### Write Both ◌\n\nWrite Both.md in this folder: the text of Alpha.md and of Beta.md, on one line, a space between.\n",
    async run(p, s, check) {
      await execute(p, "Release");
      let together = false;
      let early = false;
      for (let n = 0; n < 240 && mark(s.file("Ship.md"), "Write Both") !== "✅"; n++) {
        const running = await p.evaluate(
          () => document.querySelectorAll('.map-box .map-option-spin[aria-label="Working"]').length,
          null,
        );
        if (running >= 2) together = true;
        const doc = s.file("Ship.md");
        if (
          /Write Both ◐/.test(doc) &&
          !(mark(doc, "Write Alpha") === "✅" && mark(doc, "Write Beta") === "✅")
        )
          early = true;
        await p.waitForTimeout(1000);
      }
      const both = s.file("Both.md");
      check("at-once", together, "The two lanes run at the same time", together);
      check(
        "waits",
        !early && /alpha/i.test(both) && /beta/i.test(both),
        "The step after Together starts only once both lanes are done, and uses both",
        { early, both },
      );
    },
  },
];

/** A port nothing on this Mac listens on now. */
const freePort = () =>
  new Promise<number>((done, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      s.close(() => {
        done(typeof a === "object" && a ? a.port : 0);
      });
    });
  });

const kids: ChildProcess[] = [];
const stopKids = () => {
  for (const k of kids) k.kill();
};
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    stopKids();
    process.exit(130);
  });

async function main(): Promise<number> {
  const wanted = process.argv[2]?.split(",") ?? null;
  const chosen = SCENARIOS.filter((sc) => !wanted || wanted.includes(sc.name));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(import.meta.dirname, "results");
  const results = path.join(dir, stamp);
  mkdirSync(results, { recursive: true });
  const report: {
    at: string;
    scenarios: { name: string; about: string; secs: number; results: Result[]; errors: string[] }[];
    failed?: string;
  } = { at: new Date().toISOString(), scenarios: [] };
  const tmp = await tempDir("anur-web-eval-");
  const space = path.join(tmp, "space");
  mkdirSync(space);
  for (const sc of chosen) writeFileSync(path.join(space, sc.doc), sc.text);
  let browser: Browser | null = null;
  try {
    // Anur Connect from this checkout, as `pnpm map:helper` builds it.
    console.log("Building Anur Connect…");
    const build = path.join(tmp, "connect");
    mkdirSync(build);
    const mac = path.join(ROOT, "packages/helper/mac");
    execFileSync("xcrun", [
      "swiftc",
      "-o",
      path.join(build, "AnurConnect"),
      path.join(mac, "main.swift"),
      path.join(mac, "AnurConnect.swift"),
      path.join(mac, "Updater.swift"),
      ...readdirSync(path.join(mac, "Helper")).map((f) => path.join(mac, "Helper", f)),
    ]);
    writeFileSync(path.join(build, "shared.json"), JSON.stringify(shared()));
    buildHost(path.join(build, "host"));

    // The web map on a port of its own; if it can't start there, the eval stops.
    const mapPort = await freePort();
    const map = `http://localhost:${String(mapPort)}`;
    const vite = spawn(
      "pnpm",
      ["--dir", "packages/web", "exec", "vite", "--port", String(mapPort), "--strictPort"],
      { cwd: ROOT, stdio: ["pipe", "ignore", "inherit"] },
    );
    kids.push(vite);
    const viteState = { gone: false };
    vite.on("exit", () => {
      viteState.gone = true;
    });
    const connect = spawn(path.join(build, "AnurConnect"), ["--serve", "--json"], {
      cwd: ROOT,
      env: {
        ...process.env,
        ANUR_SHARED: path.join(build, "shared.json"),
        ANUR_HOST: path.join(build, "host"),
        ANUR_MAP_URL: map,
        ANUR_MAP_OPEN: "0",
        // A port Connect picks, said in its ready report.
        ANUR_MAP_PORT: "0",
        ANUR_MAP_DIR: path.join(tmp, "connect-data"),
        ANUR_LOCK_DIR: path.join(tmp, "locks"),
        ANUR_VOICE_DIR: path.join(tmp, "voice"),
        ANUR_PICK_FOLDER: space,
      },
      stdio: ["pipe", "pipe", "inherit"],
    });
    kids.push(connect);
    const link = await new Promise<string>((done, fail) => {
      const lines = createInterface({ input: connect.stdout });
      lines.on("line", (l) => {
        try {
          const m = JSON.parse(l) as { event?: string; link?: string; reason?: string };
          if (m.event === "ready" && m.link) done(m.link);
          if (m.event === "failed") fail(new Error(`Connect didn't start: ${m.reason ?? ""}`));
        } catch {
          // Not one of its reports.
        }
      });
      connect.on("exit", () => {
        fail(new Error("Connect ended before it was ready"));
      });
      setTimeout(() => {
        fail(new Error("Connect didn't say it was ready"));
      }, 60_000);
    });
    let up = false;
    for (let n = 0; n < 60 && !up && !viteState.gone; n++) {
      up = await fetch(map).then(
        (r) => r.ok,
        () => false,
      );
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    if (!up) throw new Error(`The web map didn't start on ${map}`);

    browser = await chromium.launch({ headless: true });
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(link);
    // Once paired, the folder Connect picks (ANUR_PICK_FOLDER), opened as Open a folder does.
    let opened = "";
    for (let n = 0; n < 30 && opened !== "opened"; n++) {
      await p.waitForTimeout(1000);
      opened = await p.evaluate(
        () =>
          (window as unknown as Anur).anur.call("folder:choose", {}).then(
            (r) => (r as { kind?: string }).kind ?? "",
            (e: unknown) => String(e),
          ),
        null,
      );
    }
    if (opened !== "opened") throw new Error(`The folder didn't open: ${opened}`);
    for (const sc of chosen) {
      console.log(`\n${sc.name}: ${sc.about}`);
      const began = Date.now();
      const firstError = errors.length;
      const res: Result[] = [];
      const skip: { why: string | null } = { why: null };
      const check: Check = (id, holds, says, seen) => {
        res.push({ id, holds, says, known: null, ...(holds ? {} : { seen }) });
        console.log(`  ${holds ? "✓" : "✗"} ${id}: ${says}`);
      };
      const s: Space = {
        dir: space,
        file: (name) => {
          try {
            return readFileSync(path.join(space, name), "utf8");
          } catch {
            return "";
          }
        },
        shot: async (name) => {
          await p.screenshot({ path: path.join(results, `${sc.name}-${name}.png`) });
        },
        skip: (why) => {
          skip.why = why;
        },
      };
      await p.evaluate((doc) => {
        window.dispatchEvent(new CustomEvent("anur:open-path", { detail: { path: doc } }));
      }, sc.doc);
      await p.waitForTimeout(3000);
      try {
        await sc.run(p, s, check);
      } catch (e) {
        check("ran", false, "The scenario ran to its end", String(e));
      }
      if (skip.why) {
        console.log(`  – skipped: ${skip.why}`);
        res.push({ id: "skipped", holds: true, says: "Skipped", known: skip.why });
      }
      await s.shot("end");
      report.scenarios.push({
        name: sc.name,
        about: sc.about,
        secs: Math.round((Date.now() - began) / 1000),
        results: res,
        errors: errors.slice(firstError),
      });
    }
  } catch (e) {
    report.failed = String(e);
    console.error(`\nThe eval couldn't run: ${String(e)}`);
  } finally {
    await browser?.close();
    stopKids();
    writeFileSync(`${results}.json`, JSON.stringify(report, null, 2));
  }
  const all = report.scenarios.flatMap((s) => s.results.filter((r) => r.known === null));
  const broke = all.filter((r) => !r.holds).length;
  console.log(
    `\n${String(all.length - broke)} hold, ${String(broke)} broke. Results: ${path.relative(ROOT, results)}.json`,
  );
  return report.failed || broke ? 1 : 0;
}

process.exit(await main());
