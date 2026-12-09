import type { ThreadView } from "../../../shared/ipc-contract.ts";

/**
 * The runs (Execute, Fact-check) started while voice mode is on, as the voice
 * chat is told them and as the person is told when one ends: each run is a chat
 * of its own, and this is how word of it comes back to the one being talked to.
 * Worked out here from the chats, not left to the agent to remember.
 */
export type RunNow = {
  id: string;
  /** The box it runs on. */
  task: string;
  state: "working" | "done" | "needs" | "failed" | "stopped";
  /** What its agent reported, or what it waits on; one line. */
  note: string;
};

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 160);

export function runsSince(threads: readonly ThreadView[], since: string): RunNow[] {
  return threads
    .filter((t) => t.purpose !== null && (t.startedAt ?? "") >= since)
    .sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""))
    .map((t) => {
      const a = t.action;
      const working = t.busy || !a || a.state === "running";
      const kind = a?.outcome?.kind;
      // Its agent's own word on how it ended counts over the bare state: "done" that needs the person isn't done.
      const state: RunNow["state"] = working
        ? "working"
        : a.state === "needs" || kind === "needs_you"
          ? "needs"
          : a.state === "failed" || kind === "blocked"
            ? "failed"
            : a.state === "stopped"
              ? "stopped"
              : "done";
      return {
        id: t.id,
        task: t.path?.at(-1) ?? t.title,
        state,
        note: working ? "" : oneLine(a.outcome?.note || a.detail),
      };
    });
}

const WORD: Record<RunNow["state"], string> = {
  working: "still working",
  done: "done",
  needs: "waiting on the person",
  failed: "couldn't finish",
  stopped: "stopped",
};

/** For the voice chat's agent: one line a run. Empty with none. */
export const runsLine = (runs: readonly RunNow[]): string =>
  runs
    .map((r) => `"${r.task}": ${WORD[r.state]}${r.note ? ` (${r.note})` : ""}`)
    .join("; ")
    .slice(0, 2000);

/**
 * What to say aloud now: the runs that have stopped working since `was`, in a
 * sentence each, or one for several that are simply done. `was` is brought up to date.
 */
export function runNews(was: Map<string, RunNow["state"]>, runs: readonly RunNow[]): string[] {
  const ended = runs.filter((r) => r.state !== "working" && was.get(r.id) !== r.state);
  // A run first seen already over (the map opened on it) is not news.
  const news = ended.filter((r) => was.get(r.id) === "working");
  for (const r of runs) was.set(r.id, r.state);
  const done = news.filter((r) => r.state === "done");
  const rest = news.filter((r) => r.state !== "done");
  const said: string[] = [];
  if (done.length === 1) said.push(`${done[0]?.task ?? ""} is done.`);
  else if (done.length > 1)
    said.push(
      `${done
        .map((r) => r.task)
        .join(", ")
        .replace(/, ([^,]*)$/, " and $1")} are done.`,
    );
  for (const r of rest)
    said.push(
      r.state === "needs"
        ? `${r.task} needs you.`
        : r.state === "stopped"
          ? `${r.task} was stopped.`
          : `${r.task} couldn't finish.`,
    );
  return said;
}
