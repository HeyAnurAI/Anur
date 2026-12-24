/**
 * Picking who answers before any session exists: the agent, then its model,
 * effort and the rest. One piece for every place that asks ahead of a chat: a
 * new chat's box, the first question on an empty tab, and a plugin's panel.
 */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { AgentRow, SessionOption } from "../../../shared/ipc-contract.ts";
import { AGENTS, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import { AgentMark } from "./AgentMark.tsx";
import {
  AgentPicker,
  OptionsPicker,
  openAgents,
  pickBeforeSession,
  withPicks,
  type PickKeeper,
} from "./AgentPicker.tsx";
import { keptFor } from "./agent-picks-pref.ts";

/** The agents a person can ask now: switched on and ready to run. */
export const agentsReady = (rows: readonly AgentRow[]): AgentId[] =>
  rows.filter((r) => r.on && r.ready && !r.soon).map((r) => r.id);

/** The picks an agent's choices open with: the person's last ones for chats, unless a caller keeps its own. */
export type Lay = (options: SessionOption[], agent: AgentId) => SessionOption[];

/**
 * An agent's choices before a session, kept current: read once, again on
 * coming back to Anur while none could be read (signed in meanwhile), and as
 * the agent lists more. `lay` sets the picks they open with.
 */
export function useAgentChoices(
  agent: AgentId | null | undefined,
  lay: Lay = keptFor,
): [SessionOption[], Dispatch<SetStateAction<SessionOption[]>>] {
  const [options, setOptions] = useState<SessionOption[]>([]);
  const layNow = useRef(lay);
  layNow.current = lay;
  useEffect(() => {
    setOptions([]);
    if (!agent) return;
    let current = true;
    void anur.call("agent:options", { agent }).then((r) => {
      if (current) setOptions(layNow.current(r.options, agent));
    });
    const again = () => {
      void anur.call("agent:options", { agent }).then((r) => {
        if (current) setOptions((now) => (now.length > 0 ? now : layNow.current(r.options, agent)));
      });
    };
    window.addEventListener("focus", again);
    // Read again in the background: the first time, or with newer choices.
    const off = anur.on("agent:options", (e) => {
      if (e.agent === agent) setOptions((now) => withPicks(layNow.current(e.options, agent), now));
    });
    return () => {
      current = false;
      window.removeEventListener("focus", again);
      off();
    };
  }, [agent]);
  return [options, setOptions];
}

/**
 * The agent and its choices, side by side: the agent's menu when more than one
 * is on, then its model, effort and the rest in one menu. With one agent on
 * there's no agent menu; `lone` shows its mark instead, and the choices' menu
 * leads to the others.
 */
export function AgentChoices({
  agent,
  agents,
  options,
  disabled = false,
  lone = false,
  up = true,
  keeper,
  onAgent,
  setOptions,
}: {
  agent: AgentId;
  agents: readonly AgentId[];
  options: readonly SessionOption[];
  disabled?: boolean;
  /** One agent on: its mark alone, its name on hover. */
  lone?: boolean;
  /** The choices' menu opens upward, as under a message box; downward where there's room below. */
  up?: boolean;
  /** Where a pick is kept and what picks a model's own choices open with; a chat's unless said. */
  keeper?: PickKeeper;
  onAgent: (agent: AgentId) => void;
  setOptions: Dispatch<SetStateAction<SessionOption[]>>;
}) {
  return (
    <>
      {agents.length > 1 || !lone ? (
        <AgentPicker value={agent} agents={agents} disabled={disabled} up={up} onChange={onAgent} />
      ) : (
        <span className="think-pick think-pick-only" title={AGENTS[agent].name}>
          <AgentMark agent={agent} />
        </span>
      )}
      <OptionsPicker
        options={options}
        // One agent, so no agent menu: this one leads to the others.
        onMore={agents.length <= 1 ? openAgents : null}
        disabled={disabled}
        up={up}
        onChange={(id, value) => {
          pickBeforeSession(agent, id, value, setOptions, keeper);
        }}
      />
    </>
  );
}

/** The agents that can be asked now and the one a new chat would run on, kept current. */
export function useAgentsReady(): { agents: AgentId[]; first: AgentId | null } {
  const [now, setNow] = useState<{ agents: AgentId[]; first: AgentId | null }>({
    agents: [],
    first: null,
  });
  useEffect(() => {
    let current = true;
    const read = () => {
      void Promise.all([anur.call("agents:list", {}), anur.call("settings:get", {})])
        .then(([a, s]) => {
          if (!current) return;
          const agents = agentsReady(a.agents);
          setNow({
            agents,
            first: agents.includes(s.defaultAgent) ? s.defaultAgent : (agents[0] ?? null),
          });
        })
        .catch(() => undefined);
    };
    read();
    window.addEventListener("anur:settings-changed", read);
    window.addEventListener("focus", read);
    const off = anur.on("agents:changed", read);
    return () => {
      current = false;
      window.removeEventListener("anur:settings-changed", read);
      window.removeEventListener("focus", read);
      off();
    };
  }, []);
  return now;
}
