import { commandOf, offeredCommands, type AgentCommand } from "@anur/core";
import { sentAction, type NameCommand } from "./name-command.ts";

/**
 * What the chat's `/` list offers (mock: AnurObsidian `engineering/mocks/Mock - Slash List and
 * Agent Skills.html`): Anur's own actions, then the agent's commands and skills. It opens on a
 * slash that starts the message, and closes at the first space: the words after are the input.
 */
export type SlashItem = { word: string; says: string | null } & (
  { by: "anur" } | { by: "agent"; invoke: string }
);

export type SlashAction = { run: NameCommand; word: string; says: string };

export function slashItems(
  text: string,
  actions: readonly SlashAction[],
  commands: readonly AgentCommand[],
): SlashItem[] {
  const m = /^\/(\S*)$/.exec(text);
  if (!m) return [];
  const typed = (m[1] ?? "").toLowerCase();
  const at = (x: { word: string }) => x.word.slice(1).toLowerCase().indexOf(typed);
  const exact = (x: { word: string }) => x.word.slice(1).toLowerCase() === typed;
  /** The name typed in full first (Enter runs the top one), then those that start with it, then those that only hold it. */
  const fits = <T extends { word: string }>(items: T[]): T[] => [
    ...items.filter(exact),
    ...items.filter((x) => at(x) === 0 && !exact(x)),
    ...items.filter((x) => at(x) > 0),
  ];
  const ours: SlashItem[] = fits(
    actions.map(({ word, says }) => ({ by: "anur" as const, word, says })),
  );
  const theirs: SlashItem[] = fits(
    offeredCommands(commands).map((c) => ({
      by: "agent" as const,
      word: `/${c.name}`,
      says: c.description ?? c.hint,
      invoke: c.invoke,
    })),
  );
  // Anur's are on top, unless only the agent has the very name typed.
  return theirs.some(exact) && !ours.some(exact) ? [...theirs, ...ours] : [...ours, ...theirs];
}

/** A pick holds only while its name still starts the message: typed over, the words say what runs. */
export const pickHolds = (text: string, word: string): boolean => {
  const t = text.trimStart();
  return t === word || (t.startsWith(word) && /\s/.test(t.charAt(word.length)));
};

/**
 * Where the name of what the message would run sits in it, for the box to colour; null when
 * it is only words. It asks what a send asks (`sentAction`, `commandOf`), so the colour never
 * promises a run that won't happen. `picked` is the agent's own, picked from the list.
 */
export function runsName(
  text: string,
  actions: readonly SlashAction[],
  commands: readonly AgentCommand[],
  picked?: string,
): { from: number; to: number } | null {
  const ours = !picked && actions.length > 0 && sentAction(text) !== null;
  if (!ours && !commandOf(text, commands, picked)) return null;
  const from = text.length - text.trimStart().length;
  const name = /^\S+/.exec(text.slice(from))?.[0] ?? "";
  return { from, to: from + name.length };
}
