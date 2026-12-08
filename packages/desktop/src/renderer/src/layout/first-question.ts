/**
 * The welcome's question (30.51): what's typed becomes a map, named by the
 * agent, as a prompt can be a whole brief and so is no name itself.
 */

/**
 * A map to start from (35.1): its opening line, put in the box, and the boxes
 * the new map starts with, which the agent builds on. Written for product and
 * marketing work; a team's own come from docs in `templates/` (Mac).
 */
export type MapTemplate = {
  id: string;
  label: string;
  /** Put in the box on a click; the person ends the sentence. */
  begins: string;
  /** The new map's first sections, in order. */
  boxes: readonly string[];
  /** The mark beside its name: a built-in's own, or a doc for a team's. */
  icon: TemplateIcon;
  /** The job it's for, as All templates groups them; a team's are their own group. */
  group?: TemplateGroup;
  /** What it's for, in a few words, on its card in All templates. */
  use?: string;
  /** Other words for its job, so what's typed finds it: "ship" finds Launch plan. */
  keys?: readonly string[];
  /**
   * Its first move (36.7): what the agent does before it fills the boxes, as
   * the template's card says it and as the agent is told with the question.
   */
  first?: { shown: string; told: string };
};

export type TemplateIcon =
  | "launch"
  | "spec"
  | "campaign"
  | "decision"
  | "teardown"
  | "retro"
  | "doc"
  | "plan"
  | "people"
  | "idea";

/** The jobs All templates groups the built-in templates by, in this order. */
export const TEMPLATE_GROUPS = [
  "Plan",
  "Customers and market",
  "Decide",
  "Market it",
  "Build it",
  "Brainstorm",
  "Look back",
] as const;
export type TemplateGroup = (typeof TEMPLATE_GROUPS)[number];

export const TEMPLATES: readonly MapTemplate[] = [
  {
    id: "launch",
    label: "Launch plan",
    begins: "Plan the launch of ",
    boxes: ["Goal and the number", "Who it's for", "Message", "Channels and dates", "Risks"],
    icon: "launch",
    group: "Plan",
    use: "From goal to launch day",
  },
  {
    id: "spec",
    label: "Product spec",
    begins: "Write a spec for ",
    boxes: [
      "Problem",
      "Who has it",
      "What we'll build",
      "What we won't",
      "How we'll know it worked",
      "Open questions",
    ],
    icon: "spec",
    group: "Build it",
    use: "What to build, and why",
  },
  {
    id: "campaign",
    label: "Campaign brief",
    begins: "Write a campaign brief for ",
    boxes: [
      "Objective",
      "Audience",
      "Key message",
      "Channels",
      "Budget and timeline",
      "How we'll measure it",
    ],
    icon: "campaign",
    group: "Market it",
    use: "One campaign, end to end",
  },
  {
    id: "decision",
    label: "Decision",
    begins: "Help me decide ",
    boxes: ["The decision", "Options", "What matters most", "Recommendation", "Risks"],
    icon: "decision",
    group: "Decide",
    use: "Weigh options, pick one",
  },
  {
    id: "teardown",
    label: "Competitor teardown",
    begins: "Tear down ",
    boxes: ["Who they sell to", "What they offer", "Pricing", "Where they win", "Where we win"],
    icon: "teardown",
    group: "Customers and market",
    use: "How a rival wins and loses",
  },
  {
    id: "retro",
    label: "Retro",
    begins: "Run a retro on ",
    boxes: [
      "What we set out to do",
      "What happened",
      "What went well",
      "What to change",
      "Next steps",
    ],
    icon: "retro",
    group: "Look back",
    use: "What to keep and change",
  },
];

export { TEMPLATE_FOLDER } from "../../../shared/templates.ts";

/**
 * A team's template from its doc: named by the file, its boxes the doc's
 * top-level sections, its opening line the first plain line under the title.
 * Null for a doc with no sections, which starts nothing.
 */
export function teamTemplate(path: string, text: string): MapTemplate | null {
  const label = (path.split("/").at(-1) ?? path).replace(/\.md$/i, "").trim();
  const lines = text.replace(/^---\n[\s\S]*?\n---\n/, "").split("\n");
  const tops = lines
    .filter((l) => /^#{1,6}\s/.test(l))
    .map((l) => /^(#+)/.exec(l)?.[1]?.length ?? 1);
  const titled = tops[0] === 1 && tops.filter((n) => n === 1).length === 1;
  const level = Math.min(...tops.filter((n) => !titled || n > 1));
  if (!label || !Number.isFinite(level)) return null;
  const boxes = lines
    .filter((l) => new RegExp(`^#{${String(level)}}\\s`).test(l))
    .map((l) => l.replace(/^#+\s+/, "").trim())
    .filter(Boolean);
  if (boxes.length === 0) return null;
  const firstHeading = lines.findIndex((l) => new RegExp(`^#{${String(level)}}\\s`).test(l));
  const opening = lines
    .slice(0, firstHeading)
    .find((l) => l.trim() !== "" && !/^#/.test(l))
    ?.trim();
  return {
    id: `team:${path}`,
    label,
    begins: opening ? `${opening.replace(/\s+$/, "")} ` : "",
    boxes,
    icon: "doc",
  };
}

/** The new map's sections from a template, under its title. */
export function templateBody(t: MapTemplate): string {
  return t.boxes.map((b) => `## ${b}\n`).join("\n");
}

/** What the agent is told with the question: the map already has the template's sections. */
export function withTemplate(question: string, t: MapTemplate | null): string {
  if (!t) return question;
  const first = t.first ? ` First: ${t.first.told}` : "";
  return `${question}\n\nThe map starts from the ${t.label} template, with these sections: ${t.boxes.join("; ")}. Build on them: fill each from what I wrote, and add or rename sections where it needs to.${first}`;
}

/** Something to send: not nothing, and not a template's opening line with nothing after it. */
export function sendable(text: string, templates: readonly MapTemplate[] = TEMPLATES): boolean {
  const said = text.trim();
  return said !== "" && templates.every((t) => t.begins.trim() !== said);
}

/**
 * Whole requests a new person can send as they are, from "Try an example": each
 * starts with its template's opening line, so the map starts with that template's
 * boxes, and shows what a good request looks like. Made up, about no real company.
 */
export const EXAMPLES: readonly { template: string; text: string }[] = [
  {
    template: "launch",
    text: "Plan the launch of a meal-planning app for busy parents. It goes live in six weeks, with a small budget and a waitlist of 400 people.",
  },
  {
    template: "decision",
    text: "Help me decide whether to hire a contractor or a full-time engineer to build our mobile app. We have four months of runway to spend on it.",
  },
  {
    template: "spec",
    text: "Write a spec for a weekly email that tells each customer what changed in their account, and why it matters to them.",
  },
];

/** The example for the nth click, going round. */
export function exampleAt(n: number): { t: MapTemplate; text: string } | null {
  const e = EXAMPLES[((n % EXAMPLES.length) + EXAMPLES.length) % EXAMPLES.length];
  const t = e ? TEMPLATES.find((x) => x.id === e.template) : undefined;
  return e && t ? { t, text: e.text } : null;
}

/** The map's name until the agent has named it. */
export const UNNAMED = "New map";

const NAME_MAX = 60;

/** A map's name from a line of text, as a file can hold it, cut at a word. */
export function questionName(question: string): string {
  const line = (question.trim().split("\n")[0] ?? "")
    // What a file's name can't hold, or a link reads as its own.
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const short = line.length > NAME_MAX ? line.slice(0, NAME_MAX + 1).replace(/\s+\S*$/, "") : line;
  return short.slice(0, NAME_MAX).replace(/[\s.,;!]+$/, "") || UNNAMED;
}

/**
 * What the new map is called once its answer is in: the agent's name for the
 * thread, or the prompt's first line when it gave none.
 */
export function mapName(
  prompt: string,
  thread: { title: string },
  /** The thread's title as it started, which is only the prompt again. */
  startedAs: string,
): string {
  const named = thread.title.trim();
  return questionName(named && named !== startedAs.trim() ? named : prompt);
}
