/**
 * The web map's plans, run end to end (38.6, the web host): the web map from this checkout
 * in a real browser, paired with Anur Connect built from it, running the person's own agent.
 * Connect gets a port, a data folder and a folder pick of its own, so the installed Anur
 * Connect runs on beside it, untouched. Each task only writes a file in a throwaway folder.
 *
 *   pnpm eval:web [scenario,…]
 *
 * It spends the person's tokens (a few agent turns per scenario), so it runs on demand, never
 * in CI. Results go to evals/web/results/<time>.json, with screenshots; none is committed.
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { shared } from "../../packages/helper/src/shared.ts";
import { buildHost } from "../../packages/helper/scripts/build-host.mjs";

type Page = {
  goto(url: string): Promise<unknown>;
  reload(): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
  screenshot(o: { path: string }): Promise<unknown>;
  keyboard: { press(key: string): Promise<void>; type(text: string): Promise<void> };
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
const MAP_PORT = 4401;
const CONNECT_PORT = 4488;
const MAP = `http://localhost:${String(MAP_PORT)}`;

type Check = (id: string, holds: boolean, says: string, seen?: unknown) => void;
type Scenario = {
  name: string;
  about: string;
  doc: string;
  text: string;
  run: (p: Page, s: Space, check: Check) => Promise<void>;
};
type Space = { dir: string; file: (name: string) => string };

/** A task's mark in the doc's heading: "✅", "◌", "✋ ◌"… */
const mark = (doc: string, task: string) =>
  new RegExp(`#+ ${task} (✅|◐|⛔|❌|◌|✋ ◌|✋ ✅)`).exec(doc)?.[1] ?? "";

/** The web map's `window.anur`, as the page has it. */
type Anur = { anur: { call(channel: string, request: unknown): Promise<unknown> } };

/** Execute on a box, as a person does: pick it, then `/ex` and Return, as the app evals do. */
async function execute(p: Page, box: string) {
  await p.locator(".map-box", { hasText: box }).first().click();
  await p.waitForTimeout(500);
  await p.keyboard.press("/");
  await p.keyboard.type("ex");
  await p.keyboard.press("Enter");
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
      await p.screenshot({ path: path.join(s.dir, "../web-plan-kept-reloaded.png") });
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
      "On the web, a plan whose task's tool needs a sign-in stops before it starts, with a card naming it, read through Anur Connect (38.26)",
    doc: "Ops.md",
    text: "# Ops\n\n## Weekly ops\n\n### Triage the Sentry errors ✋ ◌\n\nList this week's top Sentry errors.\n\n### Write a one-line ops note ◌\n\nWrite Note.md in this folder: one line, Ops checked.\n",
    async run(p, s, check) {
      await execute(p, "Weekly ops");
      const card = () =>
        p.evaluate(
          () => document.querySelector("[aria-label$='before it starts']")?.textContent ?? "",
          null,
        );
      let says = "";
      for (let n = 0; n < 30 && !says; n++) {
        says = await card();
        if (!says) await p.waitForTimeout(1000);
      }
      await p.screenshot({ path: path.join(s.dir, "../web-plan-check-card.png") });
      check(
        "card",
        /Sentry needs sign-in/.test(says) && /1 ready/.test(says),
        "The card names the Sentry task and its sign-in, the rest folded as ready",
        says,
      );
      check(
        "none-run",
        mark(s.file("Ops.md"), "Write a one-line ops note") === "◌" && s.file("Note.md") === "",
        "Nothing runs before the person answers",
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
      for (let n = 0; n < 120 && mark(s.file("Ship.md"), "Write Both") !== "✅"; n++) {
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

/** Run `cmd` until it ends or the eval does. */
const kids: ChildProcess[] = [];
function start(cmd: string, args: string[], env: Record<string, string>, cwd = ROOT) {
  const kid = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  kids.push(kid);
  return kid;
}

async function main() {
  const wanted = process.argv[2]?.split(",") ?? null;
  const chosen = SCENARIOS.filter((sc) => !wanted || wanted.includes(sc.name));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const results = path.join(import.meta.dirname, "results", stamp);
  mkdirSync(results, { recursive: true });
  const tmp = mkdtempSync(path.join(os.tmpdir(), "anur-web-eval-"));
  const space = path.join(tmp, "space");
  mkdirSync(space);
  for (const sc of chosen) writeFileSync(path.join(space, sc.doc), sc.text);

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

  start(
    "pnpm",
    ["--dir", "packages/web", "exec", "vite", "--port", String(MAP_PORT), "--strictPort"],
    {
      VITE_SIGN_IN: "off",
    },
  );
  const connect = start(path.join(build, "AnurConnect"), ["--serve", "--json"], {
    ANUR_SHARED: path.join(build, "shared.json"),
    ANUR_HOST: path.join(build, "host"),
    ANUR_MAP_URL: MAP,
    ANUR_MAP_OPEN: "0",
    ANUR_MAP_PORT: String(CONNECT_PORT),
    ANUR_MAP_DIR: path.join(tmp, "connect-data"),
    ANUR_PICK_FOLDER: space,
  });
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
    setTimeout(() => {
      fail(new Error("Connect didn't say it was ready"));
    }, 60_000);
  });
  for (let n = 0; n < 60; n++) {
    const up = await fetch(MAP).then(
      (r) => r.ok,
      () => false,
    );
    if (up) break;
    await new Promise((r) => setTimeout(r, 500));
  }

  const report: {
    at: string;
    scenarios: { name: string; about: string; results: unknown[]; errors: string[] }[];
  } = {
    at: new Date().toISOString(),
    scenarios: [],
  };
  const browser = await chromium.launch({ headless: true });
  try {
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
      const res: { id: string; holds: boolean; says: string; seen?: unknown }[] = [];
      const check: Check = (id, holds, says, seen) => {
        res.push({ id, holds, says, seen });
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
      await p.screenshot({ path: path.join(results, `${sc.name}.png`) });
      report.scenarios.push({ name: sc.name, about: sc.about, results: res, errors: [...errors] });
    }
  } finally {
    await browser.close();
    for (const k of kids) k.kill();
    for (const f of readdirSync(tmp))
      if (f.endsWith(".png")) writeFileSync(path.join(results, f), readFileSync(path.join(tmp, f)));
    rmSync(tmp, { recursive: true, force: true });
  }
  writeFileSync(`${results}.json`, JSON.stringify(report, null, 2));
  const all = report.scenarios.flatMap((s) => s.results as { holds: boolean }[]);
  const broke = all.filter((r) => !r.holds).length;
  console.log(
    `\n${String(all.length - broke)} hold, ${String(broke)} broke. Results: ${path.relative(ROOT, results)}.json`,
  );
  process.exit(broke ? 1 : 0);
}

await main();
