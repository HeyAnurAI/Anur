import { useEffect, useRef, useState } from "react";
import type { AgentCommand } from "@anur/core";
import { AGENTS, runsThreads, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import type { SlashItem } from "../layout/slash-list.ts";
import { AgentMark } from "./AgentMark.tsx";
import { AnurIcon } from "./Icons.tsx";

/** What the agent offers in this window's folder, as it lists it and whenever that changes. */
export function useAgentCommands(agent: AgentId | null | undefined): readonly AgentCommand[] {
  const [commands, setCommands] = useState<readonly AgentCommand[]>([]);
  useEffect(() => {
    setCommands([]);
    if (!agent || !runsThreads(agent)) return;
    let current = true;
    void anur.call("agent:commands", { agent }).then(
      (r) => {
        if (current) setCommands((now) => (r.commands.length > 0 ? r.commands : now));
      },
      () => undefined,
    );
    const off = anur.on("agent:commands", (e) => {
      if (e.agent === agent) setCommands(e.commands);
    });
    return () => {
      current = false;
      off();
    };
  }, [agent]);
  return commands;
}

/** The chat box's `/` list, over the box: Anur's actions, then the agent's commands and skills. */
export function SlashList({
  id,
  items,
  at,
  agent,
  onPick,
}: {
  id: string;
  items: readonly SlashItem[];
  /** The one the keys are on. */
  at: number;
  agent: AgentId;
  onPick: (item: SlashItem) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at, items]);
  return (
    <div className="slash-list" id={id} role="listbox" aria-label="Actions and skills" ref={list}>
      {items.map((item, i) => (
        <div key={`${item.by}${item.by === "agent" ? item.invoke : item.word}`}>
          {item.by !== items[i - 1]?.by ? (
            <div className="slash-by" aria-hidden="true">
              {item.by === "anur" ? (
                <>
                  <AnurIcon />
                  Anur
                </>
              ) : (
                <>
                  <AgentMark agent={agent} />
                  {AGENTS[agent].name}
                </>
              )}
            </div>
          ) : null}
          <div
            id={`${id}-${String(i)}`}
            className="slash-item"
            role="option"
            aria-selected={i === at}
            // Before the box loses the keys: a click picks, and the typing goes on.
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(item);
            }}
          >
            <span className="slash-word">{item.word}</span>
            <span className="slash-says truncate">{item.says}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
