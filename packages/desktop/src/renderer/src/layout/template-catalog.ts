/**
 * Every built-in template, with the other words it's found by and, where it
 * has one, its first move (36.7): what the agent does before it fills the
 * boxes. A move uses only what any chat here can do: the web, the notes in
 * the folder, and the map itself.
 */
import { type MapTemplate, TEMPLATES } from "./first-question.ts";
import { MORE_TEMPLATES } from "./more-templates.ts";

type Extra = Pick<MapTemplate, "keys" | "first">;

const move = (shown: string, told: string) => ({ shown, told });

const EXTRA: Readonly<Record<string, Extra>> = {
  launch: {
    keys: ["release", "ship", "go-to-market", "gtm", "announce"],
    first: move(
      "Turns Channels into tasks",
      "once the boxes are filled, add the tasks that get the launch done under Channels and dates, one short line each, with an owner where I named one.",
    ),
  },
  spec: { keys: ["feature", "requirements", "prd", "product"] },
  campaign: { keys: ["ads", "promotion", "marketing", "promote"] },
  decision: { keys: ["choose", "choice", "decide", "options", "should"] },
  teardown: {
    keys: ["competitor", "rival", "versus", "compare", "analysis", "competition"],
    first: move(
      "Researches them on the web",
      "research the company on the web before filling the boxes: its site, pricing page, customers and recent news. Say which pages each box comes from.",
    ),
  },
  retro: { keys: ["sprint", "lessons", "went"] },
  roadmap: {
    keys: ["quarter", "priorities", "timeline"],
    first: move(
      "Reads your plans first",
      "read the plans and specs in this folder, if there are any, and place what they describe into Now, Next and Later before adding anything new.",
    ),
  },
  okrs: { keys: ["goals", "targets", "objectives", "metrics", "quarter"] },
  project: { keys: ["milestones", "scope", "deadline"] },
  event: { keys: ["webinar", "meetup", "conference", "offsite"] },
  personas: {
    keys: ["users", "audience", "segments", "buyers", "icp"],
    first: move(
      "Reads your notes for real quotes",
      "read the notes and docs in this folder for what real customers said, and build each persona from them, quoting them. Say plainly where a persona has no evidence yet.",
    ),
  },
  journey: { keys: ["funnel", "onboarding", "experience", "lifecycle"] },
  jobs: {
    keys: ["jtbd", "needs", "motivation"],
    first: move(
      "Reads your notes for real quotes",
      "read the notes in this folder for what customers said they were trying to do, and fill the boxes from that, quoting them.",
    ),
  },
  interview: {
    keys: ["call", "customer", "notes", "feedback", "conversation"],
    first: move(
      "Sorts the notes you drop",
      "sort the notes I gave into the boxes, keeping customers' words exactly as they said them.",
    ),
  },
  swot: {
    keys: ["strengths", "weaknesses", "analysis", "market"],
    first: move(
      "Researches the market",
      "look up recent news and the main competitors on the web before filling Opportunities and Threats, and say where each point comes from.",
    ),
  },
  "pros-cons": { keys: ["tradeoff", "trade-off", "weigh", "should"] },
  prioritize: { keys: ["backlog", "rank", "rice", "priority", "priorities"] },
  "six-ways": { keys: ["perspectives", "angles", "think"] },
  positioning: {
    keys: ["pricing", "value", "differentiate", "category", "pitch"],
    first: move(
      "Researches rivals' claims",
      "look up on the web how two or three competitors describe themselves before writing Why it's different, so the difference is real. Name them.",
    ),
  },
  messaging: { keys: ["copy", "tagline", "headline", "words"] },
  content: { keys: ["blog", "social", "posts", "newsletter", "editorial"] },
  "story-map": { keys: ["stories", "backlog", "mvp", "release"] },
  experiment: { keys: ["test", "hypothesis", "validate", "pilot"] },
  "mind-map": { keys: ["ideas", "explore", "brainstorm"] },
  concept: { keys: ["concepts", "understand", "learn", "explain"] },
  "idea-sprint": { keys: ["ideas", "ideate", "names", "naming"] },
  "post-mortem": {
    keys: ["incident", "outage", "failure", "postmortem"],
    first: move(
      "Builds the timeline from notes",
      "read the notes in this folder about it and build the Timeline from them, with dates, before filling the other boxes.",
    ),
  },
  weekly: {
    keys: ["week", "update", "status", "standup"],
    first: move(
      "Reads this week's notes",
      "read the notes in this folder changed in the last seven days and fill the boxes from them, before asking me for anything.",
    ),
  },
};

/** Every built-in template: the first six, then the rest, each with its words and move. */
export const ALL_TEMPLATES: readonly MapTemplate[] = [...TEMPLATES, ...MORE_TEMPLATES].map((t) => ({
  ...t,
  ...EXTRA[t.id],
}));
