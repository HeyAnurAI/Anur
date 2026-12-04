/**
 * The one map while it's open: its hidden editor, which is the only writer of
 * its Markdown, its threads, and the turns under way.
 */
import {
  buildSectionTree,
  defaultIcon,
  type PersonIcon,
  type SectionStatus,
  type SectionTree,
} from "@anur/core";
import type { Ask, ToolCall, ToPage } from "@anur/helper/protocol";
import { isolateHistory, undo } from "@codemirror/commands";
import {
  chatDid,
  docHistory,
  type ChatStepEvent,
} from "../../desktop/src/renderer/src/editor/map-history.ts";
import { EditorState, type ChangeDesc, type TransactionSpec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { changesFor, FILE, findBox, fitsInBox } from "./agent-changes.ts";
import { nextBoxes, TITLE_ID, type Kept } from "./box-ids.ts";
import { connectHelper, readyAgent, type Link } from "./connection.ts";
import { addedWith, addOption } from "./options.ts";
import type { Item, Options, Saved, Thread } from "./saved.ts";
import { track } from "../../desktop/src/renderer/src/usage.ts";
import {
  explorePrompt,
  findOption,
  mapViews,
  threadBox,
  threadIdOf,
  waitsOnOption,
} from "./threads.ts";
import {
  choicePress,
  markdownSupport,
  sentCommand,
  pageUpdates,
  questionName,
  UNNAMED,
  type InkStroke,
} from "./shared.ts";

const SAVE_MS = 300;
const ITEMS_MAX = 500;
/** What a new session is told of the chat before it. */
const HISTORY_ITEMS = 30;

export type Turn = { id: string; thread: string; since: number; doing: string | null };

export type Act = "use" | "explore" | "skip" | "unskip";

export type Shown = {
  /** Null before there's a map. */
  text: string | null;
  tree: SectionTree | null;
  boxes: readonly Kept[];
  selected: number;
  selectedBox: string;
  threads: readonly Thread[];
  /** The thread open beside the map. Only the person's own click changes it. */
  open: string | null;
  link: Link;
  turns: readonly Turn[];
  /** The change Undo takes back, while nothing was edited since. */
  undoable: string | null;
  saveFailed: boolean;
  /** Counts each new map, so its view starts fresh. */
  map: number;
};

export function createSession(
  saved: Saved | null,
  write: (map: Saved | null, failed: () => void) => void,
) {
  let view: EditorView | null = null;
  let boxes: Kept[] = saved?.boxes ?? [];
  let positions = saved?.positions ?? {};
  let ink: InkStroke[] = saved?.ink ?? [];
  let marks: NonNullable<Saved["marks"]> = saved?.marks ?? {};
  let people: NonNullable<Saved["people"]> = saved?.people ?? [];
  let selectedId: string = TITLE_ID;
  let last: { id: string; text: string } | null = null;
  /** Turns whose next words are their own paragraph: a new message began. */
  const broke = new Set<string>();
  let released = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  let shown: Shown = {
    text: null,
    tree: null,
    boxes,
    selected: 0,
    selectedBox: TITLE_ID,
    threads: saved?.threads ?? [],
    open: saved?.open ?? null,
    link: { kind: "none" },
    turns: [],
    undoable: null,
    saveFailed: false,
    map: 0,
  };
  const listeners = new Set<() => void>();
  const show = (next: Partial<Shown>) => {
    shown = { ...shown, ...next };
    for (const listen of listeners) listen();
  };

  const saveNow = () => {
    clearTimeout(timer);
    timer = undefined;
    if (released) return;
    const { text, threads, open } = shown;
    const map: Saved | null =
      text === null
        ? null
        : {
            version: 2,
            text,
            boxes,
            positions,
            ink,
            marks,
            people,
            threads: threads.map((t) => ({ ...t, items: t.items.slice(-ITEMS_MAX) })),
            open,
          };
    write(map, () => {
      show({ saveFailed: true });
    });
  };
  const saveSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(saveNow, SAVE_MS);
  };
  const threadOf = (id: string) => shown.threads.find((t) => t.id === id);
  const turnOf = (thread: string) => shown.turns.find((t) => t.thread === thread);
  const change = (id: string, next: (thread: Thread) => Partial<Thread>) => {
    show({ threads: shown.threads.map((t) => (t.id === id ? { ...t, ...next(t) } : t)) });
    saveSoon();
  };
  const say = (id: string, ...items: Item[]) => {
    change(id, (t) => ({ items: [...t.items, ...items], lastAt: new Date().toISOString() }));
  };
  const changeSet = (set: string, next: (set: Options) => Partial<Options>) => {
    show({
      threads: shown.threads.map((t) =>
        t.items.some((i) => i.kind === "options" && i.id === set)
          ? {
              ...t,
              items: t.items.map((i) =>
                i.kind === "options" && i.id === set ? { ...i, ...next(i) } : i,
              ),
            }
          : t,
      ),
    });
    saveSoon();
  };

  function edited(text: string, changes: ChangeDesc | null) {
    const tree = buildSectionTree(text, { fileName: FILE });
    boxes = nextBoxes(
      boxes,
      tree.sections,
      (from) => (changes && from <= changes.length ? changes.mapPos(from, 1) : from),
      () => crypto.randomUUID(),
    );
    const at = boxes.findIndex((b) => b.id === selectedId);
    if (at < 0) selectedId = TITLE_ID;
    show({
      text,
      tree,
      boxes,
      selected: Math.max(0, at),
      selectedBox: selectedId,
      undoable: last?.text === text ? last.id : null,
    });
    saveSoon();
  }

  function start(text: string) {
    view?.destroy();
    view = new EditorView({
      state: EditorState.create({
        doc: text,
        extensions: [
          docHistory(),
          markdownSupport(),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) edited(u.state.doc.toString(), u.changes.desc);
            for (const listen of pageUpdates) listen(u);
          }),
        ],
      }),
    });
    edited(view.state.doc.toString(), null);
  }

  /** One step of undo, apart from whatever was typed around it. */
  const land = (spec: TransactionSpec) =>
    view?.dispatch({ ...spec, annotations: isolateHistory.of("full") });

  function runTool(id: string, tool: ToolCall): { ok: boolean; text: string } {
    const { text, tree, threads } = shown;
    const thread = threadOf(id);
    if (!view || text === null || !tree || !thread) return { ok: false, text: "There's no map." };
    if (tool.name === "read_map") {
      change(id, () => ({ seen: text }));
      return { ok: true, text };
    }
    if (tool.name === "name_thread") {
      // A command's chat keeps its name: on the map it reads as what was asked, /plan.
      if (thread.title.startsWith("/")) return { ok: true, text: "Named." };
      change(id, () => ({ title: tool.args.name.replace(/\s+/g, " ").trim() || thread.title }));
      return { ok: true, text: "Named." };
    }
    if (tool.name === "offer_options") {
      const { options, choice } = tool.args;
      if (!options.every((o) => o.title.trim() && fitsInBox(o.text)))
        return { ok: false, text: "Each option needs a title, and text without headings." };
      // Exploring, they narrow that option, so they're for the same box as it.
      const exploring = thread.explores && findOption(threads, thread.explores.option);
      let box: string;
      if (exploring) box = exploring.set.box;
      else {
        const at = findBox(tree, tool.args.box);
        if (typeof at !== "number") return { ok: false, text: at.refused };
        box = boxes[at]?.id ?? TITLE_ID;
      }
      say(id, {
        kind: "options",
        id: crypto.randomUUID(),
        box,
        choice: choice.trim(),
        within: exploring ? exploring.option.id : null,
        options: options.map((o) => ({ ...o, id: crypto.randomUUID() })),
        added: [],
        explored: [],
        skipped: [],
      });
      return {
        ok: true,
        text: `Shown in the thread and as dashed boxes on the map, under ${JSON.stringify(
          exploring ? exploring.option.title : boxes.find((b) => b.id === box)?.path.at(-1),
        )}. Don't repeat them in your reply; they'll pick.`,
      };
    }
    if (waitsOnOption(threads, thread))
      return {
        ok: false,
        text: "Nothing from exploring reaches the map until they add the option. Say it in your reply, or offer narrower options.",
      };
    const landed = changesFor(text, tool.args.changes);
    if ("refused" in landed) return { ok: false, text: landed.refused };
    const step = crypto.randomUUID();
    last = { id: step, text: landed.text };
    land({ changes: landed.changes, userEvent: "input.agent" });
    // It knows its own change, but not what the person or another thread did meanwhile.
    if (thread.seen === text) change(id, () => ({ seen: landed.text }));
    say(id, { kind: "changed", id: step, boxes: landed.boxes, undone: false });
    return { ok: true, text: "The map is changed." };
  }

  function heard(message: ToPage) {
    if (message.type === "ready" || message.type === "agent") return;
    const turn = shown.turns.find((t) => t.id === message.turn);
    if (!turn) {
      if (message.type === "tool")
        helper.send({
          type: "tool-result",
          call: message.call,
          ok: false,
          text: "That turn is over.",
        });
      return;
    }
    const id = turn.thread;
    const doing = (what: string | null) => {
      show({ turns: shown.turns.map((t) => (t.id === turn.id ? { ...t, doing: what } : t)) });
    };
    switch (message.type) {
      case "session":
        change(id, () => ({ session: message.session }));
        break;
      case "message":
        broke.add(turn.id);
        doing(null);
        break;
      case "text": {
        const items = threadOf(id)?.items ?? [];
        const end = items.at(-1);
        if (end?.kind === "agent") {
          const text = end.text + (broke.has(turn.id) ? "\n\n" : "") + message.text;
          change(id, () => ({ items: [...items.slice(0, -1), { kind: "agent", text }] }));
        } else say(id, { kind: "agent", text: message.text.trimStart() });
        broke.delete(turn.id);
        break;
      }
      case "tool": {
        doing(
          {
            read_map: "Reading the map…",
            change_map: "Changing the map…",
            offer_options: "Finding options…",
            name_thread: "Naming the chat…",
          }[message.tool.name],
        );
        helper.send({ type: "tool-result", call: message.call, ...runTool(id, message.tool) });
        break;
      }
      case "done":
        track("thread.replied", {
          ok: !message.error && !message.stopped,
          ms: Math.max(0, Date.now() - turn.since),
        });
        broke.delete(turn.id);
        show({ turns: shown.turns.filter((t) => t.id !== turn.id) });
        // It may not have read what it was sent: send the map again next time.
        if (message.error || message.stopped) change(id, () => ({ seen: null }));
        if (message.stopped) say(id, { kind: "note", text: "Stopped", error: false });
        else if (message.error) say(id, { kind: "note", text: message.error, error: true });
        saveNow();
    }
  }

  if (saved) start(saved.text);

  const helper = connectHelper({
    message: heard,
    link: (link) => {
      // Once per change to a settled state: on, or a reason it isn't.
      if (link.kind !== shown.link.kind && link.kind !== "none" && link.kind !== "connecting")
        track("helper.connected", { ok: link.kind === "on", state: link.kind });
      show({ link });
      if (link.kind === "on" || shown.turns.length === 0) return;
      const { turns } = shown;
      show({ turns: [] });
      for (const { thread } of turns) {
        change(thread, () => ({ seen: null }));
        say(thread, {
          kind: "note",
          text: "The connection to your Mac dropped, so that answer stopped.",
          error: true,
        });
      }
    },
  });

  const stopTurn = (thread: string) => {
    const turn = turnOf(thread);
    if (turn) helper.send({ type: "stop", turn: turn.id });
  };

  function clear() {
    for (const turn of shown.turns) helper.send({ type: "stop", turn: turn.id });
    view?.destroy();
    view = null;
    boxes = [];
    positions = {};
    ink = [];
    marks = {};
    last = null;
    selectedId = TITLE_ID;
    show({
      text: null,
      tree: null,
      boxes,
      selected: 0,
      selectedBox: TITLE_ID,
      threads: [],
      open: null,
      turns: [],
      undoable: null,
      map: shown.map + 1,
    });
  }

  function cantAsk(message: string): string | null {
    const { link, text } = shown;
    if (!readyAgent(link)) return "Connect your agent first.";
    if (message.length > 100_000) return "That's too long to send at once.";
    if (text !== null && text.length > 500_000) return "This map is too big to send.";
    return null;
  }

  function send(id: string, item: Extract<Item, { kind: "person" }>): string | null {
    const thread = threadOf(id);
    const { text, tree, selected } = shown;
    if (!thread || text === null) return "That chat is gone.";
    if (turnOf(id)) return "This chat is still answering.";
    const said: Ask["history"] = thread.items
      .flatMap((i) =>
        i.kind === "person" || i.kind === "agent"
          ? [
              {
                who: i.kind,
                text: ((i.kind === "person" && i.prompt) || i.text).slice(0, 20_000),
              },
            ]
          : [],
      )
      .slice(-HISTORY_ITEMS);
    const turn = { id: crypto.randomUUID(), thread: id, since: Date.now(), doing: null };
    const sent = helper.send({
      type: "ask",
      turn: turn.id,
      message: item.prompt ?? item.text,
      map: text,
      changed: thread.seen !== text,
      selected: selected ? (tree?.sections[selected]?.path.slice(0, 8) ?? null) : null,
      about:
        boxes.find((b) => b.id === threadBox(shown.threads, boxes, thread))?.path.slice(0, 8) ??
        null,
      session: thread.session,
      history: said,
    });
    if (!sent) return "Your Mac's helper didn't answer.";
    show({ turns: [...shown.turns, turn] });
    change(id, () => ({ seen: text }));
    say(id, item);
    saveNow();
    return null;
  }

  function newThread(
    box: string,
    item: Extract<Item, { kind: "person" }>,
    explores: Thread["explores"] = null,
    title = questionName(item.text),
    plans = false,
  ): string | null {
    const why = cantAsk(item.prompt ?? item.text);
    if (why) return why;
    if (!view) start(`# ${UNNAMED}\n`);
    const id = crypto.randomUUID();
    const thread: Thread = {
      id,
      box,
      title,
      explores,
      ...(plans ? { plans: true } : {}),
      lastAt: new Date().toISOString(),
      items: [],
      session: null,
      seen: null,
    };
    const was = shown.open;
    show({ threads: [...shown.threads, thread], open: id });
    const failed = send(id, item);
    if (failed) show({ threads: shown.threads.filter((t) => t.id !== id), open: was });
    return failed;
  }

  /** Use, Explore or Skip, the same from the map's box and the thread's card. */
  function choose(option: string, act: Act): string | null {
    const found = findOption(shown.threads, option);
    if (!found) return "That option is gone.";
    const { thread, set } = found;
    if (act === "unskip") {
      changeSet(set.id, (s) => ({ skipped: s.skipped.filter((o) => o !== option) }));
      return null;
    }
    const pressed = choicePress(
      { ...set, several: true, heading: set.choice || null, used: null },
      option,
      act,
    );
    if (!pressed) return null;
    if (pressed.kind === "skip") {
      changeSet(set.id, (s) => ({ skipped: [...s.skipped, option] }));
      return null;
    }
    if (pressed.kind === "explore") {
      const prompt = explorePrompt(shown.threads, option);
      if (!prompt) return "That option is gone.";
      const { title } = found.option;
      const why = newThread(
        set.box,
        { kind: "person", text: `Explore: ${title}`, prompt },
        { thread: thread.id, option },
        title,
      );
      if (why) return why;
      changeSet(set.id, (s) => ({ explored: [...s.explored, option] }));
      return null;
    }
    if (shown.text === null) return "There's no map.";
    const landed = addOption(shown.text, shown.threads, boxes, option);
    if ("refused" in landed) return landed.refused;
    const had = new Set(
      shown.threads.flatMap((t) => t.items.flatMap((i) => (i.kind === "options" ? i.added : []))),
    );
    const ids = [...addedWith(shown.threads, option)].filter((id) => !had.has(id));
    // ⌘Z on it takes the option off the map's list of added ones too.
    land({
      changes: landed.changes,
      userEvent: "input.option",
      effects: chatDid({ type: "web-option", ids }),
    });
    markAdded(ids, true);
    // A task /plan offered is kept as a task: Pending, as on the Mac (31.7).
    if (thread.plans) {
      const base = boxes.find((b) => b.id === set.box);
      const name = found.option.title.replace(/\s+/g, " ").trim();
      const kept = base && boxes.find((b) => b.path.join("\n") === [...base.path, name].join("\n"));
      if (kept) {
        marks = { ...marks, [kept.id]: { ...(marks[kept.id] ?? {}), status: "pending" } };
        saveSoon();
        window.dispatchEvent(new CustomEvent("anur:marks-changed", { detail: { path: FILE } }));
      }
    }
    return null;
  }

  /** Options shown as added to the map, or not. */
  function markAdded(ids: readonly string[], on: boolean) {
    const set = new Set(ids);
    show({
      threads: shown.threads.map((t) => ({
        ...t,
        items: t.items.map((i) =>
          i.kind === "options"
            ? {
                ...i,
                added: i.options
                  .filter((o) => (set.has(o.id) ? on : i.added.includes(o.id)))
                  .map((o) => o.id),
              }
            : i,
        ),
      })),
    });
    saveSoon();
  }
  // ⌘Z or ⇧⌘Z reaching an option added here.
  window.addEventListener("anur:chat-step", (e) => {
    const { act, done } = (e as CustomEvent<ChatStepEvent>).detail;
    if (act.type === "web-option") markAdded(act.ids, done);
  });

  return {
    get: () => shown,
    subscribe: (listen: () => void) => {
      listeners.add(listen);
      return () => {
        listeners.delete(listen);
      };
    },
    view: () => view,
    saveNow,

    byHand() {
      start(`# ${UNNAMED}\n`);
      saveNow();
    },
    clear() {
      clear();
      saveNow();
    },
    select(index: number) {
      selectedId = boxes[index]?.id ?? TITLE_ID;
      show({ selected: index, selectedBox: selectedId });
    },

    openThread(id: string | null) {
      show({ open: id === null ? null : threadIdOf(id) });
      saveSoon();
    },
    /** Resolves with why it couldn't be asked, or null once it's under way. */
    ask(message: string): string | null {
      // A command sent alone runs on the box it's about, as typed on the map (31.12).
      const run = sentCommand(message);
      if (run === "deeper" || run === "plan") return this.askFromMap(shown.selected, run);
      if (run === "build" || run === "check") {
        window.dispatchEvent(
          new CustomEvent("anur:map-section-action", {
            detail: {
              index: shown.selected,
              path: shown.tree?.sections[shown.selected]?.path ?? [],
              purpose: run,
            },
          }),
        );
        return null;
      }
      const why = newThread(shown.text === null ? TITLE_ID : selectedId, {
        kind: "person",
        text: message,
      });
      if (!why) track("thread.started", { purpose: "ask" });
      return why;
    },
    /**
     * /deeper or /plan on a box (31.5, 31.7): its ideas or its tasks, offered as
     * options under it to keep or drop; nothing is done.
     */
    askFromMap(index: number, kind: "deeper" | "plan"): string | null {
      const box = boxes[index];
      const name = box?.path.at(-1) ?? "this box";
      const prompt =
        kind === "deeper"
          ? `/deeper on the map: offer the narrower ideas inside "${name}" with offer_options under that box, each a title of a few words and a line or two of text. The person keeps any of them, each as its own box under it, and drops the rest. Don't change the map yourself. Keep your reply to a sentence or two. Don't rename this chat.`
          : `/plan on the map: offer the tasks that get "${name}" done with offer_options under that box, in the order they'd be done, the choice named "Tasks". Each task's title starts with a verb and names the tool it's done in when there is one (Gmail, Google Calendar, Figma, Linear, GitHub, Slack, Notion and so on), such as "Email Arjun the beta link"; its text says what it does and what it needs. Plan from what the map says; don't invent people or dates it doesn't name. Three to six tasks. Don't do any of them and don't change the map: the person keeps the tasks they want, each becomes a task, and runs it later. Keep your reply to a sentence or two. Don't rename this chat.`;
      const why = newThread(
        box?.id ?? TITLE_ID,
        { kind: "person", text: `/${kind}`, prompt },
        null,
        `/${kind}`,
        kind === "plan",
      );
      if (!why) track("thread.started", { purpose: "ask" });
      return why;
    },
    /** Execute and Fact-check on a box: each its own thread there. */
    askOn(index: number, label: string, prompt: string, purpose: "build" | "check"): string | null {
      const why = newThread(boxes[index]?.id ?? TITLE_ID, { kind: "person", text: label, prompt });
      if (!why) track("thread.started", { purpose });
      return why;
    },
    reply(id: string, message: string): string | null {
      return cantAsk(message) ?? send(id, { kind: "person", text: message });
    },
    stop(thread: string) {
      stopTurn(thread);
      track("work.acted", { act: "stop" });
    },
    deleteThread(viewId: string) {
      const id = threadIdOf(viewId);
      stopTurn(id);
      show({
        threads: shown.threads.filter((t) => t.id !== id),
        turns: shown.turns.filter((t) => t.thread !== id),
        open: shown.open === id ? null : shown.open,
      });
      saveNow();
    },

    /** Use, Explore or Skip, the same from the map's box and the thread's card. */
    choose(option: string, act: Act): string | null {
      const why = choose(option, act);
      if (!why) track("choice.acted", { act });
      return why;
    },
    signIn() {
      helper.send({ type: "sign-in" });
    },
    checkAgent() {
      if (shown.link.kind === "on") helper.send({ type: "check-agent" });
    },

    undoChange(id: string) {
      if (!view || shown.undoable !== id) return;
      undo(view);
      last = null;
      show({
        undoable: null,
        threads: shown.threads.map((t) => ({
          ...t,
          items: t.items.map((i) =>
            i.kind === "changed" && i.id === id ? { ...i, undone: true } : i,
          ),
        })),
      });
      saveSoon();
    },

    /** What the map asks of the desktop's main process, kept here instead. */
    store: {
      read: () => ({
        ids: boxes.map((b) => b.id),
        positions: { ...positions },
        marks: { ...marks },
      }),
      mark(section: string, set: { status?: SectionStatus | null; owner?: string | null }) {
        const m = { ...(marks[section] ?? {}) };
        if (set.status !== undefined) {
          if (set.status) m.status = set.status;
          else delete m.status;
        }
        if (set.owner !== undefined) {
          if (set.owner) m.owner = set.owner;
          else delete m.owner;
        }
        marks = { ...marks, [section]: m };
        saveSoon();
      },
      people: () => people.map((p) => ({ handle: null, name: p.name, icon: p.icon })),
      /** Someone added as an owner, or a new icon for them. */
      setPerson(name: string, icon: PersonIcon | null) {
        const had = people.find((p) => p.name === name);
        people = had
          ? people.map((p) => (p === had && icon ? { ...p, icon } : p))
          : [...people, { name, icon: icon ?? defaultIcon(name) }];
        saveSoon();
      },
      threads: () => mapViews(shown.threads, boxes, new Set(shown.turns.map((t) => t.thread))),
      place(moved: Record<string, { x: number; y: number } | null>) {
        const next = new Map(Object.entries(positions));
        for (const [id, at] of Object.entries(moved)) {
          if (at) next.set(id, at);
          else next.delete(id);
        }
        positions = Object.fromEntries(next);
        saveSoon();
      },
      ink: () => ink,
      draw(add: InkStroke[], erase: string[]) {
        ink = [...ink.filter((s) => !erase.includes(s.id)), ...add];
        saveSoon();
      },
    },

    /** Another tab took the map: this one stops writing. */
    release() {
      saveNow();
      released = true;
      helper.close();
    },
  };
}

export type Session = ReturnType<typeof createSession>;
