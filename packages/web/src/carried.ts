/**
 * Inputs on the web as on the Mac (4.3, 4.4), from core's shared rules: what an agent
 * brought in, carried to later threads on its box and below. All of it stays in this browser.
 */
import {
  captureCall,
  inputHead,
  inputListLine,
  inputsBlock,
  linksIn,
  NO_INPUTS,
  NO_SUCH_INPUT,
  usedText,
  type Captured,
} from "@anur/core";
import type { Kept } from "./box-ids.ts";
import type { Thread } from "./saved.ts";

/** One input a thread's agent brought in, kept with the thread. */
export type KeptInput = {
  id: string;
  turn: string;
  source: Captured["source"];
  label: string;
  ref: string;
  /** Its content when it was read; null for a pointer. */
  text: string | null;
  trust: Captured["trust"];
  at: string;
};

/** An input as a thread receives it: kept by an earlier thread, or a link someone wrote. */
export type Carried = {
  id: string;
  source: Captured["source"] | "link";
  label: string;
  ref: string;
  text: string | null;
  trust: Captured["trust"];
  at: string;
};

/** The most of one input's content kept in the browser. */
export const INPUT_TEXT_MAX = 100_000;

const WRITES = /^(Write|Edit|MultiEdit|NotebookEdit)$/;

/** A short stable ID for a link, so the same link keeps its ID across turns. */
function linkId(url: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) h = Math.imul(h ^ url.charCodeAt(i), 0x01000193);
  return `link-${(h >>> 0).toString(36)}`;
}

/**
 * A finished step as the thread keeps it: an input when it brought something
 * in (core's captureCall), and the files it wrote, which never come back as inputs.
 */
export function keepStep(
  thread: Pick<Thread, "inputs" | "made">,
  step: { turn: string; name: string; input: unknown; output: unknown },
  now: string,
): Pick<Thread, "inputs" | "made"> | null {
  const fields = (step.input ?? {}) as Record<string, unknown>;
  if (WRITES.test(step.name) && typeof fields.file_path === "string")
    return { made: [...new Set([...(thread.made ?? []), fields.file_path])] };
  const made = new Set(thread.made ?? []);
  const got = captureCall(step, (file) =>
    made.has(file) ? { kind: "own" } : { kind: "outside", file },
  );
  if (!got) return null;
  const input: KeptInput = {
    id: crypto.randomUUID(),
    turn: step.turn,
    source: got.source,
    label: got.label.slice(0, 300),
    ref: got.ref.slice(0, 2_000),
    text: got.text === null ? null : got.text.slice(0, INPUT_TEXT_MAX),
    trust: got.trust,
    at: now,
  };
  return { inputs: [...(thread.inputs ?? []), input] };
}

/** The box and every box above it, by ID. */
function boxAndAbove(boxes: readonly Kept[], box: string): Set<string> {
  const path = boxes.find((b) => b.id === box)?.path;
  if (!path) return new Set([box]);
  return new Set(
    boxes
      .filter((b) => b.path.length <= path.length && b.path.every((p, i) => path[i] === p))
      .map((b) => b.id),
  );
}

/**
 * What reaches `thread`, as on the Mac (carriedFor): the links people wrote in
 * threads on its box or above, and what those threads' agents brought in, its
 * own agent's reads aside; the latest of each.
 */
export function carriedFor(
  threads: readonly Thread[],
  boxes: readonly Kept[],
  thread: Thread,
): Carried[] {
  const above = boxAndAbove(boxes, thread.box);
  const found: Carried[] = [];
  for (const t of threads) {
    if (!above.has(t.box)) continue;
    for (const i of t.items)
      if (i.kind === "message" && i.role === "person")
        for (const url of linksIn(i.text))
          found.push({
            id: linkId(url),
            source: "link",
            label: url,
            ref: url,
            text: null,
            trust: "untrusted",
            at: t.lastAt,
          });
    if (t.id === thread.id) continue;
    for (const i of t.inputs ?? []) found.push(i);
  }
  const latest = new Map<string, Carried>();
  for (const c of found.sort((a, b) => a.at.localeCompare(b.at)))
    latest.set(`${c.source}\u0000${c.ref}`, c);
  return [...latest.values()];
}

/** The inputs part of what the agent is sent, as the Mac's bundle words it. */
export function inputsText(carried: readonly Carried[]): string {
  return inputsBlock(carried).join("\n").trim();
}

/** What a thread's agent used, for a session started fresh, as the Mac sends it. */
export function usedOf(thread: Thread): string | null {
  return usedText(
    thread.items.flatMap((i) =>
      i.kind === "tool"
        ? [{ kind: "tool", name: i.title, input: undefined, status: i.status }]
        : [],
    ),
  );
}

/** anur_list_inputs, worded as on the Mac. */
export function listInputs(carried: readonly Carried[]): string {
  if (carried.length === 0) return NO_INPUTS;
  return carried.map(inputListLine).join("\n");
}

/** anur_read_input: the snapshot kept in this browser; a link is the agent's to fetch. */
export function readInput(carried: readonly Carried[], id: string): { ok: boolean; text: string } {
  const c = carried.find((x) => x.id === id);
  if (!c) return { ok: false, text: NO_SUCH_INPUT };
  const head = inputHead(c);
  if (c.source === "link")
    return { ok: true, text: `${head}\nFetch it with your own fetch tool: ${c.ref}` };
  if (c.text === null)
    return { ok: true, text: `${head}\nRead it with your own read tool: ${c.ref}` };
  const when = c.source === "file" ? "\nThe snapshot from when it was read." : "";
  return { ok: true, text: `${head}${when}\n\n${c.text}` };
}
