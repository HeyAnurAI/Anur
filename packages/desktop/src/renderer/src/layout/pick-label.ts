/**
 * What the message box's one picker says: the agent's own choices as they stand,
 * the model first, then the rest in the agent's order. Only a mode still where a
 * chat starts goes unsaid: Auto where the agent offers it (Anur starts chats there),
 * else the agent's own first mode, as Kiro's Default. Anything else an agent offers
 * (a model, an effort) is named, so nothing a separate picker used to show is hidden.
 */
type Option = {
  id: string;
  current: string;
  choices: readonly { value: string; name: string }[];
};

const nameOf = (o: Option) => o.choices.find((c) => c.value === o.current)?.name ?? o.current;

/** The mode a chat starts in, for this agent. */
const startMode = (o: Option) =>
  o.choices.some((c) => c.value === "auto") ? "auto" : o.choices[0]?.value;

export function pickLabel(options: readonly Option[]): string {
  const said = [
    ...options.filter((o) => o.id === "model"),
    ...options.filter((o) => o.id !== "model" && !(o.id === "mode" && o.current === startMode(o))),
  ].map(nameOf);
  // An agent whose only choice is a mode it starts in still needs a word on its button.
  if (said.length > 0) return said.join(" · ");
  return options[0] ? nameOf(options[0]) : "";
}
