/**
 * The Video plugin (standard, by Anur): a short video that explains the page
 * in front. The person's own agent proposes a script (script.ts) saying what
 * the doc means, Anur's voice speaks it chunk by chunk (narration.ts), and a
 * renderer draws the frames. Its panel (Mock - Plugin Panel on the Left,
 * frames B) is ready, making or done.
 */
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  PanelPiece,
  PluginContext,
  PluginInstance,
  PluginPage,
} from "../../../packages/core/src/index.ts";
import { captions } from "./captions.ts";
import {
  GAPS,
  joinWavs,
  SPOKEN_GAPS,
  spread,
  timeline,
  trimQuiet,
  wavSeconds,
  type Timeline,
} from "./narration.ts";
import { estimateTokens, readAnswer, scriptPrompt } from "./propose.ts";
import { kitMissing, renderWithKit } from "./render.ts";
import { registerKinds } from "./scenes.ts";
import { checkScript, mostlyCards, type Script } from "./script.ts";
import {
  beside,
  defaultBase,
  madeBefore,
  newVideoPath,
  pageName,
  videoFolder,
  type Made,
} from "./store.ts";

export type ProposeInput = {
  page: string;
  text: string;
  seconds: number;
  /** How the person wants their videos, in their own words. */
  style?: string;
  /** Who writes it, as the panel's picker kept it; the agent a new chat would run on when left out. */
  pick?: string;
  /** What was wrong with its last script, when it's asked again. */
  problems?: string[];
};
export type RenderJob = {
  script: Script;
  timeline: Timeline;
  /** The narration as one WAV, or null for a silent video. */
  audio: string | null;
  out: string;
  onProgress(done: number): void;
  signal: AbortSignal;
};

/** What a video is made with: Anur's voice, the person's agent and the video maker. Tests bring their own. */
export type Needs = {
  /** One line spoken as a WAV, or null when the voice is off. */
  speak(text: string): Promise<Uint8Array | null>;
  voiceReady(): Promise<boolean>;
  /** The agent's script for a page, unchecked. */
  propose(input: ProposeInput): Promise<unknown>;
  /** Writes the MP4 at `out`. */
  render(job: RenderJob): Promise<void>;
  /** Why a video can't be drawn here, as a sentence; null when it can. */
  renderReady?(): Promise<string | null>;
};

/** A script's wait for the agent: a long doc and a three-minute video take a while. */
const ASK_MS = 240_000;

/** What a video is made with in the app: the context's voice and agent, and the video maker on this Mac. */
export function needsFrom(ctx: PluginContext): Needs {
  return {
    speak: (text) => ctx.voice.speak(text),
    voiceReady: () => ctx.voice.ready(),
    propose: async (input) => {
      const answer = await ctx.ask(scriptPrompt(input), {
        timeoutMs: ASK_MS,
        ...(input.pick ? { pick: input.pick } : {}),
      });
      if (answer === null)
        throw new Error("your agent didn't answer. Check it's connected, then try again.");
      return readAnswer(answer);
    },
    render: renderWithKit(),
    renderReady: () => kitMissing(),
  };
}

type View =
  | { at: "ready" }
  | {
      at: "making";
      page: string;
      step: 0 | 1 | 2 | 3;
      narration: boolean;
      voiced: [number, number];
      drawn: number;
    }
  | { at: "done"; file: string; page: string; title: string };

/** A sentence to show the person, not a fault. */
class Said extends Error {}

/** The beat being voiced, counted from 1, and how many there are. */
const speaking = ([done, of]: [number, number]) => [Math.min(done + 1, of), of];

type Step = Extract<PanelPiece, { type: "steps" }>["steps"][number];

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function activate(
  ctx: PluginContext,
  opts: { needs?: Partial<Needs>; base?: string } = {},
): PluginInstance {
  const needs = opts.needs ?? needsFrom(ctx);
  registerKinds();
  const folder = videoFolder(opts.base ?? defaultBase(), ctx.folder);
  let view: View = { at: "ready" };
  let notes: string[] = [];
  let made: Made[] = [];
  let job: AbortController | null = null;
  /** The page in front's size in characters, read once per page, for the token estimate. */
  let size: { path: string; chars: number } | null = null;

  const narrationOn = () => ctx.setting<boolean>("narration");
  const missing = () => {
    const out: string[] = [];
    if (!needs.propose) out.push("Anur can't ask your agent for a script here yet.");
    if (!needs.render) out.push("Anur can't draw videos here yet.");
    if (narrationOn() && (!needs.speak || !needs.voiceReady))
      out.push("Anur's voice isn't here yet. Turn Narration off for a silent video.");
    return out;
  };

  const noteRows = (): PanelPiece[] =>
    notes.slice(0, 5).map((n) => ({ type: "text", value: cut(n, 400) }));
  const list = (): PanelPiece[] => {
    const rows = made
      .filter((m) => m.file.length <= 400)
      .slice(0, 100)
      .map((m) => ({ id: m.file, label: cut(m.label, 120), detail: m.detail }));
    return rows.length ? [{ type: "list", title: "Earlier videos", action: "open", rows }] : [];
  };

  const status = () => {
    if (view.at !== "making") return null;
    const [n, of] = speaking(view.voiced);
    const words = [
      "writing the script",
      `voicing ${String(n)} of ${String(of)}`,
      `drawing the frames ${String(Math.round(view.drawn * 100))}%`,
      "joining",
    ][view.step];
    return `Video: ${words ?? ""}`;
  };

  function draw() {
    const pieces: PanelPiece[] = [];
    if (view.at === "making") {
      const v = view;
      const state = (i: number): Step["state"] =>
        i < v.step ? "done" : i === v.step ? "now" : "todo";
      const voicing = { label: "Voicing", state: state(1) };
      const steps: Step[] = [
        { label: v.step > 0 ? "Script written" : "Writing the script", state: state(0) },
        ...(!v.narration
          ? []
          : v.step === 1
            ? [{ ...voicing, detail: speaking(v.voiced).map(String).join(" of ") }]
            : [voicing]),
        { label: "Drawing the frames", state: state(2) },
        { label: "Joining", state: state(3) },
      ];
      const progress = [0, 0.2, 0.5, 0.9][v.step] ?? 0;
      const within =
        v.step === 1
          ? (v.voiced[0] / Math.max(1, v.voiced[1])) * 0.3
          : v.step === 2
            ? v.drawn * 0.4
            : 0;
      pieces.push(
        { type: "text", value: "Generating video" },
        {
          type: "steps",
          steps,
          progress: Math.min(1, progress + within),
        },
        { type: "buttons", buttons: [{ action: "stop", label: "Stop" }] },
      );
      ctx.panel(pieces);
      ctx.status({
        text: status() ?? "Video",
        tone: "busy",
        actions: [{ id: "stop", label: "Stop" }],
      });
      return;
    }
    if (view.at === "done") {
      pieces.push(
        ...noteRows(),
        { type: "media", kind: "video", file: view.file, label: cut(view.title, 80) },
        {
          type: "buttons",
          buttons: [
            { action: "reveal", label: "Show in Finder" },
            { action: "again", label: "Generate again" },
          ],
        },
        // The way back to the options, for a video of the page in front.
        { type: "buttons", buttons: [{ action: "new", label: "New video" }] },
        ...list(),
      );
      ctx.panel(pieces);
      return;
    }
    const page = ctx.page();
    const cant = missing();
    const seconds = Number(ctx.setting<string>("length")) || 15;
    // The page is named on the page itself; the panel says only what a video of it costs.
    const tokens =
      page && size?.path === page.path
        ? `About ${estimateTokens(size.chars, seconds).toLocaleString("en-US")} tokens`
        : null;
    pieces.push(
      ...noteRows(),
      ...(page ? [] : [{ type: "text" as const, value: "Open a page to generate a video of it." }]),
      { type: "setting", key: "length" },
      { type: "setting", key: "narration", needs: "voice" },
      { type: "agent", key: "model" },
      { type: "setting", key: "style" },
      ...cant.map((c): PanelPiece => ({ type: "text", value: c })),
      ...(page && cant.length === 0
        ? [
            {
              type: "buttons" as const,
              buttons: [{ action: "make", label: "Generate video", primary: true }],
            },
            ...(tokens ? [{ type: "text" as const, value: tokens }] : []),
          ]
        : []),
      ...list(),
    );
    ctx.panel(pieces);
  }

  /** Reads how long the page in front is, once, so the estimate can be shown. */
  async function measure() {
    const page = ctx.page();
    if (!page || size?.path === page.path) return;
    const chars = await page.read().then(
      (t) => t.length,
      () => null,
    );
    if (chars === null || ctx.page()?.path !== page.path) return;
    size = { path: page.path, chars };
    if (view.at === "ready") draw();
  }

  async function refresh() {
    made = await madeBefore(folder);
    draw();
    await measure();
  }

  /** The agent's script, asked again once with what was wrong. */
  async function propose(page: PluginPage, seconds: number, signal: AbortSignal): Promise<Script> {
    const ask = needs.propose;
    if (!ask) throw new Said("Anur can't ask your agent for a script here yet.");
    const text = await page.read();
    const style = ctx.setting<string>("style").trim();
    const pick = ctx.setting<string>("model");
    const input = {
      page: page.path,
      text,
      seconds,
      ...(style ? { style } : {}),
      ...(pick ? { pick } : {}),
    };
    let checked = checkScript(await ask(input), { text, seconds });
    // A script that holds up but is a deck of cards is asked again too; a second one is taken as it is.
    const cards = checked.ok ? mostlyCards(checked.script) : null;
    if ((!checked.ok || cards) && !signal.aborted) {
      const problems = checked.ok ? [cards ?? ""] : checked.problems;
      // The second is taken with its too-long text cut to fit: a few characters don't cost the video.
      const again = checkScript(await ask({ ...input, problems }), { text, seconds, clip: true });
      if (again.ok || !checked.ok) checked = again;
    }
    if (!checked.ok)
      throw new Said(
        ["Your agent's script didn't hold up, twice:", ...checked.problems].join("\n"),
      );
    return checked.script;
  }

  /** Makes a video: from a new script for the page in front, or again from a saved one into `out`. */
  async function make(from: { page: PluginPage } | { script: Script; out: string; page: string }) {
    const controller = new AbortController();
    job?.abort();
    job = controller;
    const { signal } = controller;
    const mine = () => job === controller;
    const stopped = () => {
      if (signal.aborted) throw new Said("");
    };
    const before = view;
    const pageLabel = "script" in from ? from.page : pageName(from.page.path);
    const narration = narrationOn();
    const making = {
      at: "making" as const,
      page: pageLabel,
      step: 0 as 0 | 1 | 2 | 3,
      narration,
      voiced: [0, 0] as [number, number],
      drawn: 0,
    };
    const show = () => {
      if (mine()) {
        view = { ...making };
        draw();
      }
    };
    notes = [];
    let temp: string | null = null;
    try {
      if (narration && !(await needs.voiceReady?.()))
        throw new Said("Anur's voice is off. Turn it on, or turn Narration off.");
      const render = needs.render;
      if (!render) throw new Said("Anur can't draw videos here yet.");
      const cant = await needs.renderReady?.();
      if (cant) throw new Said(cant);
      show();
      const seconds = Number(ctx.setting<string>("length")) || 15;
      const script = "script" in from ? from.script : await propose(from.page, seconds, signal);
      stopped();

      let lengths: number[][] | undefined;
      let audio: Uint8Array | null = null;
      if (narration) {
        const speak = needs.speak;
        if (!speak)
          throw new Said("Anur's voice isn't here yet. Turn Narration off for a silent video.");
        making.step = 1;
        making.voiced = [0, script.beats.length];
        show();
        // A beat is spoken whole, as one sentence; its chunks share its length.
        const wavs: Uint8Array[][] = [];
        lengths = [];
        for (const beat of script.beats) {
          const wav = await speak(beat.say);
          stopped();
          if (!wav)
            throw new Said(
              "Anur's voice went off while voicing. Turn it on and generate it again.",
            );
          const line = trimQuiet(wav);
          wavs.push([line]);
          lengths.push(spread(beat.chunks, wavSeconds(line)));
          making.voiced = [making.voiced[0] + 1, making.voiced[1]];
          show();
        }
        audio = joinWavs(wavs, SPOKEN_GAPS);
      }
      const t = timeline(script.beats, lengths, narration ? SPOKEN_GAPS : GAPS);

      await mkdir(folder, { recursive: true });
      temp = await mkdtemp(path.join(folder, ".making-"));
      const files = {
        mp4: path.join(temp, "video.mp4"),
        json: path.join(temp, "video.json"),
        vtt: path.join(temp, "video.vtt"),
      };
      const wav = path.join(temp, "narration.wav");
      if (audio) await writeFile(wav, audio);
      await writeFile(files.json, `${JSON.stringify(script, null, 2)}\n`);
      await writeFile(files.vtt, captions(t));
      making.step = 2;
      show();
      await render({
        script,
        timeline: t,
        audio: audio ? wav : null,
        out: files.mp4,
        signal,
        onProgress: (done) => {
          // The frames are drawn; what's left is joining them with the sound.
          making.drawn = Math.max(0, Math.min(1, done));
          if (making.drawn >= 1) making.step = 3;
          show();
        },
      });
      stopped();
      const stem =
        "script" in from ? from.out.replace(/\.mp4$/, "") : newVideoPath(folder, from.page.path);
      // The video last, so "Earlier videos" never lists one without its script.
      await rename(files.json, `${stem}.json`);
      await rename(files.vtt, `${stem}.vtt`);
      await rename(files.mp4, `${stem}.mp4`);
      if (mine()) view = { at: "done", file: `${stem}.mp4`, page: pageLabel, title: script.title };
    } catch (e) {
      if (mine() && !signal.aborted) {
        view = before.at === "done" ? before : { at: "ready" };
        const message = e instanceof Error ? e.message : String(e);
        notes =
          e instanceof Said ? message.split("\n") : [`Couldn't generate the video: ${message}`];
      }
    } finally {
      if (temp) await rm(temp, { recursive: true, force: true });
      if (mine()) {
        job = null;
        ctx.status(null);
        await refresh();
      }
    }
  }

  async function open(file: string) {
    try {
      const script = JSON.parse(await readFile(beside(file, ".json"), "utf8")) as Script;
      const label = made.find((m) => m.file === file)?.label ?? path.basename(file, ".mp4");
      view = { at: "done", file, page: label, title: script.title };
      notes = [];
    } catch {
      view = { at: "ready" };
      notes = ["That video is gone, or its script is."];
    }
    await refresh();
  }

  const stopPage = ctx.onPage(() => {
    if (view.at === "making") return;
    view = { at: "ready" };
    notes = [];
    draw();
    void measure();
  });
  void refresh();

  return {
    actions: {
      make: () => {
        const page = ctx.page();
        if (!page || job) return Promise.resolve(undefined);
        void make({ page });
        return Promise.resolve(undefined);
      },
      again: async () => {
        if (view.at !== "done" || job) return undefined;
        const { file, page } = view;
        const raw: unknown = await readFile(beside(file, ".json"), "utf8")
          .then((s) => JSON.parse(s) as unknown)
          .catch(() => null);
        const checked = checkScript(raw, { text: "", seconds: Infinity, clip: true });
        if (!checked.ok) {
          notes = ["This video's script is gone or broken, so it can't be generated again."];
          draw();
          return undefined;
        }
        void make({ script: checked.script, out: file, page });
        return undefined;
      },
      stop: () => {
        job?.abort();
        job = null;
        view = { at: "ready" };
        notes = [];
        ctx.status(null);
        draw();
        return Promise.resolve(undefined);
      },
      new: () => {
        if (view.at !== "done" || job) return Promise.resolve(undefined);
        view = { at: "ready" };
        notes = [];
        draw();
        void measure();
        return Promise.resolve(undefined);
      },
      reveal: async () => {
        if (view.at !== "done") return undefined;
        const r = await ctx.run("open", ["-R", view.file]);
        if (r.code !== 0) {
          notes = ["Finder couldn't show the video."];
          draw();
        }
        return undefined;
      },
      open: async (file) => {
        if (file && !job) await open(file);
        return undefined;
      },
    },
    settingsChanged: () => {
      if (view.at === "ready") draw();
    },
    stop: () => {
      job?.abort();
      stopPage();
    },
  };
}
