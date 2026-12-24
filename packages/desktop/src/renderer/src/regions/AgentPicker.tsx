/**
 * Choosing which agent a thread talks to, its options, and signing in to one.
 */
import { Fragment, useState } from "react";
import { createPortal } from "react-dom";
import type { AgentSignIn, SessionOption, ThreadView } from "../../../shared/ipc-contract.ts";
import { AGENTS, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import { AgentMark } from "./AgentMark.tsx";
import { keepPick, keptFor } from "./agent-picks-pref.ts";
import { isSwitch, pickLabel } from "../layout/pick-label.ts";
import { PanelMenu } from "./PanelMenu.tsx";

/** The agent that ran an item's turn; the thread's own when the turn didn't say. */
export const turnAgent = (t: ThreadView, item: ThreadView["items"][number]): AgentId =>
  ("turn" in item ? t.turnAgents?.[item.turn] : undefined) ?? t.agent;

/** Settings → Agents, where agents are switched on and off. */
export const openAgents = () => {
  window.dispatchEvent(new CustomEvent("anur:open-settings", { detail: { section: "agent" } }));
};

/**
 * The agents to pick from, each with its mark as the picker's button shows it, the one
 * picked ticked, then More agents…: the items of any menu that picks an agent (the
 * message box's, a task's in My tasks). Anur's own menu, since the Mac's has no pictures.
 */
export function AgentItems({
  agents,
  value,
  onPick,
  onMore,
}: {
  agents: readonly AgentId[];
  value: AgentId;
  onPick: (agent: AgentId) => void;
  onMore: () => void;
}) {
  return (
    <>
      <span className="panel-menu-part" role="group" aria-label="Agent">
        {agents.map((id) => (
          <button
            key={id}
            type="button"
            role="menuitemradio"
            aria-checked={id === value}
            data-agent={id}
            className="panel-menu-item with-icon"
            onClick={() => {
              onPick(id);
            }}
          >
            <AgentMark agent={id} />
            <span className="truncate">{AGENTS[id].name}</span>
            {id === value ? (
              <span className="panel-menu-tick" aria-hidden="true">
                ✓
              </span>
            ) : null}
          </button>
        ))}
      </span>
      <span className="panel-menu-part">
        <button type="button" role="menuitem" className="panel-menu-item" onClick={onMore}>
          More agents…
        </button>
      </span>
    </>
  );
}

/**
 * Which agent a thread runs on, among those switched on. With one agent on
 * there's nothing to pick, so it isn't shown; the menu ends in More agents….
 */
export function AgentPicker({
  value,
  agents,
  disabled,
  up = true,
  onChange,
}: {
  value: AgentId;
  agents: readonly AgentId[];
  disabled: boolean;
  /** Opens upward, as under a message box; downward where there's room below. */
  up?: boolean;
  onChange: (agent: AgentId) => void;
}) {
  // A thread on an agent since switched off still names it.
  const shown = agents.includes(value) ? agents : [value, ...agents];
  if (shown.length <= 1) return null;
  return (
    <PanelMenu
      label="Agent"
      title={AGENTS[value].name}
      className="think-picks think-agent"
      up={up}
      disabled={disabled}
      // The agent's mark alone, its name on hover: the box shows the model beside it (2026-12-11).
      button={
        <span className="think-pick">
          <AgentMark agent={value} />
        </span>
      }
    >
      {(close) => (
        <AgentItems
          agents={shown}
          value={value}
          onPick={(id) => {
            close();
            if (id !== value) onChange(id);
          }}
          onMore={() => {
            close();
            openAgents();
          }}
        />
      )}
    </PanelMenu>
  );
}

/** Newly read choices, keeping what the person already picked where it is still offered. */
export function withPicks(fresh: SessionOption[], now: SessionOption[]): SessionOption[] {
  return fresh.map((o) => {
    const picked = now.find((x) => x.id === o.id)?.current;
    return picked && o.choices.some((c) => c.value === picked) ? { ...o, current: picked } : o;
  });
}

/** No models to pick from yet: none read, or the lone one an agent names before it has listed them. */
export const modelsUnlisted = (options: readonly SessionOption[]): boolean =>
  options.length === 0 || (options.find((o) => o.id === "model")?.choices.length ?? 2) <= 1;

/**
 * Where a pick made before a session is kept, and the picks newly read choices
 * open with: a chat's are the person's last for that agent, on this computer.
 */
export type PickKeeper = {
  keep: (agent: AgentId, id: string, value: string) => void;
  lay: (options: SessionOption[], agent: AgentId) => SessionOption[];
};
const CHAT_PICKS: PickKeeper = { keep: keepPick, lay: keptFor };

/**
 * A pick in a menu before any session: kept at once, and for a model, the
 * choices that model brings read after (Kiro offers effort only once a model
 * other than auto is set; a GPT one adds "none"). An answer for a model
 * picked over since is dropped.
 */
export function pickBeforeSession(
  agent: AgentId,
  id: string,
  value: string,
  set: (fn: (now: SessionOption[]) => SessionOption[]) => void,
  keeper: PickKeeper = CHAT_PICKS,
): void {
  set((all) => all.map((x) => (x.id === id ? { ...x, current: value } : x)));
  keeper.keep(agent, id, value);
  if (id !== "model") return;
  void anur.call("agent:options-with", { agent, picks: [{ id, value }] }).then((r) => {
    if (r.options.length === 0) return;
    set((now) =>
      now.find((x) => x.id === "model")?.current === value
        ? withPicks(keeper.lay(r.options, agent), now)
        : now,
    );
  });
}

/** How wide a list opened beside the menu is, as `.panel-menu-beside` draws it. */
const BESIDE_W = 200;

/**
 * The message box's one picker: the agent's own choices in one menu, laid out as
 * Claude's apps lay theirs. Its models are listed first, to pick in one click. Each
 * other choice (effort, mode) is one row saying what is picked, and opens its list
 * beside the menu. A choice of off or on (Fast mode) is a switch. All of it is drawn
 * from what the agent reports, so another agent needs nothing new here. The menu stays
 * open after a pick: a choice can bring another with it, as a model brings Kiro's effort.
 */
export function OptionsPicker({
  options,
  disabled,
  onChange,
  onMore = null,
  up = true,
}: {
  options: readonly SessionOption[];
  disabled: boolean;
  /** Its menu opens upward, as under a message box; downward where the room is below. */
  up?: boolean;
  onChange: (id: string, value: string) => void;
  /** A last item that opens Settings → Agents, when no agent menu is shown. */
  onMore?: (() => void) | null;
}) {
  if (options.length === 0) return null;
  const label = pickLabel(options);
  return (
    <PanelMenu
      label={options.map((o) => o.name).join(", ")}
      title={label}
      className="think-picks"
      button={<span className="think-pick">{label}</span>}
      up={up}
      disabled={disabled}
    >
      {(close) => (
        <PickerChoices options={options} onChange={onChange} onMore={onMore} close={close} />
      )}
    </PanelMenu>
  );
}

/** That menu's items, there only while it is open: which list is open beside it goes with it. */
function PickerChoices({
  options,
  onChange,
  onMore,
  close,
}: {
  options: readonly SessionOption[];
  onChange: (id: string, value: string) => void;
  onMore: (() => void) | null;
  close: () => void;
}) {
  /** The row whose list is open beside the menu, and where that list goes. */
  const [beside, setBeside] = useState<{ id: string; top: number; left: number } | null>(null);
  const model = options.find((o) => o.id === "model");
  const switches = options.filter((o) => o !== model && isSwitch(o));
  const rows = options.filter((o) => o !== model && !isSwitch(o));
  /** Opens a row's list beside the menu: left of it, where the map or the page is. */
  const openBeside = (row: HTMLElement, id: string) => {
    const menu = row.closest(".panel-menu")?.getBoundingClientRect();
    const at = row.getBoundingClientRect();
    if (!menu) return;
    setBeside({ id, top: at.top - 5, left: Math.max(8, menu.left - BESIDE_W - 6) });
  };
  const choice = (o: SessionOption, c: SessionOption["choices"][number]) => (
    <button
      key={c.value}
      type="button"
      role="menuitemradio"
      aria-checked={c.value === o.current}
      // Its value as the agent names it, for checks that pick by it.
      data-value={c.value}
      className="panel-menu-item"
      title={c.description ?? undefined}
      onClick={() => {
        if (c.value !== o.current) onChange(o.id, c.value);
      }}
    >
      <span className="truncate">{c.name}</span>
      {c.value === o.current ? <span aria-hidden="true">✓</span> : null}
    </button>
  );
  return (
    <>
      {model ? (
        <span
          className="panel-menu-part"
          role="group"
          aria-label={model.name}
          onPointerEnter={() => {
            setBeside(null);
          }}
        >
          {model.choices.map((c) => choice(model, c))}
        </span>
      ) : null}
      {rows.length > 0 ? (
        <span className="panel-menu-part">
          {rows.map((o) => (
            <Fragment key={o.id}>
              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={beside?.id === o.id}
                data-option={o.id}
                className={`panel-menu-item panel-menu-row${beside?.id === o.id ? " open" : ""}`}
                onPointerEnter={(e) => {
                  openBeside(e.currentTarget, o.id);
                }}
                onClick={(e) => {
                  if (beside?.id === o.id) setBeside(null);
                  else openBeside(e.currentTarget, o.id);
                }}
              >
                <span>{o.name}</span>
                <span className="panel-menu-now">
                  {o.choices.find((c) => c.value === o.current)?.name ?? o.current}
                </span>
              </button>
              {beside?.id === o.id
                ? // Drawn on the page itself, not in the panel: it lies over the map or the page,
                  // and the panel's own layer sits under the map's bars. PanelMenu knows it by
                  // data-panel-menu-beside, so a press in it doesn't close the menu.
                  createPortal(
                    <span
                      className="panel-menu-part panel-menu-beside"
                      role="group"
                      aria-label={o.name}
                      data-panel-menu-beside
                      style={{ top: beside.top, left: beside.left }}
                      ref={(el) => {
                        // Whole in the window: a list opened near its foot moves up to fit.
                        if (!el) return;
                        const over = el.getBoundingClientRect().bottom - (window.innerHeight - 8);
                        if (over > 0) el.style.top = `${String(Math.max(8, beside.top - over))}px`;
                      }}
                    >
                      {o.choices.map((c) => choice(o, c))}
                    </span>,
                    document.body,
                  )
                : null}
            </Fragment>
          ))}
        </span>
      ) : null}
      {switches.length > 0 ? (
        <span
          className="panel-menu-part"
          onPointerEnter={() => {
            setBeside(null);
          }}
        >
          {switches.map((o) => (
            <button
              key={o.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={o.current === "on"}
              data-option={o.id}
              className="panel-menu-item"
              title={o.choices.find((c) => c.value === o.current)?.description ?? undefined}
              onClick={() => {
                onChange(o.id, o.current === "on" ? "off" : "on");
              }}
            >
              <span>{o.name}</span>
              <span
                className={`panel-switch${o.current === "on" ? " on" : ""}`}
                aria-hidden="true"
              />
            </button>
          ))}
        </span>
      ) : null}
      {onMore ? (
        <>
          <hr className="panel-menu-rule" />
          <button
            type="button"
            role="menuitem"
            className="panel-menu-item"
            onClick={() => {
              close();
              onMore();
            }}
          >
            More agents…
          </button>
        </>
      ) : null}
    </>
  );
}

/**
 * The agent isn't signed in: its own sign-ins, each run by Anur without a
 * terminal (3.16). The sign-in opens in the browser; once it's done, the
 * agent restarts and this goes away.
 */
export function SignInCard({ e }: { e: AgentSignIn }) {
  const name = AGENTS[e.agent].name;
  const waiting = e.signIn?.phase === "waiting";
  return (
    <div className="think-signin" role="group" aria-label={`Sign in to ${name}`}>
      <p className="think-signin-title">{name} isn't signed in</p>
      {waiting ? (
        <>
          <p className="quiet">Finish signing in in your browser. This updates when you're done.</p>
          <div className="think-signin-actions">
            {e.signIn?.url ? (
              <button
                type="button"
                className="think-button"
                onClick={() => {
                  void anur.call("link:open-external", { url: e.signIn?.url ?? "" });
                }}
              >
                Open the sign-in page again
              </button>
            ) : null}
            <button
              type="button"
              className="think-button"
              onClick={() => {
                void anur.call("agent:sign-in-cancel", { agent: e.agent });
              }}
            >
              Cancel
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="quiet">
            Threads run on your own {name} account. Sign in once here; it's the same sign-in as in
            your terminal.
          </p>
          {e.signIn?.phase === "failed" && e.signIn.message ? (
            <p className="think-error">{e.signIn.message}</p>
          ) : null}
          <div className="think-signin-actions">
            {e.auth.methods.map((m, i) => (
              <button
                key={m.id}
                type="button"
                className={`think-button${i === 0 ? " primary" : ""}`}
                title={m.description ?? undefined}
                onClick={() => {
                  void anur.call("agent:sign-in", { agent: e.agent, method: m.id });
                }}
              >
                {signInLabel(m.name)}
              </button>
            ))}
          </div>
          {e.auth.methods.length === 0 ? (
            <p className="quiet">
              Sign in from a terminal with <code>claude</code>, then come back.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

/** A sign-in's button: what it is, in plain words. */
export const signInLabel = (name: string) =>
  /subscription/i.test(name)
    ? "Sign in with your Claude account"
    : /console/i.test(name)
      ? "Use an Anthropic Console account"
      : `Sign in: ${name}`;
