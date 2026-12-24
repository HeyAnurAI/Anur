/**
 * Drives the built Anur Dev app as a person would (Playwright on Electron),
 * in check mode, on a throwaway copy of a folder, with the person's real agent.
 */
import { cp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { tempDir } from "../temp.ts";

/** The part of Playwright the eval uses, typed here: its own types sit outside this package. */
interface Locator {
  first(): Locator;
  last(): Locator;
  nth(n: number): Locator;
  count(): Promise<number>;
  click(o?: { position?: { x: number; y: number }; modifiers?: "Meta"[] }): Promise<void>;
  getAttribute(name: string): Promise<string | null>;
  hover(): Promise<void>;
  fill(text: string): Promise<void>;
  press(key: string): Promise<void>;
  boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>;
  inputValue(): Promise<string>;
  selectOption(value: string): Promise<string[]>;
}
interface Page {
  locator(selector: string, o?: { hasText?: string | RegExp }): Locator;
  waitForTimeout(ms: number): Promise<void>;
  screenshot(o: { path: string }): Promise<unknown>;
  evaluate<R>(fn: () => R | Promise<R>): Promise<R>;
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
  keyboard: { press(key: string): Promise<void>; type(text: string): Promise<void> };
  mouse: {
    move(x: number, y: number, o?: { steps?: number }): Promise<void>;
    down(o?: { button?: "left" | "right" }): Promise<void>;
    up(o?: { button?: "left" | "right" }): Promise<void>;
    wheel(dx: number, dy: number): Promise<void>;
  };
  on(event: "console", f: (m: { type(): string; text(): string }) => void): void;
  on(event: "pageerror", f: (e: Error) => void): void;
}
/** Electron's clipboard, as the eval reads it. */
type Clip = {
  read(): Promise<
    { types: string[]; getType(type: string): Promise<{ text(): Promise<string> }> }[]
  >;
};
interface ElectronApp {
  firstWindow(): Promise<Page>;
  evaluate<R>(
    fn: (electron: { clipboard: Clip; app: { getPath(name: string): string } }) => Promise<R>,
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

const desktop = createRequire(new URL("../../packages/desktop/package.json", import.meta.url));
const { _electron } = desktop("playwright") as PW;
export const APP_DIR = path.join(import.meta.dirname, "../../packages/desktop");

type ThreadLite = {
  id: string;
  title: string;
  busy: boolean;
  purpose: string | null;
  path?: string[] | null;
  action?: { state: string } | null;
  items: { kind: string; role?: string; text?: string; title?: string }[];
  /** All the thread has used, and its context on the last turn; null before any report. */
  tokens?: { used: number; cached?: number; context: number; first: number } | null;
};

export class Session {
  readonly space: string;
  readonly doc: string;
  readonly shots: string;
  private app: ElectronApp | null = null;
  private page: Page | null = null;
  readonly errors: string[] = [];
  private n = 0;

  private constructor(space: string, doc: string, shots: string) {
    this.space = space;
    this.doc = doc;
    this.shots = shots;
  }

  /** A fresh folder holding `files`, and the app opened on `doc` in it. */
  static async open(
    files: Record<string, string>,
    doc: string,
    shots: string,
    start: { firstOpen?: boolean; env?: Record<string, string> } = {},
  ): Promise<Session> {
    const root = await tempDir("anur-app-eval-");
    const space = path.join(root, "space");
    await mkdir(space);
    for (const [name, text] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(space, name)), { recursive: true });
      // "{{space}}" stands for the folder, which a file can't know before it exists.
      await writeFile(path.join(space, name), text.replaceAll("{{space}}", space));
    }
    await mkdir(shots, { recursive: true });
    const s = new Session(space, doc, shots);
    s.launchEnv = {
      ...process.env,
      ANUR_CHECK_PROFILE: path.join(root, "profile"),
      ANUR_OPEN_FOLDER: space,
      // A first open has no doc asked for: the folder opens as it would from Open Folder.
      ...(start.firstOpen ? {} : { ANUR_CHECK_OPEN_FILE: path.join(space, doc) }),
      ...start.env,
      // The eval's turns run on the person's own agent, signed in (main/threads/hub.ts).
      ANUR_CHECK_REAL_AGENT: "1",
      ANUR_SCREENSHOT: path.join(root, "exit.png"),
      // Keeps the check-mode window open until the eval closes it.
      ANUR_SCREENSHOT_PROBE: "new Promise((r) => setTimeout(r, 3600000))",
    };
    await s.launch();
    return s;
  }

  /** Launch-time env, kept so `restart` opens the app as it was. */
  private launchEnv: Record<string, string | undefined> = {};

  private async launch(): Promise<void> {
    const s = this as Session;
    s.app = await _electron.launch({
      args: ["."],
      cwd: APP_DIR,
      env: s.launchEnv,
    });
    s.page = await s.app.firstWindow();
    s.page.on("console", (m) => {
      if (m.type() === "error") s.errors.push(m.text().slice(0, 300));
    });
    s.page.on("pageerror", (e) => s.errors.push(String(e).slice(0, 300)));
    await s.page.waitForTimeout(6000);
  }

  /** Quit and open again on the same folder and profile, as a person restarting Anur. */
  async restart(): Promise<void> {
    await this.app?.close();
    await this.launch();
  }

  /** Anur's own log, as this run wrote it. */
  async log(): Promise<string> {
    if (!this.app) throw new Error("not open");
    // A check run logs in its own profile (main/index.ts).
    const dir = await this.app.evaluate(({ app }) => Promise.resolve(app.getPath("userData")));
    return readFile(path.join(dir, "logs", "main.log"), "utf8").catch(() => "");
  }

  /**
   * How long eight hashing jobs take at once in main, against one alone: about
   * the same with 8 or more of Node's worker threads, about twice with 4.
   */
  async workerThreads(): Promise<{ one: number; eight: number; size: string }> {
    if (!this.app) throw new Error("not open");
    return this.app.evaluate(async () => {
      const { pbkdf2 } = (
        process as unknown as { getBuiltinModule(n: string): typeof import("node:crypto") }
      ).getBuiltinModule("node:crypto");
      const job = () =>
        new Promise<void>((ok) => {
          pbkdf2("x", "salt", 3_000_000, 32, "sha256", () => {
            ok();
          });
        });
      let t = performance.now();
      await job();
      const one = performance.now() - t;
      t = performance.now();
      await Promise.all(Array.from({ length: 8 }, job));
      return { one, eight: performance.now() - t, size: process.env.UV_THREADPOOL_SIZE ?? "unset" };
    });
  }

  /**
   * File › Print… as the menu sends it: the preview window it opens, its PDF
   * copied to `pdf`, and that preview closed again.
   */
  async printTo(pdf: string): Promise<{ shown: boolean; title: string }> {
    if (!this.app) throw new Error("not open");
    type Wins = {
      getAllWindows(): {
        getTitle(): string;
        close(): void;
        webContents: { getURL(): string; send(c: string, p: unknown): void };
      }[];
    };
    const ev = this.app as unknown as {
      evaluate<R, A>(fn: (e: { BrowserWindow: Wins }, a: A) => R | Promise<R>, a?: A): Promise<R>;
    };
    await ev.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send("app:command", { command: "print" });
    });
    let found: { url: string; title: string } | null = null;
    for (let i = 0; i < 30 && !found; i++) {
      await this.win.waitForTimeout(500);
      found = await ev.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) =>
          x.webContents.getURL().endsWith(".pdf"),
        );
        return w ? { url: w.webContents.getURL(), title: w.getTitle() } : null;
      });
    }
    if (!found) return { shown: false, title: "" };
    await writeFile(pdf, await readFile(new URL(found.url)));
    // How the preview looks, beside the PDF.
    const pages = (
      this.app as unknown as {
        windows(): { url(): string; screenshot(o: { path: string }): Promise<unknown> }[];
      }
    ).windows();
    const shown = pages.find((w) => w.url().endsWith(".pdf"));
    await this.win.waitForTimeout(1500);
    await shown?.screenshot({ path: pdf.replace(/\.pdf$/, "-preview.png") }).catch(() => undefined);
    await ev.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows())
        if (w.webContents.getURL().endsWith(".pdf")) w.close();
    });
    await this.win.waitForTimeout(500);
    return { shown: true, title: found.title };
  }

  /** Right-click what's at `selector` and pick `label` in the native menu it opens; the labels it had. */
  async pickInMenu(selector: string, text: string | RegExp, label: string): Promise<string[]> {
    if (!this.app) throw new Error("not open");
    type Entry = { label: string; click(): void };
    type Shown = { items: Entry[]; popup(o: { callback?: () => void }): void };
    type G = { anurMenu?: string[] };
    const ev = this.app as unknown as {
      evaluate<R, A>(fn: (e: { Menu: { prototype: Shown } }, a: A) => R, a?: A): Promise<R>;
    };
    await ev.evaluate(({ Menu }, pick: string) => {
      (globalThis as G).anurMenu = [];
      Menu.prototype.popup = function (this: Shown, o) {
        (globalThis as G).anurMenu = this.items.map((i) => i.label);
        this.items.find((i) => i.label === pick)?.click();
        o.callback?.();
      };
    }, label);
    const at = this.win.locator(selector, { hasText: text }).first();
    await (at as unknown as { click(o: { button: "right" }): Promise<void> }).click({
      button: "right",
    });
    await this.win.waitForTimeout(900);
    return ev.evaluate(() => (globalThis as G).anurMenu ?? []);
  }

  /** The window's inside size, as a person drags it to. */
  async size(width: number, height: number): Promise<void> {
    if (!this.app) throw new Error("not open");
    type Win = { setContentSize(w: number, h: number): void };
    const ev = this.app as unknown as {
      evaluate(
        fn: (e: { BrowserWindow: { getAllWindows(): Win[] } }, a: number[]) => void,
        a: number[],
      ): Promise<void>;
    };
    await ev.evaluate(
      ({ BrowserWindow }, [w = 0, h = 0]) => {
        for (const win of BrowserWindow.getAllWindows()) win.setContentSize(w, h);
      },
      [width, height],
    );
    await this.win.waitForTimeout(1000);
  }

  async colours(colorScheme: "light" | "dark"): Promise<void> {
    const p = this.win as unknown as {
      emulateMedia(o: { colorScheme: "light" | "dark" }): Promise<void>;
    };
    await p.emulateMedia({ colorScheme });
    await this.win.waitForTimeout(700);
  }

  /** The menu bar's items under `names`, by label; `pick` is clicked. */
  async menuBar(names: string[], pick: string | null = null): Promise<string[]> {
    if (!this.app) throw new Error("not open");
    type Item = { label: string; click(): void; submenu?: { items: Item[] } };
    const ev = this.app as unknown as {
      evaluate<R, A>(
        fn: (e: { Menu: { getApplicationMenu(): { items: Item[] } | null } }, a: A) => R,
        a: A,
      ): Promise<R>;
    };
    return ev.evaluate(
      ({ Menu }, a: { names: string[]; pick: string | null }) => {
        let items: Item[] = Menu.getApplicationMenu()?.items ?? [];
        for (const name of a.names)
          items = items.find((i) => i.label === name)?.submenu?.items ?? [];
        items.find((i) => i.label === a.pick)?.click();
        return items.map((i) => i.label);
      },
      { names, pick },
    );
  }

  /** Main held up for a second and a half, as if busy. */
  async blockMain(): Promise<void> {
    if (!this.app) throw new Error("not open");
    await this.app.evaluate(() => {
      setTimeout(() => {
        const end = Date.now() + 1500;
        while (Date.now() < end) {
          // Busy on purpose.
        }
      }, 50);
      return Promise.resolve();
    });
  }

  /** What the system clipboard holds now, as text and as HTML. */
  async clipboard(): Promise<{ text: string; html: string }> {
    if (!this.app) throw new Error("not open");
    return this.app.evaluate(async ({ clipboard }) => {
      const out = { text: "", html: "" };
      for (const item of await clipboard.read()) {
        if (item.types.includes("text/plain"))
          out.text = await (await item.getType("text/plain")).text();
        if (item.types.includes("text/html"))
          out.html = await (await item.getType("text/html")).text();
      }
      return out;
    });
  }

  get win(): Page {
    if (!this.page) throw new Error("not open");
    return this.page;
  }

  async close(): Promise<void> {
    await this.app?.close();
  }

  async shot(name: string): Promise<string> {
    const file = path.join(this.shots, `${String(++this.n).padStart(2, "0")}-${name}.png`);
    await this.win.screenshot({ path: file });
    return file;
  }

  // What a person does

  async select(section: string): Promise<void> {
    await this.win.locator(".map-box", { hasText: section }).first().click();
    await this.win.waitForTimeout(600);
  }

  /** Start a new thread from a section's hover card, as a person does (30.37). */
  async newThread(section: string): Promise<void> {
    // Off any hover card first, so it can't cover the box.
    await this.win.mouse.move(5, 5);
    await this.win.waitForTimeout(400);
    await this.win.locator(".map-box", { hasText: section }).first().hover();
    await this.win.waitForTimeout(1200);
    await this.win.locator(".map-peek-new").click();
    await this.win.waitForTimeout(800);
  }

  /** Type in Think's box and send, then wait for the agent to finish. */
  async ask(text: string): Promise<void> {
    const box = this.win.locator("aside.right-sidebar textarea").last();
    await box.click();
    await box.fill(text);
    await box.press("Enter");
    await this.idle();
  }

  /** Index and path of a section by its heading, in the doc as the page has it. */
  private async sectionRef(
    heading: string,
  ): Promise<{ index: number; path: string[]; text: string }> {
    return this.win.evaluate((h) => {
      const w = window as unknown as { anurView?: { state: { doc: { toString(): string } } } };
      const text = w.anurView?.state.doc.toString() ?? "";
      const heads = [...text.matchAll(/^(#{1,6})[ \t]+(.+)$/gm)].map((m) => ({
        depth: (m[1] ?? "").length,
        name: (m[2] ?? "").trim(),
      }));
      const stack: string[] = [];
      for (const [index, x] of heads.entries()) {
        stack.length = x.depth - 1;
        stack[x.depth - 1] = x.name;
        if (x.name === h) return { index, path: stack.filter(Boolean), text };
      }
      throw new Error(`no heading ${h}`);
    }, heading);
  }

  /**
   * Start a thread on a section with files attached, as the composer's paperclip
   * sends it (a file picker can't be driven), then wait for the reply.
   */
  async startWith(
    heading: string,
    message: string,
    files: string[] = [],
    /** The agent to run it on; the default agent when left out. */
    agent?: string,
  ): Promise<string> {
    // A model for this run's threads, for an agent whose own default the account can't run:
    // ANUR_EVAL_MODEL=<its id>.
    const model = process.env.ANUR_EVAL_MODEL;
    // A mode too, for an agent whose own default asks first: ANUR_EVAL_MODE=<its id>.
    const mode = process.env.ANUR_EVAL_MODE;
    const options = [
      ...(model ? [{ id: "model", value: model }] : []),
      ...(mode ? [{ id: "mode", value: mode }] : []),
    ];
    const at = await this.sectionRef(heading);
    const r = await this.win.evaluate(
      (a) =>
        (
          window as unknown as {
            anur: {
              call(c: string, x: unknown): Promise<{ kind: string; thread?: { id: string } }>;
            };
          }
        ).anur.call("thread:start", a),
      {
        path: this.doc,
        text: at.text,
        section: { index: at.index, path: at.path },
        message,
        files,
        ...(agent ? { agent } : {}),
        ...(options.length > 0 ? { options } : {}),
      },
    );
    if (r.kind !== "started" || !r.thread) throw new Error(`thread:start ${r.kind}`);
    await this.idle();
    return r.thread.id;
  }

  /** Add files as a section's inputs, as Add input does, for the threads that start there. */
  async addInputs(heading: string, files: string[]): Promise<unknown> {
    const at = await this.sectionRef(heading);
    return this.win.evaluate(
      (a) =>
        (
          window as unknown as { anur: { call(c: string, x: unknown): Promise<unknown> } }
        ).anur.call("inputs:add", a),
      {
        path: this.doc,
        text: at.text,
        section: { index: at.index, path: at.path },
        thread: null,
        files,
        links: [],
      },
    );
  }

  /** A thread's last reply, and the tools its agent called. */
  async replyOf(thread: string): Promise<{ text: string; tools: string[] }> {
    const t = (await this.threads()).find((x) => x.id === thread);
    const items = t?.items ?? [];
    return {
      text: items
        .filter((i) => i.kind === "message" && i.role === "agent")
        .map((i) => i.text ?? "")
        .join("\n"),
      tools: items.filter((i) => i.kind === "tool").map((i) => i.title ?? ""),
    };
  }

  /**
   * The message box's one picker under `scope`, as its menu lists it: each part by
   * the agent's name for it, what is picked, and every value offered. The models are
   * listed in the menu; each other choice is a row whose list opens beside it.
   */
  async picks(
    scope: string,
  ): Promise<{ menu: string; current: string | null; values: string[] }[]> {
    const button = this.win.locator(`${scope} .think-picks .panel-menu-button`);
    if ((await button.count()) === 0) return [];
    await button.click();
    await this.win.waitForTimeout(300);
    const part = (q: string) =>
      this.win.evaluate(
        (q) =>
          [...document.querySelectorAll(`${q} .panel-menu-part[aria-label]`)].map((p) => ({
            menu: p.getAttribute("aria-label") ?? "",
            current: p.querySelector('[aria-checked="true"]')?.getAttribute("data-value") ?? null,
            values: [...p.querySelectorAll("[data-value]")].map(
              (b) => b.getAttribute("data-value") ?? "",
            ),
          })),
        q,
      );
    const read = await part(scope);
    const rows = this.win.locator(`${scope} .panel-menu-row`);
    for (let i = 0; i < (await rows.count()); i++) {
      await rows.nth(i).click();
      await this.win.waitForTimeout(200);
      read.push(
        ...(await part(`${scope} .panel-menu`)).filter((p) => !read.some((r) => r.menu === p.menu)),
      );
    }
    await this.win.keyboard.press("Escape");
    await this.win.waitForTimeout(200);
    return read;
  }

  /** Picks a value in one part of that picker, as a person would, then closes it. */
  async pick(scope: string, menu: string, value: string): Promise<void> {
    await this.win.locator(`${scope} .think-picks .panel-menu-button`).click();
    await this.win.waitForTimeout(300);
    const item = this.win.locator(
      `${scope} .panel-menu-part[aria-label="${menu}"] [data-value="${value}"]`,
    );
    // Not the models: its list opens from its row.
    if ((await item.count()) === 0) {
      await this.win.locator(`${scope} .panel-menu-row`, { hasText: menu }).click();
      await this.win.waitForTimeout(200);
    }
    await item.click();
    await this.win.waitForTimeout(1500);
    await this.win.keyboard.press("Escape");
    await this.win.waitForTimeout(200);
  }

  async click(selector: string, text: string | RegExp, nth = 0): Promise<boolean> {
    const el = this.win.locator(selector, { hasText: text }).nth(nth);
    if ((await el.count()) === 0) return false;
    await el.click();
    await this.win.waitForTimeout(2500);
    return true;
  }

  /** Keys pressed where the focus already is, as in a box being named: no click first (31.5). */
  async keys(...combos: string[]): Promise<void> {
    for (const c of combos) await this.win.keyboard.press(c);
    await this.win.waitForTimeout(1500);
  }

  /** A command typed on a new line under a box and run with Return, as a person runs one now (31.12). */
  async command(section: string, word: string): Promise<void> {
    await this.select(section);
    await this.keys("Tab");
    await this.typeText(word);
    await this.keys("Enter");
  }

  /** Text typed where the focus is, a key at a time, as a person types it. */
  async typeText(text: string): Promise<void> {
    for (const ch of text) await this.win.keyboard.type(ch);
    await this.win.waitForTimeout(600);
  }

  async key(combo: string): Promise<void> {
    await this.win
      .locator(".map")
      .first()
      .click({ position: { x: 40, y: 300 } });
    await this.win.keyboard.press(combo);
    await this.win.waitForTimeout(1500);
  }

  // Waiting

  async threads(): Promise<ThreadLite[]> {
    return this.win.evaluate(async (doc) => {
      const w = window as unknown as {
        anurView?: { state: { doc: { toString(): string } } };
        anur: { call(c: string, a: unknown): Promise<{ threads: unknown[] }> };
      };
      const text = w.anurView?.state.doc.toString() ?? "";
      const r = await w.anur.call("thread:list", { path: doc, text });
      return r.threads as ThreadLite[];
    }, this.doc);
  }

  /** Until no thread runs and no planned action says Next, twice in a row. */
  async idle(ms = 1_500_000): Promise<number> {
    const start = Date.now();
    let calm = 0;
    while (Date.now() - start < ms) {
      await this.win.waitForTimeout(4000);
      const busy = (await this.threads().catch(() => [])).some((t) => t.busy);
      const next = await this.win.evaluate(() =>
        [...document.querySelectorAll(".map-action-waits")].some((e) => e.textContent === "Next"),
      );
      calm = !busy && !next ? calm + 1 : 0;
      if (calm >= 2) return Math.round((Date.now() - start) / 1000);
    }
    return -1;
  }

  // What a person sees

  think(): Promise<string> {
    return this.win.evaluate(
      () => document.querySelector<HTMLElement>("aside.right-sidebar")?.innerText ?? "",
    );
  }

  /** Each option row in Think: its text, and its name's lines (1 = one line). */
  optionRows(): Promise<
    { text: string; buttons: string[]; nameLines: number; labelLines: number }[]
  > {
    return this.win.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("aside.right-sidebar .think-offer")].map((o) => {
        const lines = (el: HTMLElement | null) => {
          if (!el) return 0;
          const lh = parseFloat(getComputedStyle(el).lineHeight) || 18;
          return Math.round(el.getBoundingClientRect().height / lh);
        };
        return {
          text: o.innerText.replace(/\s+/g, " ").trim(),
          buttons: [...o.querySelectorAll<HTMLElement>(".think-offer-actions button")].map((b) =>
            b.innerText.trim(),
          ),
          nameLines: lines(o.querySelector<HTMLElement>(".think-offer-name")),
          labelLines: lines(o.querySelector<HTMLElement>(".think-offer-head > .quiet")),
        };
      }),
    );
  }

  /** The faint tasks on the map, by name: what /plan and a chat's proposed work offer (31.12). */
  tasks(): Promise<string[]> {
    return this.win.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".map-option")]
        .filter((e) => e.querySelector(".map-mark.status"))
        .map((e) => e.querySelector(".map-box-name")?.textContent.trim() ?? ""),
    );
  }

  /** Hover a box or a faint line and press one of its buttons (Keep, Drop, Execute). */
  async press(box: string | RegExp, button: string, nth = 0): Promise<boolean> {
    await this.win.mouse.move(5, 5);
    const el = this.win.locator(".map-box, .map-option", { hasText: box }).nth(nth);
    if ((await el.count()) === 0) return false;
    await el.hover();
    await this.win.waitForTimeout(400);
    // Only the hovered box shows its buttons.
    const b = this.win.locator(".map-acts button:visible", { hasText: button }).first();
    if ((await b.count()) === 0) return false;
    await b.click();
    await this.win.waitForTimeout(2500);
    return true;
  }

  /** Where a section's box is on the map, in map units (not moved by Fit or zoom). */
  boxAt(section: string): Promise<{ x: number; y: number } | null> {
    return this.win.evaluate((name) => {
      const el = [...document.querySelectorAll<HTMLElement>(".map-box[data-section]")].find(
        (e) => e.innerText.trim().split("\n")[0] === name,
      );
      return el ? { x: parseFloat(el.style.left), y: parseFloat(el.style.top) } : null;
    }, section);
  }

  /** Each add-dot's gap from its box's outer side, in pixels: above 0 is clear of the box. */
  handleGaps(box: string): Promise<number[]> {
    return this.win.evaluate((sel) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return [];
      const r = el.getBoundingClientRect();
      return [...el.querySelectorAll<HTMLElement>(".map-handle")].map((h) => {
        const c = h.getBoundingClientRect();
        return h.classList.contains("left") ? r.left - c.right : c.left - r.right;
      });
    }, box);
  }

  /** Any notice on screen saying what the agent's edit did. */
  toasts(): Promise<string[]> {
    return this.win.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".notice, .notice-bar, [role=status]")]
        .map((n) => n.innerText.trim())
        .filter((t) => /agent's edit/i.test(t)),
    );
  }

  /** Pairs of map pieces that cover each other: boxes, choice cards, pills and folds. */
  overlaps(): Promise<string[]> {
    return this.win.evaluate(() => {
      const els = [
        ...document.querySelectorAll<HTMLElement>(".map-box, .map-option, .map-fold"),
      ].filter((e) => e.offsetParent !== null);
      const rects = els.map((e) => ({
        r: e.getBoundingClientRect(),
        name: e.innerText.replace(/\s+/g, " ").trim().slice(0, 40),
        el: e,
      }));
      const out: string[] = [];
      for (let i = 0; i < rects.length; i++)
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i];
          const b = rects[j];
          if (!a || !b || a.el.contains(b.el) || b.el.contains(a.el)) continue;
          const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
          const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (w > 4 && h > 4) out.push(`${a.name} / ${b.name}`);
        }
      return out;
    });
  }

  // What's on disk

  file(name = this.doc): Promise<string> {
    return readFile(path.join(this.space, name), "utf8");
  }

  async docs(): Promise<string[]> {
    return (await readdir(this.space)).filter((f) => !f.startsWith(".")).sort();
  }

  /** Every line of every .jsonl under .anur/<sub>, parsed. */
  async lines(sub: string): Promise<Record<string, unknown>[]> {
    const out: Record<string, unknown>[] = [];
    const walk = async (dir: string): Promise<void> => {
      for (const f of await readdir(dir).catch(() => [])) {
        const p = path.join(dir, f);
        if ((await stat(p)).isDirectory()) await walk(p);
        else if (f.endsWith(".jsonl"))
          for (const l of (await readFile(p, "utf8")).split("\n"))
            if (l.trim()) out.push(JSON.parse(l) as Record<string, unknown>);
      }
    };
    await walk(path.join(this.space, ".anur", sub));
    return out;
  }

  /** The folder as the eval left it, for a person to open after. */
  async keep(to: string): Promise<void> {
    await cp(this.space, to, { recursive: true });
  }
}
