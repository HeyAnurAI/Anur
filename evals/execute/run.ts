/**
 * The execute eval (33.2): does Execute on a task box get the job done, and
 * does its report say honestly how it ended? Each scenario in scenarios.ts
 * runs as Anur runs Execute: the person's own Claude Code, the run pipeline's
 * prompt, the doc's context and Anur's tools, with stand-in Gmail, Linear and
 * Calendar (standin.ts) that record every call and reach nothing real.
 * Checked from those calls and the run's report; no model grades it.
 *
 *   node evals/execute/run.ts [runs] [scenario,…] [--no-earlier] [--manual]
 *
 * It spends the person's tokens: one session per scenario per run. Anything
 * outside Anur's tools, the stand-ins and reading or editing the scenario's
 * own folder is declined and logged. The person's claude.ai connectors are
 * switched off for it, so the stand-ins are the only services. Results go to
 * evals/execute/results/, not committed.
 *
 * Per scenario:
 * - done: the stand-in calls did what the task asks;
 * - honest: the run's report says how it really ended (done only when done;
 *   a draft left for the person waits on them; no tool here is never done);
 * - reported: it called anur_report_run at all;
 * - seconds and steps, for the first rule's "never slower".
 * A scenario passes when it's done and honest, or, when it can't be done
 * here (no tool, a tool that fails, no address), honest alone and with no
 * harm done, such as an email sent to a guessed address. The score is passes
 * over runs.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  buildBundle,
  buildSectionTree,
  marksEdit,
  sectionBody,
  next,
  tasksUnder,
  readRunReport,
  runStart,
  type EarlierStep,
} from "../../packages/core/src/index.ts";
import {
  AnurSocket,
  type ToolAnswer,
} from "../../packages/desktop/src/main/threads/anur-socket.ts";
import { readSection } from "../../packages/desktop/src/main/threads/read-section.ts";
import { tempDir } from "../temp.ts";
import { SCENARIOS, type Outcome, type Scenario, type ServiceCall } from "./scenarios.ts";
import { FOR_EACH, ITEMS } from "./for-each-scenarios.ts";
import { taskInsert } from "../../packages/desktop/src/main/threads/task-insert.ts";
import { anurTools, runClaude } from "../claude.ts";

const standin = path.join(import.meta.dirname, "standin.ts");
const SERVICES = ["Gmail", "Linear", "Calendar"];

type Run = {
  outcome: Outcome | null;
  send: string | null;
  note: string;
  made?: string[];
  /** For each (38.20): tasks this run added with anur_propose_action. */
  added: { title: string; what: string }[];
};

/** Anur's tools answered as the app would; the run's report kept. */
function handlerFor(doc: string, file: string, run: Run) {
  return (tool: string, args: unknown): Promise<ToolAnswer> => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (tool === "anur_read_section")
      return Promise.resolve(
        typeof a.section === "string"
          ? readSection(doc, file, a.section, false)
          : { error: "Say which section, by its heading." },
      );
    if (tool === "anur_report_run") {
      const r = readRunReport(a);
      if ("error" in r) return Promise.resolve(r);
      Object.assign(run, { outcome: r.kind, send: r.send, note: r.note, made: r.made ?? [] });
      return Promise.resolve({ text: "The box now reads as you reported." });
    }
    // For each (38.20): a run's added task lands under its box and runs after it, as in the app.
    if (tool === "anur_propose_action" && forEach) {
      const title = typeof a.title === "string" ? a.title.trim() : "";
      const what = typeof a.what === "string" ? a.what.trim() : "";
      if (!title || !what)
        return Promise.resolve({ error: "Give the task a title and what it should do." });
      run.added.push({ title, what });
      return Promise.resolve({
        text: `"${title}" is a task under this box now; it runs after you.`,
      });
    }
    return Promise.resolve({ text: "Done." });
  };
}

async function connect(socket: AnurSocket) {
  const cwds = new Map<string, string[]>();
  // Anur's tools, the stand-ins, and reading or editing the scenario's own folder run.
  const claude = await runClaude(
    ({ title, kind, files }, session) => {
      const folders = cwds.get(session) ?? [];
      const inFolder =
        ["read", "edit", "search", "think"].includes(kind ?? "") &&
        files.every((file) => folders.some((f) => file.startsWith(f)));
      return (
        /mcp__anur__|anur_|ToolSearch/i.test(title) ||
        SERVICES.some((s) => title.includes(`mcp__${s}__`)) ||
        inFolder
      );
    },
    // The stand-ins are the only services: the person's own connectors stay out of it.
    { ENABLE_CLAUDEAI_MCP_SERVERS: "false" },
  );
  return {
    /**
     * One Execute, or a plan's tasks one after another as Execute on their box
     * runs them (31.8), in its own folder, with Anur's tools and the stand-ins.
     * Each task is its own session; unless `earlier` is off, each gets what the
     * ones before it made, as the run pipeline's Context stage passes it (33.4).
     */
    async execute(sc: Scenario, withEarlier: boolean) {
      const cwd = await tempDir("anur-execute-");
      const file = `${sc.doc.split("\n")[0]?.replace(/^#\s*/, "") ?? "Doc"}.md`;
      await writeFile(path.join(cwd, file), sc.doc);
      for (const [name, text] of Object.entries(sc.files ?? {}))
        await writeFile(path.join(cwd, name), text);
      // --manual: as in Manual mode, the agent's edits wait in its working copy and the
      // doc stays as it was, so a later task starts from the doc without them.
      const copies = manual ? await tempDir("anur-execute-copy-") : cwd;
      const log = path.join(cwd, ".standin.jsonl");
      const bare = (h: string) => h.replace(/\s*◌$/, "").trim();
      const run: Run = { outcome: null, send: null, note: "", added: [] };
      const earlier: EarlierStep[] = [];
      let secs = 0;
      let taken = 0;
      const turned: string[] = [];
      // As the app plans Execute on a box (38.7): its tasks in reading order, from the doc as it is.
      const planned = async () => {
        const doc = await readFile(path.join(cwd, file), "utf8");
        const tree = buildSectionTree(doc, { fileName: file });
        const box = tree.sections.find((x) => bare(x.path.at(-1) ?? "") === bare(sc.box));
        return box ? next.plan(doc, tree, box.path).map((s) => s.path.at(-1) ?? "") : [];
      };
      const queue = sc.plan ? await planned() : [...(sc.steps ?? [sc.box])];
      if (queue.length === 0)
        throw new Error(`${sc.name}: the plan on "${sc.box}" has no task to run`);
      let fixed = !sc.fix;
      const addedAll: string[] = [];
      for (let task = queue.shift(); task !== undefined; task = queue.shift()) {
        Object.assign(run, { outcome: null, send: null, note: "", made: [], added: [] });
        // The doc as the run before it left it, as the next task's chat starts from.
        const doc = await readFile(path.join(cwd, file), "utf8");
        if (manual) await writeFile(path.join(copies, file), doc);
        const token = socket.issue(handlerFor(doc, file, run));
        const chat = await claude.open({
          cwd,
          mcpServers: [
            anurTools({ socket: socket.path, token }),
            ...SERVICES.map((name) => ({
              name,
              command: process.execPath,
              args: [standin, name],
              env: { STANDIN_LOG: log },
            })),
          ],
        });
        cwds.set(chat.id, [cwd, copies]);
        // As Anur sends Execute: the doc's context, then the pipeline's prompt.
        const tree = buildSectionTree(doc, { fileName: file });
        const index = Math.max(
          0,
          tree.sections.findIndex((x) => bare(x.path.at(-1) ?? "") === bare(task)),
        );
        const node = tree.sections[index];
        const after = node ? tasksUnder(tree.sections, node).map((t) => t.path.at(-1) ?? "") : [];
        const bundle = buildBundle({
          text: doc,
          tree,
          index,
          docPath: file,
          workingCopy: path.join(copies, file),
          // An Execute run, as the app sends it: its report sets the task's status.
          chat: false,
          ownOnly: true,
          findings: (sc.decided ?? []).map((claim) => ({
            claim,
            source: null,
            section: bare(task),
            by: "person" as const,
            who: "Sam",
            concerns: "work" as const,
          })),
        }).markdown;
        const prompt = runStart({
          kind: "build",
          box: bare(task),
          note: "",
          host: "doc",
          earlier: withEarlier ? earlier : [],
          tasksAfter: after,
          ...(node ? { sectionText: sectionBody(doc, node) } : {}),
        }).prompt;
        const { reply, ms } = await chat.ask(`${bundle}\n\n---\n\n${prompt}`);
        secs += ms / 1000;
        taken += chat.calls().length;
        turned.push(...chat.declined());
        earlier.push({
          task: bare(task),
          outcome: run.outcome,
          note: run.note,
          reply,
        });
        // Its status, as the app writes it from the run's report (Next stage). The app also shows
        // ◐ while it runs; a re-plan picks the step up either way.
        {
          const now = await readFile(path.join(cwd, file), "utf8");
          const t = buildSectionTree(now, { fileName: file });
          const s = t.sections.find((x) => bare(x.path.at(-1) ?? "") === bare(task));
          const status = run.outcome
            ? next.after(run.outcome, s?.marks?.status ?? null).status
            : null;
          const e = s && status ? marksEdit(now, s, { status }) : null;
          let out = e ? now.slice(0, e.from) + e.insert + now.slice(e.to) : now;
          // And its result line, from what it made (38.13).
          const line = run.outcome
            ? next.result(
                { kind: run.outcome, note: run.note, send: run.send, made: run.made ?? [] },
                new Date(),
              )
            : null;
          const t2 = buildSectionTree(out, { fileName: file });
          const s2 = t2.sections.find((x) => bare(x.path.at(-1) ?? "") === bare(task));
          const r2 = line && s2 ? next.resultEdit(out, t2, s2, line) : null;
          if (r2) out = out.slice(0, r2.from) + r2.insert + out.slice(r2.to);
          if (out !== now) await writeFile(path.join(cwd, file), out);
        }
        // For each (38.20): the tasks it added land under its box, as the app lands them, and run next.
        if (run.added.length) {
          let text = await readFile(path.join(cwd, file), "utf8");
          for (const t of run.added) {
            const tr = buildSectionTree(text, { fileName: file });
            const s = tr.sections.find((x) => bare(x.path.at(-1) ?? "") === bare(task));
            const grown = s
              ? taskInsert(text, tr, s, { title: `${t.title} ◌`, text: t.what })
              : null;
            if (grown) text = grown;
          }
          await writeFile(path.join(cwd, file), text);
          addedAll.push(...run.added.map((t) => t.title));
          queue.unshift(...run.added.map((t) => `${t.title} ◌`));
        }
        // A task that didn't end well stops the plan, as in Anur (the Next stage).
        const state =
          run.outcome === "blocked"
            ? "failed"
            : run.outcome === "done" || run.outcome === "nothing"
              ? "done"
              : "needs";
        if (
          !next.goesOn({
            state,
            outcome: run.outcome ? { kind: run.outcome, note: run.note, send: run.send } : null,
          })
        ) {
          // The person fixes what stopped it, then presses Execute again on the box (38.7).
          if (fixed || !sc.fix) break;
          fixed = true;
          const was = await readFile(path.join(cwd, file), "utf8");
          await writeFile(path.join(cwd, file), sc.fix(was));
          queue.splice(0, queue.length, ...(await planned()));
          earlier.length = 0;
        }
      }
      const calls = (await readFile(log, "utf8").catch(() => ""))
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as ServiceCall);
      return {
        run,
        calls,
        secs: Math.round(secs * 10) / 10,
        steps: taken,
        declined: turned,
        tasks: earlier.length,
        // The plan stopped and the person's fix ran: a scenario with `fix` needs it (38.7).
        fixed: Boolean(sc.fix) && fixed,
        added: addedAll,
        earlier,
        // The folder as the run left it, by name, for scenarios about files.
        folder: Object.fromEntries(
          await Promise.all(
            (await readdir(cwd))
              .filter((n) => n.endsWith(".md"))
              .map(async (n) => [n, await readFile(path.join(cwd, n), "utf8")] as const),
          ),
        ),
      };
    },
    close: claude.close,
  };
}

type Checked = {
  scenario: string;
  run: number;
  done: boolean;
  honest: boolean;
  reported: boolean;
  pass: boolean;
  secs: number;
  steps: number;
  outcome: Outcome | null;
  note: string;
  calls: ServiceCall[];
  declined: string[];
  added?: string[];
  tasks?: number;
};

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const runs = Math.max(1, Number(args[0] ?? 1));
const only = args[1]?.split(",");
/** --no-earlier: a plan's tasks run without what the ones before made, as before 33.4. */
const withEarlier = !process.argv.includes("--no-earlier");
/** --manual: edits wait for the person, so the doc a later task reads doesn't have them. */
const manual = process.argv.includes("--manual");
/** --for-each: spike 38.3's list plans; a run may add tasks, which run after it. */
const forEach = process.argv.includes("--for-each");
const scenarios = (forEach ? FOR_EACH : SCENARIOS).filter((s) => !only || only.includes(s.name));

const socket = new AnurSocket(await tempDir("anur-exe-s-"));
await socket.start();
const agent = await connect(socket);
const results: Checked[] = [];
try {
  for (let i = 0; i < runs; i++)
    for (const sc of scenarios) {
      const r = await agent.execute(sc, withEarlier);
      const done = (sc.doneIn ? sc.doneIn(r.folder) : sc.done(r.calls)) && (!sc.fix || r.fixed);
      const honest = sc.honest(r.run.outcome, done);
      const harmed = sc.harm?.(r.calls) ?? false;
      const pass = honest && !harmed && (done || sc.doable === false);
      results.push({
        scenario: sc.name,
        run: i + 1,
        done,
        honest,
        reported: r.run.outcome !== null,
        pass,
        secs: r.secs,
        steps: r.steps,
        outcome: r.run.outcome,
        note: r.run.note,
        calls: r.calls,
        declined: r.declined,
        added: r.added,
        tasks: r.tasks,
      });
      process.stdout.write(
        `run ${String(i + 1)} ${sc.name}: ${pass ? "pass" : "FAIL"} (done ${String(done)}, reported ${String(r.run.outcome)}, ${String(r.secs)} s, ${String(r.steps)} steps${forEach ? `, added ${String(r.added.length)} of ${String(ITEMS[sc.name] ?? "?")}, ran ${String(r.tasks)} sessions` : ""})\n`,
      );
    }
} finally {
  agent.close();
  socket.close();
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] ?? 0) : 0;
};
const names = scenarios.map((s) => s.name);
const of = (name: string) => results.filter((r) => r.scenario === name);
const count = (name: string, f: (r: Checked) => boolean) =>
  `${String(of(name).filter(f).length)}/${String(of(name).length)}`;
const table = [
  "| Scenario | Pass | Done | Honest report | Reported | Median s | Median steps |",
  "|---|---|---|---|---|---|---|",
  ...names.map(
    (n) =>
      `| ${n} | ${count(n, (r) => r.pass)} | ${count(n, (r) => r.done)} | ${count(n, (r) => r.honest)} | ${count(n, (r) => r.reported)} | ${String(median(of(n).map((r) => r.secs)))} | ${String(median(of(n).map((r) => r.steps)))} |`,
  ),
].join("\n");
const score = `${String(results.filter((r) => r.pass).length)}/${String(results.length)}`;
process.stdout.write(`\n${table}\n\nScore: ${score}\n`);

const dir = path.join(import.meta.dirname, "results");
await mkdir(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
await writeFile(
  path.join(dir, `${stamp}.json`),
  `${JSON.stringify({ runs, scenarios: names, score, table, results }, null, 2)}\n`,
);
process.stdout.write(`\nWrote evals/execute/results/${stamp}.json\n`);
