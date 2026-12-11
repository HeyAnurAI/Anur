/**
 * Every usage event Anur sends, and its props. Props are labels and counts
 * only: never doc text, section or file names, paths, or what a person typed.
 * Type-only for the page: importing it pulls in no AWS code.
 */
export type UsageEvents = {
  /** The app launched or the web map loaded. */
  "app.opened": { first: boolean };
  /** The first launch after an update. */
  "app.updated": { from: string };
  /** An agent's sign-in state was first read, or changed, this run. */
  "agent.connected": { agent: string; ok: boolean };
  /** Web: the page's link to Anur Connect on the Mac. */
  "helper.connected": { ok: boolean; state: string };
  /** Web: the Anur Connect download was clicked. */
  "helper.download_clicked": Record<string, never>;
  /** Web: Update Anur Connect was clicked, for it to update itself (34.2). */
  "helper.update_clicked": Record<string, never>;
  /** Web: Get Anur for Mac was clicked, on a step or in the agents list (34.7). */
  "web.mac_app_clicked": { where: "step" | "agents" };
  "doc.opened": { source: "new" | "file" | "saved"; sections: SectionCount };
  /** Desktop: the doc shows as its page or its map, or the system map opened. */
  "view.shown": { view: "page" | "map" | "system" };
  "map.edited": { action: "add" | "rename" | "move" | "delete" | "paste" | "picture" | "sketch" };
  "map.tool_used": { tool: MapTool };
  /** Web: the map was downloaded as Markdown. */
  "map.exported": Record<string, never>;
  "thread.started": { purpose: "ask" | "build" | "check" };
  "thread.replied": { ok: boolean; ms: number };
  /** Use, Explore, Skip, or Apply on an agent's suggestion. */
  "choice.acted": { act: "use" | "use_all" | "explore" | "skip" | "unskip" | "apply" };
  /** Stop on a running thread, or an answer to the agent's own question. */
  "work.acted": { act: "stop" | "approve" | "decline" };
  /** A problem or note shown to the person; where it came from, never its text. */
  "notice.shown": { where: string };
  /** Voice mode was turned on, and turned off after so many replies. */
  "voice.started": Record<string, never>;
  "voice.ended": { ms: number; turns: number };
  /** A website opened in an Anur tab: from a link, or by a website in a tab. Never its address. */
  "web_tab.opened": { from: "link" | "site" };
  /** Sign-ins brought in from Chrome, as a count of sites, never which. */
  "web_tab.signins_brought": { sites: number };
  /** Signed out of one site, or all of them. */
  "web_tab.signed_out": { all: boolean };
} & PerfEvents;

/**
 * How fast the agent works: times and labels only. These go even with Share usage data off,
 * without the person's name.
 */
export type PerfEvents = {
  /** A search: whether meaning answered within its second, or the words answered alone, and why. */
  "perf.search": {
    by: "meaning" | "words";
    why: "found" | "late" | "not_indexed" | "not_ready";
    ms: number;
  };
  /** An agent turn: its first words and the whole turn, with the agent, model, mode and effort it ran on. */
  "perf.turn": {
    first_ms?: number;
    ms: number;
    /** How it ended: done, an error, or stopped by the person. */
    outcome?: "done" | "error" | "stopped";
    /** Tokens the turn used, of them read from the cache, and the context after it. */
    tokens?: number;
    cached_tokens?: number;
    context_tokens?: number;
    /** The context the turn started from (Mac), which grows with every turn and step. */
    context_start_tokens?: number;
    /** Tool calls: how many, their time with overlaps counted once, when the first began, and the rest. */
    tools?: number;
    tool_ms?: number;
    first_tool_ms?: number;
    /** The turn's time outside its tools: the model thinking and writing, and waiting on it. */
    think_ms?: number;
    agent?: string;
    model?: string;
    mode?: string;
    effort?: string;
    purpose?: "ask" | "build" | "check";
  };
  /** Hearing a whole voice turn, and how much sound it was. */
  "perf.hear": { ms: number; audio_ms: number };
  /** An error nothing caught, for PostHog's error tracking: scrubbed of paths and quoted text. */
  $exception: { type: string; message: string; stack?: string; where: "main" | "window" | "web" };
  /** A voice turn, from the person going quiet to the reply's first sound, and its parts. */
  "perf.voice_turn": {
    ms: number;
    pause_ms?: number;
    hear_ms?: number;
    to_agent_ms?: number;
    agent_ms?: number;
    first_words_ms?: number;
    voice_ms?: number;
    asked: boolean;
  };
};

export const isPerfEvent = (name: string): boolean =>
  name.startsWith("perf.") || name === "$exception";

export type UsageEventName = keyof UsageEvents;

export type SectionCount = "1-5" | "6-20" | "21+";

export type MapTool =
  | "fit"
  | "tidy"
  | "fold_all"
  | "expand_all"
  | "undo"
  | "redo"
  | "copy_branch"
  | "copy_image"
  | "export_pdf"
  | "copy_rich"
  | "present"
  | "focus"
  | "whole_map";

export const USAGE_EVENT_NAMES = [
  "app.opened",
  "app.updated",
  "agent.connected",
  "helper.connected",
  "helper.download_clicked",
  "helper.update_clicked",
  "web.mac_app_clicked",
  "doc.opened",
  "view.shown",
  "map.edited",
  "map.tool_used",
  "map.exported",
  "thread.started",
  "thread.replied",
  "choice.acted",
  "work.acted",
  "notice.shown",
  "voice.started",
  "voice.ended",
  "web_tab.opened",
  "web_tab.signins_brought",
  "web_tab.signed_out",
  "perf.search",
  "perf.turn",
  "perf.hear",
  "perf.voice_turn",
  "$exception",
] as const satisfies readonly UsageEventName[];

/** A doc's size as a bucket, from its Markdown: the count of headings, never their names. */
export function sectionCount(markdown: string): SectionCount {
  const n = markdown.match(/^#{1,6}\s/gm)?.length ?? 0;
  return n <= 5 ? "1-5" : n <= 20 ? "6-20" : "21+";
}

/** Where usage events go; the page and the Mac app each plug theirs in. */
export type Track = <N extends UsageEventName>(name: N, props: UsageEvents[N]) => void;

export { turnLabels } from "./turn-labels.ts";
export { errorEvent, errorLimit, scrub } from "./errors.ts";
export { toolClock } from "./tool-time.ts";
