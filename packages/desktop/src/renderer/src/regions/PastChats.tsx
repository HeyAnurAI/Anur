import { useEffect, useMemo, useRef, useState } from "react";
import type { Response } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";

/**
 * Bring a past chat into a map's chat (R-D35BYR): one from an agent Anur runs,
 * picked from a list, or one from the Claude app or claude.ai, pasted or picked
 * from Claude's export. Either way it's attached as a Markdown transcript.
 */

type Listed = Response<"pastchats:list">["chats"][number];
type FromExport = { id: string; title: string; at: string };
type Row = {
  key: string;
  title: string;
  folder: string;
  day: string;
  agent: Listed["agent"] | null;
  take: () => Promise<Response<"pastchats:take">>;
};

const AGENT_NAME: Record<Listed["agent"], string> = { "claude-code": "Claude Code", kiro: "Kiro" };

/** "Today", "Yesterday", or the day, as the files panel says it. */
function dayOf(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

const tilde = (p: string) => p.replace(/^\/Users\/[^/]+/, "~");

export function PastChats({
  from,
  onAttach,
  onClose,
}: {
  from: "agents" | "claude";
  onAttach: (path: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [agent, setAgent] = useState<Listed["agent"] | null>(null);
  const [chats, setChats] = useState<Listed[] | null>(null);
  const [here, setHere] = useState<string | null>(null);
  /** For a chat from Claude: pasted, or picked from its export. */
  const [how, setHow] = useState<"paste" | "export">("paste");
  const [pasted, setPasted] = useState("");
  const [exported, setExported] = useState<{ zip: string; chats: FromExport[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taking, setTaking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (from !== "agents") return;
    void anur.call("pastchats:list", {}).then((r) => {
      setChats(r.chats);
    });
    void anur.call("folder:current", {}).then((f) => {
      setHere(f?.path ?? null);
    });
  }, [from]);
  useEffect(() => {
    input.current?.focus();
  }, [from, how, exported]);

  const take = async (run: () => Promise<Response<"pastchats:take">>) => {
    setTaking(true);
    setError(null);
    const r = await run();
    setTaking(false);
    if (r.kind === "saved") {
      onAttach(r.path);
      onClose();
    } else setError(r.reason);
  };

  const q = query.trim().toLowerCase();
  const agentsListed = useMemo(() => [...new Set((chats ?? []).map((c) => c.agent))], [chats]);
  const groups = useMemo((): { title: string | null; rows: Row[] }[] => {
    if (from === "agents") {
      const shown = (chats ?? []).filter(
        (c) =>
          (!agent || c.agent === agent) &&
          (!q || c.title.toLowerCase().includes(q) || (c.folder ?? "").toLowerCase().includes(q)),
      );
      const isHere = (c: Listed) =>
        !!here && !!c.folder && (c.folder === here || c.folder.startsWith(`${here}/`));
      const row = (c: Listed, withFolder: boolean): Row => ({
        key: `${c.agent}:${c.id}`,
        title: c.title,
        folder: withFolder && c.folder ? tilde(c.folder) : "",
        day: dayOf(c.at),
        agent: c.agent,
        take: () => anur.call("pastchats:take", { agent: c.agent, id: c.id }),
      });
      const mine = shown.filter(isHere).map((c) => row(c, false));
      const rest = shown.filter((c) => !isHere(c)).map((c) => row(c, true));
      return [
        { title: mine.length ? `This folder · ${here?.split("/").pop() ?? ""}` : null, rows: mine },
        { title: mine.length && rest.length ? "Other folders" : null, rows: rest },
      ].filter((g) => g.rows.length);
    }
    if (how === "export" && exported) {
      const rows = exported.chats
        .filter((c) => !q || c.title.toLowerCase().includes(q))
        .map((c): Row => ({
          key: c.id,
          title: c.title,
          folder: "",
          day: dayOf(c.at),
          agent: null,
          take: () => anur.call("pastchats:take-export", { zip: exported.zip, id: c.id }),
        }));
      return rows.length ? [{ title: null, rows }] : [];
    }
    return [];
  }, [from, chats, agent, q, here, how, exported]);
  const rows = groups.flatMap((g) => g.rows);
  useEffect(() => {
    setActive(0);
  }, [query, agent, exported]);
  useEffect(() => {
    list.current
      ?.querySelector(`[data-index="${String(active)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const searching = from === "agents" || (how === "export" && !!exported);
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (searching && e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, rows.length - 1));
    } else if (searching && e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (searching && e.key === "Enter") {
      e.preventDefault();
      const r = rows[active];
      if (r && !taking) void take(r.take);
    }
  };

  let index = 0;
  return (
    <div
      className="palette-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="palette past-chats"
        role="dialog"
        aria-modal="true"
        aria-label={from === "agents" ? "A past chat" : "A chat from Claude"}
        onKeyDown={keys}
      >
        <div className="past-chats-head">
          <b>{from === "agents" ? "A past chat" : "A chat from Claude"}</b>
          {from === "agents" && agentsListed.length > 1 ? (
            <div className="past-chats-seg" role="group" aria-label="Agent">
              {[null, ...agentsListed].map((a) => (
                <button
                  type="button"
                  key={a ?? "all"}
                  aria-pressed={agent === a}
                  onClick={() => {
                    setAgent(a);
                  }}
                >
                  {a ? AGENT_NAME[a] : "All"}
                </button>
              ))}
            </div>
          ) : null}
          {from === "claude" ? (
            <div className="past-chats-seg" role="group" aria-label="How">
              <button
                type="button"
                aria-pressed={how === "paste"}
                onClick={() => {
                  setHow("paste");
                }}
              >
                Paste it
              </button>
              <button
                type="button"
                aria-pressed={how === "export"}
                onClick={() => {
                  setHow("export");
                }}
              >
                From Claude's export
              </button>
            </div>
          ) : null}
        </div>
        {searching ? (
          <input
            autoComplete="off"
            ref={input}
            className="palette-input"
            placeholder="Search chats"
            aria-label="Search chats"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
          />
        ) : null}
        {from === "claude" && how === "paste" ? (
          <>
            <textarea
              autoComplete="off"
              className="past-chats-paste"
              placeholder="Paste the whole chat here"
              aria-label="The chat, pasted"
              value={pasted}
              onChange={(e) => {
                setPasted(e.target.value);
              }}
              autoFocus
            />
            <p className="past-chats-hint quiet">
              In Claude, open the chat, press ⌘A then ⌘C, and paste it here.
            </p>
          </>
        ) : null}
        {from === "claude" && how === "export" && !exported ? (
          <div className="past-chats-empty">
            <button
              type="button"
              className="report-btn"
              onClick={() => {
                setError(null);
                void anur.call("pastchats:open-export", {}).then((r) => {
                  if (r.kind === "chats") setExported({ zip: r.zip, chats: r.chats });
                  else if (r.kind === "failed") setError(r.reason);
                });
              }}
            >
              Open Claude's export…
            </button>
            <p className="quiet">
              In Claude, Settings → Privacy → Export data sends a .zip of every chat. Open it here
              to pick one.
            </p>
          </div>
        ) : null}
        {searching ? (
          <ul className="palette-list" ref={list} aria-label="Chats">
            {from === "agents" && chats === null ? (
              <li className="palette-item quiet">Looking for chats…</li>
            ) : null}
            {groups.map((g) => (
              <li key={g.title ?? "all"}>
                {g.title ? <div className="palette-heading">{g.title}</div> : null}
                <ul className="palette-group">
                  {g.rows.map((r) => {
                    const i = index++;
                    return (
                      <li key={r.key}>
                        <button
                          type="button"
                          data-index={i}
                          className={`palette-item palette-action past-chat${i === active ? " active" : ""}`}
                          disabled={taking}
                          onMouseMove={() => {
                            if (i !== active) setActive(i);
                          }}
                          onClick={() => {
                            void take(r.take);
                          }}
                        >
                          {r.agent ? (
                            <span className={`past-chat-agent ${r.agent}`}>
                              {AGENT_NAME[r.agent]}
                            </span>
                          ) : null}
                          <span className="truncate">{r.title}</span>
                          {r.folder ? (
                            <span className="quiet truncate past-chat-folder">{r.folder}</span>
                          ) : null}
                          <span className="quiet past-chat-day">{r.day}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
            {rows.length === 0 && (chats !== null || from === "claude") ? (
              <li className="palette-item quiet">
                {q
                  ? "No chat matches"
                  : from === "agents"
                    ? "No past chats on this Mac"
                    : "No chats in this export"}
              </li>
            ) : null}
          </ul>
        ) : null}
        {error ? <p className="past-chats-error">{error}</p> : null}
        <div className="past-chats-foot">
          <button type="button" className="report-btn" onClick={onClose}>
            Cancel
          </button>
          {from === "claude" && how === "paste" ? (
            <button
              type="button"
              className="report-btn primary"
              disabled={!pasted.trim() || taking}
              onClick={() => {
                void take(() => anur.call("pastchats:paste", { text: pasted }));
              }}
            >
              Attach
            </button>
          ) : (
            <button
              type="button"
              className="report-btn primary"
              disabled={!rows[active] || taking}
              onClick={() => {
                const r = rows[active];
                if (r) void take(r.take);
              }}
            >
              {taking ? "Attaching…" : "Attach"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
