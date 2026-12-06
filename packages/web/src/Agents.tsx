/**
 * The agents on this Mac, off the header's status (34.3): every agent Anur
 * supports as Anur Connect found it, each switched on for chats as in the
 * Mac app's Settings → Agents, the one new chats start on, Connect's own
 * version, and Anur for Mac in one line (34.7).
 */
import { useEffect, useState } from "react";
import { isAgentId } from "../../desktop/src/shared/agents.ts";
import { track } from "../../desktop/src/renderer/src/usage.ts";
import { agentDetail, canSwitch } from "./agents-list.ts";
import { MAC_APP_URL } from "./Connect.tsx";
import type { Link } from "./connection.ts";
import { AgentMark, Switch } from "./shared-ui.ts";

type On = Extract<Link, { kind: "on" }>;

export function AgentsMenu({
  link,
  label,
  acts,
}: {
  link: On;
  label: string;
  acts: {
    setAgent: (id: string, on: boolean) => void;
    setDefault: (id: string) => void;
    update: () => void;
  };
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest(".web-agents")) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const on = link.agents.filter((a) => a.on);
  return (
    <div className="web-agents">
      <button
        type="button"
        className="web-status opens"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <i className={link.agent.state === "ready" ? "on" : ""} />
        <span role="status">{label}</span>
      </button>
      {open ? (
        <div className="web-agents-menu" role="dialog" aria-label="Agents on this Mac">
          <div className="web-agents-head">Agents on this Mac</div>
          {link.agents.map((a) => {
            const d = agentDetail(a);
            return (
              <div key={a.id} className={`web-agent${a.runs && a.state === "ready" ? "" : " off"}`}>
                <span className="web-agent-mark">
                  {isAgentId(a.id) ? <AgentMark agent={a.id} /> : null}
                </span>
                <span className="web-agent-text">
                  <span className="web-agent-name">{a.name}</span>
                  <span className="web-agent-sub">
                    {d.text}
                    {d.get ? (
                      <>
                        {" · "}
                        <a
                          className="web-quiet-link"
                          href={a.install}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {d.get}
                        </a>
                      </>
                    ) : null}
                  </span>
                </span>
                <Switch
                  on={a.on === true}
                  label={a.name}
                  disabled={!canSwitch(a, link.agents)}
                  onChange={(next) => {
                    acts.setAgent(a.id, next);
                  }}
                />
              </div>
            );
          })}
          {on.length > 1 ? (
            <label className="web-agents-line">
              <span>New chats start on</span>
              <select
                value={link.start ?? on[0]?.id ?? ""}
                onChange={(e) => {
                  acts.setDefault(e.target.value);
                }}
              >
                {on.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="web-agents-foot">
            {link.newer && link.updates ? (
              <span className="web-agents-line">
                <span>Anur Connect {link.newer} is ready</span>
                <button
                  type="button"
                  className="settings-button"
                  onClick={() => {
                    track("helper.update_clicked", {});
                    acts.update();
                  }}
                >
                  Update
                </button>
              </span>
            ) : (
              <span>Anur Connect {link.app ?? "from this Mac"}</span>
            )}
            <span>
              Your own folders, every agent, offline:{" "}
              <a
                className="web-quiet-link"
                href={MAC_APP_URL}
                onClick={() => {
                  track("web.mac_app_clicked", { where: "agents" });
                }}
              >
                Get Anur for Mac
              </a>
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
