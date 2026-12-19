/**
 * Everything the app can be told to do, in one list: what a button, a key, a
 * typed line or an agent runs is the same entry here (Harshit, 2026-12-08: "a
 * defined mechanism for every action", so talking to the map can do what the
 * hand does). An entry says what it acts on, what it takes, and how people ask
 * for it; the part of the app that owns the action provides how it runs.
 */

/** One value an action takes, with the words people use for it. */
export type ActionValue = { value: string; says: readonly string[] };

export type ActionSpec = {
  id: string;
  /** As a button would name it. */
  name: string;
  /** What it does, in a line: what a model reads to tell it from the others. */
  does: string;
  /** The app as a whole, or boxes on the open map (the picked ones when none are named). */
  target: "app" | "boxes";
  /** One of these, when it takes a value. */
  values?: readonly ActionValue[];
  /** Free words it takes, as a new box's name. */
  text?: true;
  /**
   * How it is asked for, whole lines: `{box}` is where boxes are named, `{value}`
   * one of `values`, `{text}` free words. Matched on the Mac, with no model.
   */
  says: readonly string[];
  /** What it changes: only what is shown, or the doc (then it can be undone). */
  changes: "view" | "doc";
  /** A run by an agent: what the person adds about how ("only as a draft") rides along as `text`, if anything. */
  adds?: true;
  /** It asks first: never run from a typed line or by an agent without the person's yes. */
  asks?: true;
  /**
   * An app action that may name a box: with several plans running, the plan's box or the
   * step's says which (Design - Several Plans). Unnamed, it acts on the plan in front.
   */
  names?: true;
};

const v = (value: string, ...says: string[]): ActionValue => ({ value, says: [value, ...says] });

const STATUSES = [
  v("pending", "to do", "todo", "not started"),
  v("in_progress", "in progress", "started", "doing", "underway"),
  v("done", "complete", "completed", "finished"),
  v("blocked", "stuck"),
  v("cancelled", "canceled", "dropped"),
  v("none", "no status", "not a task"),
];
const PRIORITIES = [
  v("one-thing", "one thing", "the one thing", "top priority"),
  v("high", "high priority", "urgent"),
  v("medium", "medium priority", "normal priority"),
  v("low", "low priority"),
  v("none", "no priority"),
];
const COLORS = [
  v("red"),
  v("orange"),
  v("yellow"),
  v("green"),
  v("blue"),
  v("purple"),
  v("brown"),
  v("gray", "grey"),
  v("none", "white", "no color", "no colour", "plain"),
];

export const ACTIONS: readonly ActionSpec[] = [
  {
    id: "theme.set",
    name: "Theme",
    does: "The app's colors: dark, light, or whatever the computer uses.",
    target: "app",
    values: [
      v("dark", "dark mode", "dark theme", "night mode"),
      v("light", "light mode", "light theme", "day mode"),
      v("system", "system theme", "match the system", "auto theme"),
    ],
    says: [
      "{value}",
      "go {value}",
      "use {value}",
      "theme {value}",
      "change to {value}",
      "switch to {value}",
      "turn on {value}",
      "enable {value}",
      "set {value}",
      "make it {value}",
    ],
    changes: "view",
  },
  {
    id: "view.show",
    name: "Map or page",
    does: "Show the doc as the mind map, or as the written page.",
    target: "app",
    values: [v("map", "the map", "mind map"), v("page", "the page", "doc", "the doc", "text")],
    says: [
      "show {value}",
      "open {value}",
      "{value} view",
      "go to {value}",
      "as {value}",
      "switch to {value}",
      "change to {value}",
    ],
    changes: "view",
  },
  {
    id: "panel.show",
    name: "Right panel",
    does: "Open the right panel: the chats, Style (how boxes and the map look), or View (the task list and its filters).",
    target: "app",
    values: [
      v("chat", "the chat", "chats", "agent", "the agent"),
      v("style", "styles", "the style panel"),
      v("view", "filters", "the filters", "tasks", "the tasks", "task list", "the task list"),
    ],
    says: ["show {value}", "open {value}", "{value} panel"],
    changes: "view",
  },
  {
    id: "doc.new",
    name: "New map",
    does: "Make a new map, a new doc of its own, named with the text given, and open it. For starting on a new subject, not for adding a box to this map.",
    target: "app",
    text: true,
    says: [
      "new map {text}",
      "new map called {text}",
      "new map for {text}",
      "create a map called {text}",
      "start a new map for {text}",
      "new doc {text}",
    ],
    changes: "doc",
  },
  {
    id: "map.fit",
    name: "Fit",
    does: "Zoom and move so the whole map is in sight.",
    target: "app",
    says: [
      "fit",
      "fit the map",
      "fit to screen",
      "zoom to fit",
      "show the whole map",
      "the whole map",
      "show me everything",
      "zoom all the way out",
    ],
    changes: "view",
  },
  {
    id: "map.zoom",
    name: "Zoom",
    does: "Zoom the map one step in (closer, bigger) or out (further, more of the map), from where it is. Said again, it steps again.",
    target: "app",
    values: [
      v("in", "closer", "bigger", "in more", "in further", "in again", "in a bit"),
      v("out", "smaller", "out more", "out further", "out again", "out a bit"),
    ],
    says: ["zoom {value}", "{value}", "go {value}", "zoom {value} please"],
    changes: "view",
  },
  {
    id: "map.tidy",
    name: "Tidy",
    does: "Lay the boxes out afresh, neatly.",
    target: "app",
    says: ["tidy", "tidy up", "tidy the map", "clean up the map", "lay it out again"],
    changes: "view",
  },
  {
    id: "map.fold-all",
    name: "Collapse all",
    does: "Fold every branch, leaving the top-level boxes.",
    target: "app",
    says: [
      "collapse all",
      // As every model heard "collapse all" from one accent (2026-12-09).
      "collapse on",
      "fold all",
      "collapse everything",
      "fold everything",
      "collapse the map",
    ],
    changes: "view",
  },
  {
    id: "map.open-all",
    name: "Expand all",
    does: "Open every folded branch, so all boxes show.",
    target: "app",
    says: ["expand all", "open all", "unfold all", "expand everything", "open everything"],
    changes: "view",
  },
  {
    id: "canvas.color",
    name: "Canvas color",
    does: "The color behind the map.",
    target: "app",
    values: [v("paper"), v("white", "default"), v("gray", "grey"), v("blue"), v("yellow")],
    says: ["{value} canvas", "canvas {value}", "make the canvas {value}", "canvas color {value}"],
    changes: "view",
  },
  {
    id: "canvas.pattern",
    name: "Canvas pattern",
    does: "The pattern behind the map: dots, a grid, ruled lines, or none.",
    target: "app",
    values: [
      v("dots", "dotted", "dot grid"),
      v("grid", "squares", "graph paper"),
      v("lines", "ruled", "ruled lines", "lined"),
      v("none", "no pattern", "plain", "blank"),
    ],
    says: [
      "{value} canvas",
      "canvas {value}",
      "{value} pattern",
      "{value} background",
      "change to {value} pattern",
      "switch to {value} pattern",
    ],
    changes: "view",
  },
  {
    id: "map.drawn",
    name: "Drawn",
    does: "Draw boxes and lines clean, or as if sketched by hand (as Excalidraw looks).",
    target: "app",
    values: [v("hand", "hand-drawn", "hand drawn", "sketchy", "sketch"), v("clean", "crisp")],
    says: [
      "{value}",
      "{value} look",
      "{value} style",
      "draw it {value}",
      "make it {value}",
      "change to {value}",
      "switch to {value}",
    ],
    changes: "view",
  },
  {
    id: "filter.status",
    name: "Show tasks by status",
    does: "Show only the tasks with this status, as a list and on the map. Asking which tasks are stuck, finished, under way, pending or not started asks for this: run it, then say what it shows.",
    target: "app",
    values: STATUSES.filter((s) => s.value !== "none"),
    says: [
      "show {value}",
      "show {value} tasks",
      "{value} tasks",
      "only {value}",
      "filter {value}",
      "what is {value}",
      "whats {value}",
    ],
    changes: "view",
  },
  {
    id: "filter.priority",
    name: "Show tasks by priority",
    does: "Show only the tasks with this priority. Asking what is urgent or matters most asks for this.",
    target: "app",
    values: PRIORITIES.filter((p) => p.value !== "none"),
    says: ["show {value}", "show {value} tasks", "{value} tasks", "only {value}", "filter {value}"],
    changes: "view",
  },
  {
    id: "filter.owner",
    name: "Show a person's tasks",
    does: 'Show only the tasks owned by one person, named in text as they are on the map. Asking what someone is working on, or what is on them, asks for this. It adds to a status or priority already shown, so "high priority tasks on Sam" is filter.priority then this.',
    target: "app",
    text: true,
    says: ["show tasks owned by {text}", "tasks owned by {text}"],
    changes: "view",
  },
  {
    id: "filter.clear",
    name: "Clear filters",
    does: "Stop filtering: every task shows again.",
    target: "app",
    says: ["clear filters", "clear the filter", "no filter", "show all tasks", "show everything"],
    changes: "view",
  },
  {
    id: "box.pick",
    name: "Go to a box",
    does: "Go to a box: pick it and bring it into sight. Asking where a box is asks for this.",
    target: "boxes",
    says: ["go to {box}", "select {box}", "pick {box}", "find {box}", "show me {box}"],
    changes: "view",
  },
  {
    id: "box.fold",
    name: "Fold",
    does: "Fold a box, hiding what is under it.",
    target: "boxes",
    says: ["fold {box}", "collapse {box}", "close {box}", "fold", "collapse"],
    changes: "view",
  },
  {
    id: "box.open",
    name: "Open",
    does: 'Open a folded box, showing the boxes already under it. "Expand", "open" and "unfold" a box mean this, not box.deeper.',
    target: "boxes",
    says: ["unfold {box}", "expand {box}", "open {box}", "unfold", "expand"],
    changes: "view",
  },
  {
    id: "box.deeper",
    name: "Go deeper",
    does: 'Have the agent break a box into its narrower ideas or sub-topics, offered on the map to keep or drop. On an offered idea, it explores that idea further. Asked for as going deeper, breaking down or exploring; "expand" is box.open.',
    target: "boxes",
    says: ["go deeper on {box}", "deeper on {box}", "deeper {box}", "go deeper", "deeper"],
    adds: true,
    changes: "doc",
  },
  {
    id: "box.check",
    name: "Fact-check",
    does: "Have the agent check the facts and claims in a box against sources.",
    target: "boxes",
    says: ["fact-check {box}", "fact check {box}", "check {box}", "fact-check", "fact check"],
    adds: true,
    changes: "doc",
  },
  {
    id: "box.plan",
    name: "Plan",
    does: "Have the agent list the tasks or steps to get a box done.",
    target: "boxes",
    says: ["plan {box}", "make a plan for {box}", "break down {box}", "plan it", "plan"],
    adds: true,
    changes: "doc",
  },
  {
    id: "box.runFromHere",
    name: "Run from here",
    does: "Run a task and every task after it in its plan, to the end, as Execute on the plan's box would from there.",
    target: "boxes",
    says: ["run from {box}", "run from here", "execute from {box}", "carry on from {box}"],
    adds: true,
    changes: "doc",
  },
  {
    id: "plan.stop",
    name: "Stop plan",
    does: "Stop the plan that's running: its running step stops and no later step starts. With several running, name the plan's box.",
    target: "app",
    names: true,
    says: ["stop the plan", "stop plan", "stop running the plan"],
    changes: "doc",
  },
  {
    id: "step.retry",
    name: "Retry",
    does: "Run a plan's step that failed or waits on the person again, as it was. With several plans waiting, name the step's box.",
    target: "app",
    names: true,
    says: ["retry the step", "retry that step", "run that step again"],
    changes: "doc",
  },
  {
    id: "step.skip",
    name: "Skip",
    does: "Skip a plan's step that failed or waits on the person, with why in text, and go on to the next. With several plans waiting, name the step's box.",
    target: "app",
    names: true,
    says: ["skip the step", "skip this step", "skip that step"],
    changes: "doc",
  },
  {
    id: "step.done",
    name: "I did it",
    does: "Mark a plan's waiting step done by hand, with a note or link in text the next step gets, and go on. With several plans waiting, name the step's box.",
    target: "app",
    names: true,
    says: ["i did it", "i did that step", "mark the step done"],
    changes: "doc",
  },
  {
    id: "step.go",
    name: "Go",
    does: "Run a plan's Ask me step that's waiting for the go-ahead, with any change in text the run gets first. With several plans waiting, name the step's box.",
    target: "app",
    names: true,
    says: ["go", "go ahead", "go ahead with it", "yes run it"],
    changes: "doc",
  },
  {
    id: "box.execute",
    name: "Execute",
    does: 'Have the agent carry out a task, in a chat of its own: it does not wait, so another can be asked for at once. What the person adds about how, such as "only as a draft" or "don\'t send it", goes in text, in their words.',
    target: "boxes",
    says: ["execute {box}", "run {box}", "do {box}", "build {box}", "execute", "run it", "do it"],
    adds: true,
    changes: "doc",
  },
  {
    id: "box.status",
    name: "Status",
    does: "A task's status. Saying a task is finished, started, stuck or dropped sets it; pending makes a box a task; none makes it no longer a task.",
    target: "boxes",
    values: STATUSES,
    says: [
      "mark {box} {value}",
      "mark {box} as {value}",
      "set {box} to {value}",
      "{box} is {value}",
      "mark as {value}",
      "mark {value}",
      "{value}",
    ],
    changes: "doc",
  },
  {
    id: "box.priority",
    name: "Priority",
    does: "A task's priority. Saying something is urgent, most important, or can wait sets it.",
    target: "boxes",
    values: PRIORITIES,
    says: [
      "make {box} {value}",
      "set {box} to {value}",
      "{box} is {value}",
      "priority {value}",
      "{value}",
    ],
    changes: "doc",
  },
  {
    id: "box.together",
    name: "Together",
    does: "The boxes under it run at once when its plan runs, each as a branch of its own, instead of one after another.",
    target: "boxes",
    values: [
      v("on", "together", "in parallel", "at once"),
      v("off", "one after another", "in order"),
    ],
    says: ["run {box} {value}", "run the tasks under {box} {value}", "make {box} run {value}"],
    changes: "doc",
  },
  {
    id: "box.ask",
    name: "Ask me",
    does: "A plan stops before this task and waits for the person's Go. Only a task takes it.",
    target: "boxes",
    values: [
      v("on", "ask me", "ask me first", "check with me"),
      v("off", "don't ask", "no need to ask"),
    ],
    says: ["{value} before {box}", "{value} on {box}"],
    changes: "doc",
  },
  {
    id: "box.color",
    name: "Color",
    does: "A box's color, which its branch takes; none takes the color off.",
    target: "boxes",
    values: COLORS,
    says: [
      "color {box} {value}",
      "colour {box} {value}",
      "make {box} {value}",
      "paint {box} {value}",
      "color it {value}",
      "colour it {value}",
      "make it {value}",
      "{value}",
    ],
    changes: "doc",
  },
  {
    id: "box.add-under",
    name: "Add under",
    does: "Make a new box inside a box, with the name given as text.",
    target: "boxes",
    text: true,
    // Not "add … to …": "add a paragraph about refunds to pricing" is writing, for a chat.
    says: ["add {text} under {box}", "new box {text} under {box}"],
    changes: "doc",
  },
  {
    id: "box.add-below",
    name: "Add below",
    does: "Make a new box beside a box, at its level, with the name given as text.",
    target: "boxes",
    text: true,
    says: ["add {text} below {box}", "add {text} after {box}", "add {text} beside {box}"],
    changes: "doc",
  },
  {
    id: "box.owner",
    name: "Owner",
    does: 'Give a box an owner: the person named in text as on the map, "me" for the person using the app, or "nobody" to clear it. "Assign this to me", "give the email to Sam".',
    target: "boxes",
    text: true,
    says: [
      "assign {box} to {text}",
      "give {box} to {text}",
      "assign to {text}",
      "assign it to {text}",
      "give it to {text}",
    ],
    changes: "doc",
  },
  {
    id: "box.rename",
    name: "Rename",
    does: "Change a box's name to the text given.",
    target: "boxes",
    text: true,
    says: ["rename {box} to {text}", "call {box} {text}", "rename to {text}"],
    changes: "doc",
  },
  {
    id: "box.keep",
    name: "Keep",
    does: "Keep an idea the agent offered on the map, so it becomes a box of the doc. Several can be kept at once.",
    target: "boxes",
    says: ["keep {box}", "use {box}", "add {box}"],
    changes: "doc",
  },
  {
    id: "box.delete",
    name: "Delete",
    does: "Remove a box and everything under it, or drop an idea the agent offered. Undo brings it back. A box with several under it is refused the first time, with what to ask the person: run it again only after they say yes.",
    target: "boxes",
    says: ["delete {box}", "remove {box}", "drop {box}"],
    changes: "doc",
  },
  {
    id: "map.undo",
    name: "Undo",
    does: "Take back the last change to the map or doc.",
    target: "app",
    says: ["undo", "undo that", "bring it back", "take that back"],
    changes: "doc",
  },
  {
    id: "map.redo",
    name: "Redo",
    does: "Do again what was just undone.",
    target: "app",
    says: ["redo", "redo that"],
    changes: "doc",
  },
];

export const actionById = (id: string): ActionSpec | undefined => ACTIONS.find((a) => a.id === id);

/** One action to run: which, with what, on which boxes (their IDs on the open map). */
export type ActionCall = { id: string; value?: string; text?: string; targets?: readonly string[] };

/** What running one came to: done, with what to say, or why not. */
export type ActionResult = { ok: true; says: string } | { ok: false; why: string };

type Handler = (call: ActionCall) => ActionResult | undefined;

const handlers = new Map<string, Handler>();
let together: ((run: () => void) => void) | null = null;

/** The part of the app that owns these actions says how each runs; the return takes them away. */
export function provideActions(own: Record<string, Handler>): () => void {
  for (const [id, h] of Object.entries(own)) handlers.set(id, h);
  return () => {
    for (const [id, h] of Object.entries(own)) if (handlers.get(id) === h) handlers.delete(id);
  };
}

/** The map says how several changes to the doc become one step for ⌘Z. */
export function provideOneStep(wrap: ((run: () => void) => void) | null) {
  together = wrap;
}

/** The actions that can run now: those whose owner is on screen. */
export const actionsNow = (): readonly ActionSpec[] => ACTIONS.filter((a) => handlers.has(a.id));

export function runAction(call: ActionCall): ActionResult {
  const spec = actionById(call.id);
  const run = handlers.get(call.id);
  if (!spec) return { ok: false, why: `There is no action ${call.id}.` };
  if (!run) return { ok: false, why: `${spec.name} isn't available here.` };
  if (spec.values && !spec.values.some((x) => x.value === call.value) && !isHex(call.value))
    return {
      ok: false,
      why: `${spec.name} takes one of ${spec.values.map((x) => x.value).join(", ")}.`,
    };
  if (spec.text && !call.text?.trim()) return { ok: false, why: `${spec.name} needs a name.` };
  return run(call) ?? { ok: true, says: spec.name };
}

const isHex = (s: string | undefined) => !!s && /^#[0-9a-f]{6}$/.test(s);

/** A box's heading path by its ID on the open map, as the map knows it (for actions that name one). */
let boxPath: ((id: string) => string[] | null) | null = null;
export function provideBoxPath(f: (id: string) => string[] | null): () => void {
  boxPath = f;
  return () => {
    if (boxPath === f) boxPath = null;
  };
}
/** The first named box's heading path, or null. */
export const namedPath = (call: ActionCall): string[] | null => {
  for (const id of call.targets ?? []) {
    const path = boxPath?.(id);
    if (path) return path;
  }
  return null;
};

/** Several at once, as one step for ⌘Z; stops at the first that can't run. */
export function runActions(calls: readonly ActionCall[]): ActionResult {
  let out: ActionResult = { ok: true, says: "" };
  const all = () => {
    const said: string[] = [];
    for (const call of calls) {
      const r = runAction(call);
      if (!r.ok) {
        out = r;
        return;
      }
      said.push(r.says);
    }
    out = { ok: true, says: said.join(" · ") };
  };
  if (together && calls.length > 1) together(all);
  else all();
  return out;
}
