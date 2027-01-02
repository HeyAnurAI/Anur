import { Fragment, useCallback, useEffect, useState } from "react";
import type {
  AgentRow,
  AgentSkill,
  FolderState,
  UpdateState,
} from "../../../shared/ipc-contract.ts";
import type { AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import { REPO_URL } from "../../../shared/github.ts";
import { FEATURES } from "../../../shared/features.ts";
import { connectTracker, disconnectTracker, useTrackers } from "./IssueOnMap.tsx";
import { AgentMark } from "./AgentMark.tsx";
import { CloseIcon, EyeIcon, TrashIcon } from "./Icons.tsx";
import { Switch } from "./Switch.tsx";
import { PluginIcon, VerifiedTick } from "./PluginIcon.tsx";
import { type ThemePref, applyTheme, loadTheme, saveTheme } from "./theme-pref.ts";
import { saveNewChatPrivacy, useNewChatPrivacy } from "./new-chat-privacy-pref.ts";
import { type PageFont, applyPageFont, loadPageFont, savePageFont } from "./font-pref.ts";
import { type DocView, loadDocView, saveDocView } from "./doc-view-pref.ts";
import { openConnect } from "./ConnectWindow.tsx";
import { VoicePicker } from "./VoicePicker.tsx";

/**
 * Settings (task 2.25), from the gear, the plugins icon or ⌘,. Laid out as
 * Mock 7. What Anur can do now is live; what arrives with a later group
 * says which, so nothing on this screen is a switch that does nothing.
 */

export type SettingsSection =
  "general" | "appearance" | "voice" | "agent" | "storage" | "browser" | "core" | "community";

type Section = {
  id: SettingsSection;
  label: string;
  group?: string;
  beta?: boolean;
  web?: boolean;
};

/** `web`: also in the web map's settings, which has no folder, Anur updates or Mac voices. */
const SECTIONS: Section[] = [
  { id: "general", label: "General", web: true },
  { id: "appearance", label: "Appearance", web: true },
  { id: "voice", label: "Voice", beta: true, web: true },
  { id: "storage", label: "Storage", web: true },
  // Anur's own tabs and their sign-ins: the Mac app's, never the web map's.
  { id: "browser", label: "Browser", beta: true },
  { id: "agent", label: "Agents", group: "Extend", web: true },
  { id: "core", label: "Core plugins", web: true },
  { id: "community", label: "Plugins", web: true },
];

/** Whether the web map's settings have this section. */
export const isWebSection = (id: SettingsSection): boolean =>
  SECTIONS.some((s) => s.id === id && s.web === true);

/** What the web map puts in its settings that the Mac app draws its own way. */
export type WebSettings = {
  /** Its agents, as Anur Connect found them on this computer. */
  agents: React.ReactNode;
  /** Why voice mode can't be on here yet (no Anur Connect, or an older one); null when it can. */
  voice: string | null;
  /** Updates Anur Connect now, when an older one is why; left out otherwise. */
  updateConnect?: (() => void) | undefined;
};

type MainSettings = {
  commitAnur: boolean | null;
  defaultAgent: AgentId;
  autoApply: boolean;
  shareUsage: boolean;
  name: string;
  openLinksIn: "browser" | "anur";
  agentBrowser: boolean;
  runsAtOnce: number;
};

const NO_ISSUES: readonly string[] = [];

/**
 * Under a tracker plugin that's on (Linear, later Jira or Asana): connect this
 * Mac to it, or sign it out, and where a new issue goes when there are several
 * places. The plugin says what it calls a place: a team, a project.
 */
function TrackerRows({ plugin, name, place }: { plugin: string; name: string; place: string }) {
  const state = useTrackers(NO_ISSUES).trackers.find((t) => t.plugin === plugin);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  if (!state) return null;
  const home = state.home;
  if (!state.ready)
    return (
      <Row
        title={`${name} account`}
        detail={`Anur’s ${name} sign-in isn’t set up in this build.`}
      />
    );
  if (!state.connected)
    return (
      <Row
        title={`${name} account`}
        detail={why ?? `Not connected. ${name}’s sign-in opens in your browser.`}
      >
        <button
          type="button"
          className="settings-button primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setWhy(null);
            void connectTracker(plugin)
              .then(setWhy)
              .finally(() => {
                setBusy(false);
              });
          }}
        >
          {busy ? `Waiting for ${name}…` : `Connect ${name}`}
        </button>
      </Row>
    );
  const names = state.places.map((t) => t.name).join(", ");
  const places = place.charAt(0).toUpperCase() + place.slice(1) + "s";
  return (
    <>
      <Row
        title={`${name} account`}
        detail={
          home && state.places.length === 1
            ? `Connected. This space’s ${place}: ${home.name}.`
            : home
              ? "Connected."
              : `Connected. ${places}: ${names || "none"}.`
        }
      >
        <button
          type="button"
          className="settings-button"
          onClick={() => {
            void disconnectTracker(plugin);
          }}
        >
          Disconnect
        </button>
      </Row>
      {state.places.length > 1 || !home || !state.places.some((t) => t.id === home.id) ? (
        <Row
          title={`This space’s ${place}`}
          detail={
            why ??
            (home && state.linked > 0
              ? `${String(state.linked)} ${state.linked === 1 ? "task here is" : "tasks here are"} linked to ${home.name} issues. They stay linked and keep following them; new issues go to the ${place} you pick.`
              : `New issues from this space go here, for everyone in it.`)
          }
        >
          <select
            className="settings-select"
            aria-label={`This space’s ${name} ${place}`}
            value={home?.id ?? ""}
            onChange={(e) => {
              setWhy(null);
              void anur.call("tracker:set-home", { plugin, place: e.target.value }).then((r) => {
                if (r.error) setWhy(r.error);
              });
            }}
          >
            {home ? null : <option value="">Choose a {place}</option>}
            {home && !state.places.some((t) => t.id === home.id) ? (
              <option value={home.id} disabled>
                {home.name} (you’re not in it)
              </option>
            ) : null}
            {state.places.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.key})
              </option>
            ))}
          </select>
        </Row>
      ) : null}
    </>
  );
}

function Row({
  title,
  detail,
  icon,
  children,
}: {
  title: string;
  detail?: React.ReactNode;
  /** A mark before the title, such as an agent's. */
  icon?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="settings-row">
      {icon ? <span className="settings-row-icon">{icon}</span> : null}
      <div className="settings-row-text">
        <div className="settings-row-title">{title}</div>
        {detail ? <div className="settings-row-detail">{detail}</div> : null}
      </div>
      {children}
    </div>
  );
}

/** Settings → Browser: the sites signed in to in Anur's tabs, and bringing sign-ins in from Chrome. */
function BrowserRows() {
  const [sites, setSites] = useState<{ site: string; at: number }[]>([]);
  const [sheet, setSheet] = useState<"manage" | "bring" | null>(null);
  const [cleared, setCleared] = useState(false);
  const read = () => {
    void anur.call("web:sites", {}).then((r) => {
      setSites(r.sites);
    });
  };
  useEffect(read, []);
  const count = `${String(sites.length)} ${sites.length === 1 ? "site" : "sites"}`;
  return (
    <>
      <Row title="Signed-in sites" detail={`${count}. Your sign-ins stay on this Mac.`}>
        <button
          type="button"
          className="settings-button"
          disabled={!sites.length}
          onClick={() => {
            setSheet("manage");
          }}
        >
          Manage…
        </button>
      </Row>
      <Row
        title="History"
        detail="Pages you opened in Anur's tabs, offered in New URL. Kept on this Mac only."
      >
        <button
          type="button"
          className="settings-button"
          disabled={cleared}
          onClick={() => {
            void anur.call("web:history-clear", {}).then(() => {
              setCleared(true);
            });
          }}
        >
          {cleared ? "Cleared" : "Clear history"}
        </button>
      </Row>
      <Row title="Bring in sign-ins" detail="Sign in to sites you pick, from Chrome.">
        <button
          type="button"
          className="settings-button"
          onClick={() => {
            setSheet("bring");
          }}
        >
          Bring in…
        </button>
      </Row>
      {sheet === "manage" ? (
        <ManageSites
          sites={sites}
          onSites={setSites}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : sheet === "bring" ? (
        <BringIn
          onClose={() => {
            setSheet(null);
            read();
          }}
        />
      ) : null}
    </>
  );
}

/** A list of sites to tick, with a search above it and Select all. */
function SiteChecklist({
  sites,
  picked,
  onPicked,
  note,
}: {
  sites: readonly string[];
  picked: ReadonlySet<string>;
  onPicked: (next: Set<string>) => void;
  note?: (site: string) => string;
}) {
  const [q, setQ] = useState("");
  const shown = sites.filter((s) => s.includes(q.trim().toLowerCase()));
  const all = shown.length > 0 && shown.every((s) => picked.has(s));
  return (
    <>
      <input
        className="settings-input site-search"
        aria-label="Search sites"
        placeholder={`Search ${String(sites.length)} sites`}
        value={q}
        onChange={(e) => {
          setQ(e.currentTarget.value);
        }}
      />
      <label className="site-pick site-pick-all">
        <input
          type="checkbox"
          checked={all}
          onChange={() => {
            const next = new Set(picked);
            for (const s of shown) {
              if (all) next.delete(s);
              else next.add(s);
            }
            onPicked(next);
          }}
        />
        Select all
      </label>
      <div className="site-picks">
        {shown.map((s) => (
          <label key={s} className="site-pick">
            <input
              type="checkbox"
              checked={picked.has(s)}
              onChange={() => {
                const next = new Set(picked);
                if (next.has(s)) next.delete(s);
                else next.add(s);
                onPicked(next);
              }}
            />
            <span className="site-pick-name">{s}</span>
            {note ? <span className="site-pick-note">{note(s)}</span> : null}
          </label>
        ))}
      </div>
    </>
  );
}

/** When a site was last opened, in whole units. */
function whenOpened(at: number, now = Date.now()) {
  const days = Math.floor((now - at) / 86_400_000);
  if (days < 1) return "Today";
  if (days < 2) return "Yesterday";
  if (days < 7) return `${String(days)} days ago`;
  if (days < 14) return "Last week";
  return `${String(Math.floor(days / 7))} weeks ago`;
}

function ManageSites({
  sites,
  onSites,
  onClose,
}: {
  sites: { site: string; at: number }[];
  onSites: (s: { site: string; at: number }[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const at = new Map(sites.map((s) => [s.site, s.at]));
  const signOut = async () => {
    let left = sites;
    for (const site of picked) left = (await anur.call("web:sign-out", { site })).sites;
    setPicked(new Set());
    onSites(left);
    if (!left.length) onClose();
  };
  return (
    <div className="site-sheet" role="dialog" aria-label="Signed-in sites">
      <div className="site-sheet-body">
        <h3>Signed-in sites</h3>
        <SiteChecklist
          sites={sites.map((s) => s.site)}
          picked={picked}
          onPicked={setPicked}
          note={(s) => whenOpened(at.get(s) ?? 0)}
        />
      </div>
      <div className="site-sheet-foot">
        <span />
        <button type="button" className="settings-link" onClick={onClose}>
          Done
        </button>
        <button
          type="button"
          className="settings-button"
          disabled={!picked.size}
          onClick={() => {
            void signOut();
          }}
        >
          Sign out of {String(picked.size)}
        </button>
      </div>
    </div>
  );
}

function BringIn({ onClose }: { onClose: () => void }) {
  const [profiles, setProfiles] = useState<{ dir: string; name: string }[] | null>(null);
  const [access, setAccess] = useState<"ok" | "blocked" | "missing" | null>(null);
  /** The picker closed without Chrome's folder: said once, under the ask. */
  const [notOpened, setNotOpened] = useState(false);
  const [profile, setProfile] = useState("");
  const [sites, setSites] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [state, setState] = useState<string>("idle");
  const show = (r: {
    access: "ok" | "blocked" | "missing";
    profiles: { dir: string; name: string }[];
  }) => {
    setAccess(r.access);
    setProfiles(r.profiles);
    setProfile(r.profiles[0]?.dir ?? "");
  };
  useEffect(() => {
    void anur.call("web:chrome-profiles", {}).then(show);
  }, []);
  /** The Mac's file picker, in Chrome's folder: opening it there lets Anur read it. */
  const openChrome = () => {
    void anur.call("web:chrome-folder", {}).then((r) => {
      setNotOpened(r.access === "blocked");
      show(r);
    });
  };
  useEffect(() => {
    if (!profile) return;
    setSites(null);
    setPicked(new Set());
    void anur.call("web:chrome-sites", { profile }).then((r) => {
      setSites(r.sites);
    });
  }, [profile]);
  const bring = () => {
    setState("asking");
    void anur.call("web:bring-in", { profile, sites: [...picked] }).then((r) => {
      if (r.kind === "done") onClose();
      else setState(r.kind === "denied" ? "denied" : r.reason);
    });
  };
  return (
    <div className="site-sheet" role="dialog" aria-label="Bring in sign-ins">
      <div className="site-sheet-body">
        <h3>Bring in sign-ins</h3>
        {access === "missing" ? (
          <p className="settings-row-detail">Chrome isn't on this Mac.</p>
        ) : access === "blocked" ? (
          <p className="settings-row-detail">
            {notOpened
              ? "Chrome's folder wasn't opened, so Anur still can't read it."
              : "macOS lets Anur read Chrome's sign-ins only after you open Chrome's folder. Choose Continue, then Open."}
          </p>
        ) : access === "ok" && profiles && !profiles.length ? (
          <p className="settings-row-detail">Chrome has no sign-ins to bring in.</p>
        ) : access === "ok" ? (
          <>
            <select
              className="settings-select site-profile"
              aria-label="Chrome profile"
              value={profile}
              onChange={(e) => {
                setProfile(e.currentTarget.value);
              }}
            >
              {(profiles ?? []).map((p) => (
                <option key={p.dir} value={p.dir}>
                  Chrome · {p.name}
                </option>
              ))}
            </select>
            {sites ? (
              <SiteChecklist
                sites={sites}
                picked={picked}
                onPicked={setPicked}
                note={(s) => (s === "google.com" ? "May not stay signed in" : "")}
              />
            ) : null}
          </>
        ) : null}
      </div>
      <div className="site-sheet-foot">
        <span className="settings-row-detail">
          {access !== "ok"
            ? ""
            : state === "denied"
              ? "macOS didn't allow it, so nothing was brought in."
              : state !== "idle" && state !== "asking"
                ? state
                : "macOS will ask for your password so Anur can read Chrome's sign-ins."}
        </span>
        <button type="button" className="settings-link" onClick={onClose}>
          Cancel
        </button>
        {access === "blocked" ? (
          <button type="button" className="settings-button primary" onClick={openChrome}>
            Continue
          </button>
        ) : (
          <button
            type="button"
            className="settings-button primary"
            disabled={access !== "ok" || !picked.size || state === "asking"}
            onClick={bring}
          >
            {state === "denied" ? "Try again" : `Bring in ${String(picked.size)}`}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Every agent Anur can run, each on its own switch: on puts Anur's skill,
 * tools and hooks into it, off takes them back out. One that can't run here
 * says the one thing to do, and its switch waits until it can.
 */
/**
 * An agent's skills under its row (mock: AnurObsidian `engineering/mocks/Mock - Slash List and
 * Agent Skills.html`): each with what it does and where it's from, and a bin on the person's own.
 */
function SkillRows({
  agent,
  skills,
  onRemoved,
}: {
  agent: AgentRow;
  skills: readonly AgentSkill[];
  onRemoved: () => Promise<void>;
}) {
  /** The skill whose bin was pressed, asked about in its row. */
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async (name: string) => {
    setBusy(true);
    setError(null);
    const r = await anur
      .call("agent:skill-remove", { agent: agent.id, name })
      .catch(() => ({ error: "It couldn't be removed." }));
    setError(r.error);
    await onRemoved();
    setAsking(null);
    setBusy(false);
  };
  return (
    <div className="agent-skills">
      <ul aria-label={`${agent.name}'s skills`}>
        {skills.map((s) =>
          asking === s.name ? (
            <li key={s.name} className="agent-skill asking">
              <span className="agent-skill-ask">
                {s.remove === "link"
                  ? `Remove the link to ${s.name}? Its folder stays.`
                  : `Move ${s.name} to the Trash? ${agent.name} loses it everywhere.`}
              </span>
              <button
                type="button"
                className="settings-button"
                disabled={busy}
                onClick={() => {
                  setAsking(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="settings-button primary"
                disabled={busy}
                onClick={() => void remove(s.name)}
              >
                {s.remove === "link" ? "Remove" : "Move to Trash"}
              </button>
            </li>
          ) : (
            <li key={s.name} className="agent-skill">
              <span className="agent-skill-name truncate" title={s.name}>
                {s.name}
              </span>
              <span className="agent-skill-says truncate" title={s.description ?? undefined}>
                {s.description}
              </span>
              <span className="agent-skill-from">{s.from}</span>
              {s.remove ? (
                <button
                  type="button"
                  className="agent-skill-bin"
                  aria-label={`Delete ${s.name}`}
                  onClick={() => {
                    setError(null);
                    setAsking(s.name);
                  }}
                >
                  <TrashIcon />
                </button>
              ) : (
                <span className="agent-skill-bin" aria-hidden="true" />
              )}
            </li>
          ),
        )}
      </ul>
      {error ? <p className="settings-error">{error}</p> : null}
    </div>
  );
}

function AgentRows({
  defaultAgent,
  onDefault,
}: {
  defaultAgent: AgentId | null;
  onDefault: (id: AgentId) => void;
}) {
  const [rows, setRows] = useState<AgentRow[] | null>(null);
  const [busy, setBusy] = useState<AgentId | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      void anur.call("agents:list", {}).then((r) => {
        setRows(r.agents);
      });
    };
    read();
    // Installed meanwhile, in a terminal or a browser: seen on coming back.
    window.addEventListener("focus", read);
    const off = anur.on("agents:changed", read);
    return () => {
      window.removeEventListener("focus", read);
      off();
    };
  }, []);
  const on = (rows ?? []).filter((r) => r.on);
  /** Each agent's skills, for those that are on: reading them starts the agent, so one that's off shows none. */
  const [skills, setSkills] = useState<Partial<Record<AgentId, AgentSkill[]>>>({});
  const [openSkills, setOpenSkills] = useState<AgentId | null>(null);
  const readSkills = useCallback(async (agent: AgentId) => {
    const r = await anur.call("agent:skills", { agent }).catch(() => null);
    if (r) setSkills((was) => ({ ...was, [agent]: r.skills }));
  }, []);
  const onIds = on.map((r) => r.id).join(" ");
  useEffect(() => {
    for (const r of on) void readSkills(r.id);
  }, [onIds, readSkills]);
  const skillsOf = (r: AgentRow) => (r.on ? (skills[r.id] ?? []) : []);
  return (
    <>
      {(rows ?? []).map((r) => (
        <Fragment key={r.id}>
          <Row
            title={r.name}
            icon={<AgentMark agent={r.id} />}
            detail={
              r.soon
                ? "Coming soon"
                : !r.ready && r.install
                  ? "Not connected"
                  : (r.fix ??
                    (skillsOf(r).length > 0 ? (
                      <>
                        {r.version ? `Version ${r.version} · ` : null}
                        <button
                          type="button"
                          className="agent-skills-open"
                          aria-expanded={openSkills === r.id}
                          onClick={() => {
                            setOpenSkills((now) => (now === r.id ? null : r.id));
                          }}
                        >
                          {skillsOf(r).length === 1
                            ? "1 skill"
                            : `${String(skillsOf(r).length)} skills`}
                          <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                            <path
                              d="M3 1.5 6.5 5 3 8.5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </button>
                      </>
                    ) : r.version ? (
                      `Version ${r.version}`
                    ) : undefined))
            }
          >
            {!r.ready && r.install ? (
              // Not on this computer: Connect stands where its switch will be, and walks the steps.
              <button type="button" className="settings-button" onClick={openConnect}>
                Connect
              </button>
            ) : !r.ready && !r.on ? null : (
              <Switch
                on={r.on}
                label={r.name}
                disabled={busy !== null || (!r.on && !r.ready)}
                onChange={(next) => {
                  setBusy(r.id);
                  setError(null);
                  void anur.call("agents:set", { id: r.id, on: next }).then((res) => {
                    setRows(res.agents);
                    setError(res.error);
                    setBusy(null);
                    window.dispatchEvent(new CustomEvent("anur:settings-changed"));
                  });
                }}
              />
            )}
          </Row>
          {openSkills === r.id && skillsOf(r).length > 0 ? (
            <SkillRows agent={r} skills={skillsOf(r)} onRemoved={() => readSkills(r.id)} />
          ) : null}
        </Fragment>
      ))}
      {error ? <p className="settings-error">{error}</p> : null}
      {on.length > 1 ? (
        <Row title="Default agent">
          <select
            className="settings-select"
            aria-label="Default agent"
            value={defaultAgent ?? on[0]?.id}
            onChange={(e) => {
              const next = on.find((r) => r.id === e.target.value);
              if (next) onDefault(next.id);
            }}
          >
            {on.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Row>
      ) : null}
    </>
  );
}

/** Where updates stand, with Check now, Download or Restart; updates are always automatic. */
function UpdateRows() {
  const [s, setS] = useState<{ state: UpdateState; version: string } | null>(null);
  useEffect(() => {
    void anur.call("update:status", {}).then(setS);
    return anur.on("app:update-state", (state) => {
      setS((old) => (old ? { ...old, state } : old));
    });
  }, []);
  if (!s) return null;
  const { state, version } = s;
  const at = (iso: string) =>
    new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const detail =
    state.kind === "off"
      ? "Anur Dev doesn't update itself. The Anur you install from the download link does."
      : state.kind === "idle"
        ? `Anur ${version} is up to date.${state.checkedAt ? ` Checked at ${at(state.checkedAt)}.` : ""}`
        : state.kind === "checking"
          ? "Checking for a new version…"
          : state.kind === "available"
            ? `Anur ${state.version} is available. You're on ${version}.`
            : state.kind === "downloading"
              ? `Downloading Anur ${state.version}… ${String(state.percent)}%`
              : state.kind === "confirming"
                ? "Checking for a newer version before restarting…"
                : state.kind === "setting-up"
                  ? `Setting up Anur ${state.version}…`
                  : state.kind === "restarting"
                    ? `Restarting into Anur ${state.version}…`
                    : state.kind === "ready"
                      ? `Anur ${state.version} is ready. Restart to use it, or it installs when you quit.`
                      : `Couldn't check for updates: ${state.reason}.`;
  const action =
    state.kind === "idle" || state.kind === "error"
      ? { label: "Check now", run: () => void anur.call("update:check", {}) }
      : state.kind === "available"
        ? { label: "Download", run: () => void anur.call("update:download", {}) }
        : state.kind === "ready"
          ? { label: "Restart", run: () => void anur.call("update:restart", {}) }
          : null;
  return (
    <Row title="Updates" detail={detail}>
      {action ? (
        <button type="button" className="settings-button" onClick={action.run}>
          {action.label}
        </button>
      ) : null}
    </Row>
  );
}

/** Live sessions and the agents' memory, with the limit past which idle ones close (13.3, 13.4). */
function SessionsRow() {
  const [s, setS] = useState<{ live: number; limit: number; memoryMb: number | null } | null>(null);
  useEffect(() => {
    const load = () => void anur.call("agent:sessions", {}).then(setS);
    load();
    const every = setInterval(load, 5000);
    return () => {
      clearInterval(every);
    };
  }, []);
  const memory =
    s?.memoryMb == null
      ? ""
      : s.memoryMb >= 1024
        ? `, using ${(s.memoryMb / 1024).toFixed(1)} GB`
        : `, using ${String(s.memoryMb)} MB`;
  return (
    <Row
      title="Live sessions"
      detail={
        s
          ? `${s.live === 0 ? "None live now" : `${String(s.live)} live now${memory}`}. Past the limit, sessions idle for a few minutes close; each reopens where it left off when its chat is next used.`
          : "Checking…"
      }
    >
      <select
        className="settings-select"
        aria-label="Live session limit"
        value={s?.limit ?? 8}
        disabled={!s}
        onChange={(e) => {
          void anur.call("agent:set-session-limit", { limit: Number(e.target.value) }).then(setS);
        }}
      >
        {[2, 4, 6, 8, 12, 16, 20].map((n) => (
          <option key={n} value={n}>
            {`Up to ${String(n)}`}
          </option>
        ))}
      </select>
    </Row>
  );
}

/** Which app opens .md files from Finder, with a button to make it Anur. */
function OpenerRow() {
  const [s, setS] = useState<{ can: boolean; isAnur: boolean; current: string | null } | null>(
    null,
  );
  const [failed, setFailed] = useState(false);
  const load = () => {
    void anur.call("opener:status", {}).then(setS);
  };
  useEffect(load, []);
  return (
    <Row
      title="Open Markdown files with Anur"
      detail={
        failed
          ? "macOS didn't allow the change."
          : !s
            ? "Checking…"
            : !s.can
              ? "Only the installed Anur app can open .md files from Finder."
              : s.isAnur
                ? "Anur opens .md files from Finder, in the folder they belong to."
                : `${s.current ?? "No app"} opens .md files from Finder now.`
      }
    >
      {s?.can && !s.isAnur ? (
        <button
          type="button"
          className="settings-button"
          onClick={() => {
            setFailed(false);
            void anur.call("opener:act", { action: "make" }).then((r) => {
              if (!r.ok) setFailed(true);
              load();
            });
          }}
        >
          Use Anur
        </button>
      ) : null}
    </Row>
  );
}

const sizeOf = (bytes: number) =>
  bytes < 1024
    ? `${String(bytes)} B`
    : bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(0)} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

type Storage = {
  kinds: { kind: string; bytes: number; files: number }[];
  cleanable: { count: number; bytes: number };
  blockedBy: { openedAt: string | null }[];
  attachments: { path: string; bytes: number }[];
};

/** Storage (11.5, 11.6): what `.anur/` holds, Clean up, and attachments nothing uses. */
function StoragePane({ folder }: { folder: FolderState | null }) {
  const [s, setS] = useState<Storage | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    setS(null);
  }, [folder?.path]);
  // A refresh keeps what's shown until the new reading arrives, so the pane doesn't blink.
  useEffect(() => {
    void anur.call("storage:read", {}).then(setS);
  }, [folder?.path, n]);
  const drop = (paths: string[]) => {
    setS((x) => x && { ...x, attachments: x.attachments.filter((a) => !paths.includes(a.path)) });
  };
  if (folder?.mode !== "writable")
    return <Row title="Storage" detail="Open a folder Anur can write to." />;
  if (!s) return <p className="settings-row-detail">Reading .anur/…</p>;
  const total = s.kinds.reduce((t, k) => t + k.bytes, 0);
  const since = s.blockedBy
    .map((b) => (b.openedAt ? new Date(b.openedAt).toLocaleDateString() : null))
    .filter((x) => x !== null);
  return (
    <>
      <Row
        title="What .anur/ holds"
        detail={`${sizeOf(total)} of chats, history and what chats read, kept beside your files.`}
      />
      <table className="settings-storage">
        <tbody>
          {s.kinds.map((k) => (
            <tr key={k.kind}>
              <td>{k.kind.charAt(0).toUpperCase() + k.kind.slice(1)}</td>
              <td>{sizeOf(k.bytes)}</td>
              <td className="quiet">
                {String(k.files)} {k.files === 1 ? "file" : "files"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Row
        title="Clean up"
        detail={
          s.blockedBy.length > 0
            ? `Another device has this folder open, or didn't quit cleanly${since.length ? ` (opened ${since.join(", ")})` : ""}. Quit Anur there first, so nothing it is still writing goes.`
            : s.cleanable.count === 0
              ? "Nothing to clean: every snapshot is in use or newer than 30 days."
              : `${String(s.cleanable.count)} ${s.cleanable.count === 1 ? "snapshot" : "snapshots"} nothing points to, unused for 30 days: ${sizeOf(s.cleanable.bytes)}.`
        }
      >
        <button
          type="button"
          className="settings-button"
          disabled={s.blockedBy.length > 0 || s.cleanable.count === 0}
          onClick={() => {
            void anur.call("storage:clean", {}).then((r) => {
              setNote(
                r.kind === "ok"
                  ? `Removed ${String(r.removed)} ${r.removed === 1 ? "snapshot" : "snapshots"}.`
                  : r.reason,
              );
              setN((x) => x + 1);
            });
          }}
        >
          Clean up
        </button>
      </Row>
      {note ? <p className="settings-row-detail">{note}</p> : null}
      <Row
        title="Unused attachments"
        detail={
          s.attachments.length === 0
            ? "None: every image and attached file is linked or used."
            : "Images and attached files no doc links and no chat uses. Each goes to the Trash only when you say."
        }
      >
        {s.attachments.length > 1 ? (
          <button
            type="button"
            className="settings-button"
            onClick={() => {
              const all = s.attachments.map((a) => a.path);
              drop(all);
              void Promise.all(all.map((p) => anur.call("attachment:trash", { path: p }))).then(
                () => {
                  setN((x) => x + 1);
                },
              );
            }}
          >
            Move all to Trash
          </button>
        ) : null}
      </Row>
      {s.attachments.length > 0 ? (
        <ul className="settings-attachments">
          {s.attachments.map((a) => (
            <Attachment
              key={a.path}
              path={a.path}
              bytes={a.bytes}
              onTrash={() => {
                drop([a.path]);
                void anur.call("attachment:trash", { path: a.path }).then(() => {
                  setN((x) => x + 1);
                });
              }}
            />
          ))}
        </ul>
      ) : null}
    </>
  );
}

const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

/** One unused attachment: an image shows below its row on the eye, so Settings stays open. */
function Attachment({
  path,
  bytes,
  onTrash,
}: {
  path: string;
  bytes: number;
  onTrash: () => void;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const image = IMAGE.test(path);
  const toggle = () => {
    setOpen((o) => !o);
    if (shown === null)
      void anur.call("image:read", { target: path, from: path }).then((r) => {
        setShown(r.kind === "image" ? r.dataUrl : "");
      });
  };
  return (
    <li>
      <div className="settings-attachment-row">
        {image ? (
          <button type="button" className="settings-attachment-path" onClick={toggle}>
            {path}
          </button>
        ) : (
          <span className="settings-attachment-path">{path}</span>
        )}
        <span className="quiet">{sizeOf(bytes)}</span>
        {image ? (
          <button
            type="button"
            className="icon-button"
            aria-label={open ? `Hide ${path}` : `Show ${path}`}
            aria-pressed={open}
            title={open ? "Hide" : "Show"}
            onClick={toggle}
          >
            <EyeIcon />
          </button>
        ) : null}
        <button
          type="button"
          className="icon-button"
          aria-label={`Move ${path} to Trash`}
          title="Move to Trash"
          onClick={onTrash}
        >
          <TrashIcon />
        </button>
      </div>
      {open && shown !== null ? (
        shown ? (
          <img className="settings-attachment-peek" src={shown} alt={path} draggable={false} />
        ) : (
          <p className="settings-row-detail">Anur couldn't read this image.</p>
        )
      ) : null}
    </li>
  );
}

type MarketData = Awaited<ReturnType<typeof anur.call<"market:list">>>;
type MarketPlugin = MarketData["installed"][number];

type Platform = MarketData["platform"];
const PLACE: Record<Platform, string> = { mac: "Mac", windows: "Windows", web: "web" };

/**
 * Where a plugin runs, said where it isn't made for (Mock - Plugin Platforms):
 * "Only in the Mac app", "Only on the web". Null where it runs.
 */
function onlyLine(p: MarketPlugin, here: Platform | undefined): string | null {
  const ps = p.platforms;
  if (!ps || !here || ps.includes(here)) return null;
  const apps = ps.filter((x) => x !== "web").map((x) => PLACE[x]);
  const inApps = apps.length ? `in the ${apps.join(" and ")} app${apps.length > 1 ? "s" : ""}` : "";
  return `Only ${[inApps, ps.includes("web") ? "on the web" : ""].filter(Boolean).join(" and ")}`;
}

function OnlyLine({ text }: { text: string }) {
  return (
    <span className="plugin-only">
      <svg
        viewBox="0 0 14 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        aria-hidden="true"
      >
        <rect x="2.5" y="3" width="9" height="6" rx="1" />
        <path d="M1 11h12" />
      </svg>
      {text}
    </span>
  );
}

/** What a plugin is, as its card's tag and Browse's filters say it. */
function pluginKind(p: MarketPlugin): string | null {
  if (p.panel) return "Panel";
  if (p.tracker) return "Tracker";
  if (p.openFrom) return "Sync";
  return null;
}

/** A plugin's actions: Settings (opens its card) and Uninstall, which asks first. */
function PluginMenu({
  p,
  onOpen,
  onUninstalled,
  onNote,
}: {
  p: MarketPlugin;
  onOpen: (() => void) | null;
  onUninstalled: () => void;
  onNote: (note: string | null) => void;
}) {
  // In sight rather than under ⋯: a plugin has only these two (Harshit, 2026-12-20).
  return (
    <span className="plugin-actions">
      {onOpen ? (
        <button type="button" className="plugin-action" onClick={onOpen}>
          Settings
        </button>
      ) : null}
      <button
        type="button"
        className="plugin-action danger"
        onClick={() => {
          if (!window.confirm(`Uninstall ${p.name}? Its settings for every folder go too.`)) return;
          onNote(null);
          void anur.call("market:uninstall", { id: p.id }).then((r) => {
            if (r.error) onNote(r.error);
            onUninstalled();
          });
        }}
      >
        Uninstall
      </button>
    </span>
  );
}

/** Its switch for this folder, on its card and its opened card. */
function PluginSwitch({
  p,
  on,
  folder,
  away,
  onChanged,
  onNote,
}: {
  p: MarketPlugin;
  on: boolean;
  folder: FolderState | null;
  /** Not made for here: drawn off and can't be switched, whatever the folder says. */
  away?: boolean;
  onChanged: () => void;
  onNote: (note: string | null) => void;
}) {
  return (
    <Switch
      on={on && !away}
      label={`${p.name} for this folder`}
      disabled={!folder || away === true}
      onChange={(next) => {
        onNote(null);
        void anur.call("market:set", { id: p.id, on: next }).then((r) => {
          if (r.error) onNote(r.error);
          onChanged();
        });
      }}
    />
  );
}

/**
 * Plugins (Mock - Plugin Cards): a card each, three across, for those installed
 * (switched on per folder) and the feed's, to Install, which turns one on at
 * once. A card opens to the whole plugin: its settings, or Install.
 */
function Market({ folder }: { folder: FolderState | null }) {
  const [tab, setTab] = useState<"installed" | "browse">("installed");
  const [opened, setOpened] = useState<string | null>(null);
  const [data, setData] = useState<MarketData | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [n, setN] = useState(0);
  // Why the list couldn't be read, such as no Anur Connect on the web.
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    // Read fresh each time it opens, so an update shows now, not at the next six-hourly check.
    anur
      .call("market:list", { fresh: true })
      .then((d) => {
        setData(d);
        setFailed(null);
      })
      .catch((e: unknown) => {
        setFailed(e instanceof Error ? e.message : String(e));
      });
  }, [folder?.path, n, tab]);
  const reload = () => {
    setN((x) => x + 1);
  };
  const installedIds = new Set((data?.installed ?? []).map((p) => p.id));
  const [updating, setUpdating] = useState<string | null>(null);
  const update = (p: MarketPlugin) => {
    setUpdating(p.id);
    setNote(null);
    void anur
      .call("market:update", { id: p.id })
      .then((r) => {
        if (r.error) setNote(r.error);
        reload();
      })
      .finally(() => {
        setUpdating(null);
      });
  };
  const updateButton = (p: MarketPlugin) =>
    !p.newer ? null : updating === p.id ? (
      <span className="plugin-updating">Updating…</span>
    ) : (
      <button
        type="button"
        className="settings-button primary plugin-update"
        disabled={updating !== null}
        onClick={() => {
          update(p);
        }}
      >
        Update
      </button>
    );
  const install = (p: MarketPlugin) => {
    setBusy(p.id);
    setNote(null);
    void anur
      .call("market:install", { id: p.id })
      .then((r) => {
        if (r.error) setNote(r.error);
        else {
          setTab("installed");
          setOpened(null);
        }
        reload();
      })
      .finally(() => {
        setBusy(null);
      });
  };
  const installButton = (p: MarketPlugin) =>
    installedIds.has(p.id) ? (
      <span className="plugin-installed">✓ Installed</span>
    ) : (
      <button
        type="button"
        className="settings-button primary"
        disabled={busy !== null}
        onClick={() => {
          install(p);
        }}
      >
        {busy === p.id ? "Installing…" : "Install"}
      </button>
    );
  const noteLine = note ? <p className="settings-row-detail">{note}</p> : null;
  const only = (p: MarketPlugin) => onlyLine(p, data?.platform);

  const list = tab === "installed" ? (data?.installed ?? []) : (data?.feed ?? []);
  const open = opened ? list.find((p) => p.id === opened) : undefined;
  if (open) {
    const back = (
      <button
        type="button"
        className="plugin-back"
        onClick={() => {
          setOpened(null);
        }}
      >
        ‹ {tab === "installed" ? "Plugins" : "Browse"}
      </button>
    );
    return tab === "installed" ? (
      <>
        {back}
        <InstalledPlugin
          plugin={open}
          folder={folder}
          on={data?.on.includes(open.id) ?? false}
          only={only(open)}
          update={only(open) ? null : updateButton(open)}
          onChanged={reload}
          onUninstalled={() => {
            setOpened(null);
            reload();
          }}
          onNote={setNote}
        />
        {noteLine}
      </>
    ) : (
      <>
        {back}
        <div className={only(open) ? "plugin-page-head away" : "plugin-page-head"}>
          <PluginIcon name={open.icon} large />
          <div className="plugin-page-title">
            <div className="plugin-page-name">
              {open.name}
              {open.verified ? <VerifiedTick /> : null}
            </div>
            <div className="plugin-page-meta">v{open.version}</div>
          </div>
          {only(open) ? <OnlyLine text={only(open) ?? ""} /> : installButton(open)}
        </div>
        <p className="plugin-page-what">{open.what}</p>
        {noteLine}
      </>
    );
  }

  const q = query.trim().toLowerCase();
  const kinds = [...new Set((data?.feed ?? []).map(pluginKind).filter((k) => k !== null))];
  const shown = list.filter(
    (p) =>
      (!q || p.name.toLowerCase().includes(q) || p.what.toLowerCase().includes(q)) &&
      (tab === "installed" || !kind || pluginKind(p) === kind),
  );
  const openCard = (p: MarketPlugin) => ({
    role: "button",
    tabIndex: 0,
    onClick: () => {
      setOpened(p.id);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        setOpened(p.id);
      }
    },
  });
  // The card's own controls act, and don't open it.
  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };
  return (
    <>
      <div className="market-top">
        <div className="market-tabs" role="tablist">
          {(["installed", "browse"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "on" : ""}
              onClick={() => {
                setTab(t);
              }}
            >
              {t === "installed" ? "Installed" : "Browse"}
            </button>
          ))}
        </div>
        <input
          autoComplete="off"
          className="settings-input market-search"
          placeholder={tab === "installed" ? "Search installed…" : "Search plugins…"}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
        />
      </div>
      {tab === "browse" && kinds.length > 1 ? (
        <div className="market-kinds">
          {[null, ...kinds].map((k) => (
            <button
              key={k ?? "all"}
              type="button"
              className={kind === k ? "on" : ""}
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
              }}
            >
              {k ?? "All"}
            </button>
          ))}
        </div>
      ) : null}
      {tab === "browse" && data?.error ? <p className="settings-row-detail">{data.error}</p> : null}
      <div className="plugin-grid">
        {shown.map((p) => {
          const on = data?.on.includes(p.id) ?? false;
          const away = only(p);
          return tab === "installed" ? (
            <div
              key={p.id}
              className={away ? "plugin-card away" : on ? "plugin-card" : "plugin-card off"}
              {...openCard(p)}
            >
              <div className="plugin-card-head">
                <PluginIcon name={p.icon} />
                <div>
                  <div className="plugin-card-name">
                    {p.name}
                    {p.verified ? <VerifiedTick /> : null}
                  </div>
                  {/* The switch says on or off; only what it can't say is written. */}
                  {away || !folder ? (
                    <div className="plugin-card-meta">
                      {away ? <OnlyLine text={away} /> : "Open a folder to switch it on"}
                    </div>
                  ) : null}
                </div>
                {/* Top right, as a setting's switch sits at the end of its row. */}
                <span className="plugin-card-switch" onClick={stop} onKeyDown={stop}>
                  <PluginSwitch
                    p={p}
                    on={on}
                    folder={folder}
                    away={away !== null}
                    onChanged={reload}
                    onNote={setNote}
                  />
                </span>
              </div>
              <div className="plugin-card-what">{p.what}</div>
              <div className="plugin-card-foot" onClick={stop} onKeyDown={stop}>
                <PluginMenu
                  p={p}
                  onOpen={() => {
                    setOpened(p.id);
                  }}
                  onUninstalled={reload}
                  onNote={setNote}
                />
                <span className="plugin-spacer" />
                {away ? null : updateButton(p)}
              </div>
            </div>
          ) : (
            <div key={p.id} className={away ? "plugin-card away" : "plugin-card"} {...openCard(p)}>
              <div className="plugin-card-head">
                <PluginIcon name={p.icon} />
                <div>
                  <div className="plugin-card-name">
                    {p.name}
                    {p.verified ? <VerifiedTick /> : null}
                  </div>
                </div>
              </div>
              <div className="plugin-card-what">{p.what}</div>
              <div className="plugin-card-foot" onClick={stop} onKeyDown={stop}>
                <span className="plugin-spacer" />
                {away ? <OnlyLine text={away} /> : installButton(p)}
              </div>
            </div>
          );
        })}
      </div>
      {!data ? (
        <div className="settings-empty">
          {failed ? `Couldn't read the plugins: ${failed}` : "Loading plugins…"}
        </div>
      ) : null}
      {data && shown.length === 0 && !(tab === "browse" && data.error) ? (
        <div className="settings-empty">
          {q || kind
            ? "No plugins match."
            : tab === "installed"
              ? "No plugins installed yet."
              : "No plugins yet."}
        </div>
      ) : null}
      {noteLine}
    </>
  );
}

/** An installed plugin opened from its card: what it is and does, then its settings for this folder. */
function InstalledPlugin({
  plugin: p,
  folder,
  on: onHere,
  only,
  update,
  onChanged,
  onUninstalled,
  onNote,
}: {
  plugin: MarketPlugin;
  folder: FolderState | null;
  on: boolean;
  /** Where it runs, when it isn't made for here: then it has nothing to set here. */
  only: string | null;
  /** Its Update button, when the feed has a newer version for here. */
  update: React.ReactNode;
  onChanged: () => void;
  onUninstalled: () => void;
  onNote: (note: string | null) => void;
}) {
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [onMac, setOnMac] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const on = onHere && only === null;
  useEffect(() => {
    if (on)
      void anur.call("plugin:settings", { id: p.id }).then((r) => {
        setValues(r.values);
        setOnMac(r.onMac);
      });
  }, [on, p.id, folder?.path]);
  const set = (key: string, value: string | boolean) => {
    setValues((v) => ({ ...v, [key]: value }));
    void anur.call("plugin:set-setting", { id: p.id, key, value });
  };
  // Nothing to set here for a plugin set wholly in its own panel, with settings that are the person's own.
  const hasSettings = p.settings.length > 0 || p.actions.length > 0 || !p.personal;
  return (
    <>
      <div className={only ? "plugin-page-head away" : "plugin-page-head"}>
        <PluginIcon name={p.icon} large />
        <div className="plugin-page-title">
          <div className="plugin-page-name">
            {p.name}
            {p.verified ? <VerifiedTick /> : null}
          </div>
          <div className="plugin-page-meta">
            v{p.version} · {p.newer ? `${p.newer} is out` : "updates itself"}
          </div>
        </div>
        {update}
        {only ? (
          <OnlyLine text={only} />
        ) : (
          <span className="plugin-page-on">
            {!folder
              ? "Open a folder to switch it on"
              : on
                ? "On in this folder"
                : "Off in this folder"}
          </span>
        )}
        <PluginSwitch
          p={p}
          on={on}
          folder={folder}
          away={only !== null}
          onChanged={onChanged}
          onNote={onNote}
        />
        <PluginMenu p={p} onOpen={null} onUninstalled={onUninstalled} onNote={onNote} />
      </div>
      <p className="plugin-page-what">{p.what}</p>
      {on && p.tracker ? (
        <TrackerRows plugin={p.id} name={p.tracker.name} place={p.tracker.place} />
      ) : null}
      {on && hasSettings ? (
        <>
          <div className="plugin-page-section">Settings</div>
          {p.settings.map((x) =>
            x.type === "toggle" ? (
              <Row key={x.key} title={x.label} detail={x.detail ?? ""}>
                <Switch
                  on={values[x.key] === true}
                  label={x.label}
                  onChange={(v) => {
                    set(x.key, v);
                  }}
                />
              </Row>
            ) : x.type === "choice" ? (
              <Row key={x.key} title={x.label} detail={x.detail ?? ""}>
                <select
                  className="settings-select"
                  value={String(values[x.key] ?? "")}
                  onChange={(e) => {
                    set(x.key, e.target.value);
                  }}
                >
                  {(x.choices ?? []).map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Row>
            ) : (
              <Row key={x.key} title={x.label} detail={x.detail ?? ""}>
                <input
                  autoComplete="off"
                  className="settings-input"
                  value={String(values[x.key] ?? "")}
                  onChange={(e) => {
                    setValues((v) => ({ ...v, [x.key]: e.target.value }));
                  }}
                  onBlur={(e) => {
                    set(x.key, e.target.value);
                  }}
                />
              </Row>
            ),
          )}
          {p.personal ? null : (
            <Row
              title="Keep these settings on this Mac"
              detail={`Off, they go with the folder in .anur/plugins/${p.id}.json, so teammates get them too.`}
            >
              <Switch
                on={onMac}
                label="Keep these settings on this Mac"
                onChange={(v) => {
                  setOnMac(v);
                  void anur.call("plugin:keep-on-mac", { id: p.id, onMac: v });
                }}
              />
            </Row>
          )}
          {p.actions.length ? (
            <div className="market-plugin-actions">
              {p.actions.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="settings-button"
                  disabled={acting !== null}
                  onClick={() => {
                    setActing(a.id);
                    setSaid(null);
                    void anur
                      .call("plugin:action", { id: p.id, action: a.id })
                      .then((r) => {
                        setSaid(r.message);
                      })
                      .finally(() => {
                        setActing(null);
                      });
                  }}
                >
                  {acting === a.id ? "Working…" : a.label}
                </button>
              ))}
            </div>
          ) : null}
          {said ? <p className="settings-row-detail">{said}</p> : null}
        </>
      ) : !on && !only && folder && hasSettings ? (
        <p className="settings-row-detail">Switch it on for this folder to change its settings.</p>
      ) : null}
    </>
  );
}

function ShareUsageRow({
  on,
  ready,
  change,
}: {
  on: boolean;
  ready: boolean;
  change: (c: { shareUsage: boolean }) => void;
}) {
  return (
    <Row
      title="Share usage data"
      detail="Sends Anur which features you use, with your account, such as opening the map or starting a chat, so we can make it better. Never your docs, their names or what you type. How fast answers come is sent either way, without your name."
    >
      <Switch
        on={on}
        label="Share usage data"
        disabled={!ready}
        onChange={(next) => {
          change({ shareUsage: next });
        }}
      />
    </Row>
  );
}

export function Settings({
  section,
  onSection,
  onClose,
  folder,
  onOpenFolder,
  web,
}: {
  section: SettingsSection;
  onSection: (s: SettingsSection) => void;
  onClose: () => void;
  folder: FolderState | null;
  onOpenFolder: () => void;
  /** The web map's settings: only what means something there. */
  web?: WebSettings;
}) {
  const sections = web ? SECTIONS.filter((s) => s.web) : SECTIONS;
  const [main, setMain] = useState<MainSettings | null>(null);
  const [theme, setTheme] = useState<ThemePref>(() => loadTheme(window.localStorage));
  const newChatPrivacy = useNewChatPrivacy();

  useEffect(() => {
    void anur.call("settings:get", {}).then(setMain);
  }, [folder?.path]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const change = (c: Partial<Omit<MainSettings, "commitAnur"> & { commitAnur: boolean }>) => {
    void anur.call("settings:set", c).then((now) => {
      setMain(now);
      // The side chat shows whether edits apply as they land.
      window.dispatchEvent(new CustomEvent("anur:settings-changed"));
    });
  };
  const [pageFont, setPageFont] = useState<PageFont>(() => loadPageFont(window.localStorage));
  const [docView, setDocView] = useState<DocView>(() =>
    loadDocView(window.localStorage, folder?.path ?? null),
  );
  const pickPageFont = (f: PageFont) => {
    setPageFont(f);
    savePageFont(window.localStorage, f);
    applyPageFont(f);
  };
  const pickTheme = (t: ThemePref) => {
    setTheme(t);
    saveTheme(window.localStorage, t);
    applyTheme(t);
  };

  const body = (() => {
    switch (section) {
      case "general":
        return (
          <>
            <h2>General</h2>
            {/* On the web only with a folder open, through Anur Connect. */}
            {!web || folder ? (
              <Row
                title="Folder"
                detail={folder ? folder.path : "No folder is open in this window."}
              >
                <button type="button" className="settings-button" onClick={onOpenFolder}>
                  {folder ? "Open another folder…" : "Open a folder…"}
                </button>
              </Row>
            ) : null}
            {/* On the web only with a folder open. */}
            {!web || folder ? (
              <Row title={folder ? "Docs in this space open in" : "Open docs in"}>
                <div
                  className="segmented"
                  role="radiogroup"
                  aria-label={folder ? "Docs in this space open in" : "Open docs in"}
                >
                  {(["map", "page"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={docView === v}
                      className="segmented-option"
                      onClick={() => {
                        setDocView(v);
                        saveDocView(window.localStorage, v, folder?.path ?? null);
                      }}
                    >
                      {v === "map" ? "Map" : "Page"}
                    </button>
                  ))}
                </div>
              </Row>
            ) : null}
            {/* On the web every chat is private: nothing to choose. */}
            {!web ? (
              <Row
                title="Start new agent chats in"
                detail="Private chats stay on this Mac and are never committed. A chat's lock changes it."
              >
                <div className="segmented" role="radiogroup" aria-label="Start new agent chats in">
                  {(["private", "public"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={newChatPrivacy === v}
                      className="segmented-option"
                      onClick={() => {
                        saveNewChatPrivacy(window.localStorage, v);
                      }}
                    >
                      {v === "private" ? "Private" : "Shared"}
                    </button>
                  ))}
                </div>
              </Row>
            ) : null}
            {/* Kept by the Mac app; not on the web yet. */}
            {!web ? (
              <Row
                title="Your name"
                detail="Shown on chats you start, to others who open a shared folder. Empty uses git's name, else your Mac account's."
              >
                <input
                  autoComplete="off"
                  key={main?.name ?? ""}
                  className="settings-input"
                  aria-label="Your name"
                  defaultValue={main?.name ?? ""}
                  maxLength={80}
                  onBlur={(e) => {
                    if (e.currentTarget.value.trim() !== (main?.name ?? ""))
                      void anur.call("settings:set", { name: e.currentTarget.value }).then(setMain);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
              </Row>
            ) : null}
            {/* Anur's own updates and opening Finder's files: the Mac app's. */}
            {web ? null : <UpdateRows />}
            <ShareUsageRow on={main?.shareUsage ?? true} ready={!!main} change={change} />
            <Row title="Anur on GitHub" detail="The source, releases and known issues.">
              <button
                type="button"
                className="settings-button"
                onClick={() => {
                  void anur.call("link:open-external", { url: REPO_URL });
                }}
              >
                Open
              </button>
            </Row>
            {web ? null : <OpenerRow />}
            {/* A folder's own setting, kept by the Mac app; not on the web yet. */}
            {!web ? (
              <Row
                title="Commit Anur's data with git"
                detail={
                  folder?.mode === "writable"
                    ? "Chats, previews and history live in .anur/ in this folder. Off, git ignores it; on, it's committed with your files."
                    : "Needs a folder Anur can write to."
                }
              >
                <Switch
                  on={main?.commitAnur === true}
                  label="Commit Anur's data with git"
                  disabled={!main || main.commitAnur === null || folder?.mode !== "writable"}
                  onChange={(on) => {
                    change({ commitAnur: on });
                  }}
                />
              </Row>
            ) : null}
          </>
        );
      case "browser":
        return (
          <>
            <h2>
              Browser<span className="settings-beta">Beta</span>
            </h2>
            <Row title="Open links in" detail="Links in docs, maps and chats.">
              <div className="segmented" role="radiogroup" aria-label="Open links in">
                {(["browser", "anur"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={(main?.openLinksIn ?? "browser") === v}
                    className="segmented-option"
                    disabled={!main}
                    onClick={() => {
                      change({ openLinksIn: v });
                    }}
                  >
                    {v === "browser" ? "Your browser" : "Anur"}
                  </button>
                ))}
              </div>
            </Row>
            <Row
              title="Let agents use Anur's browser"
              detail="Your agent can open pages in Anur tabs, behind the one you're on. New chats get it; off, they can't."
            >
              <Switch
                on={main?.agentBrowser ?? false}
                label="Let agents use Anur's browser"
                onChange={(on) => {
                  change({ agentBrowser: on });
                }}
              />
            </Row>
            <BrowserRows />
          </>
        );
      case "storage":
        return (
          <>
            <h2>Storage</h2>
            <StoragePane folder={folder} />
          </>
        );
      case "appearance":
        return (
          <>
            <h2>Appearance</h2>
            <Row title="Theme" detail="Light or dark, or follow the system.">
              <div className="segmented" role="radiogroup" aria-label="Theme">
                {(["system", "light", "dark"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={theme === t}
                    className="segmented-option"
                    onClick={() => {
                      pickTheme(t);
                    }}
                  >
                    {t === "system" ? "System" : t === "light" ? "Light" : "Dark"}
                  </button>
                ))}
              </div>
            </Row>
            <Row
              title="Page font"
              detail="The font docs and agents' replies are read in. Serif is Source Serif, close to Claude's; Sans is the app's; System is the Mac's."
            >
              <div className="segmented" role="radiogroup" aria-label="Page font">
                {(["serif", "sans", "system"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={pageFont === f}
                    className={`segmented-option font-option-${f}`}
                    onClick={() => {
                      pickPageFont(f);
                    }}
                  >
                    {f === "serif" ? "Serif" : f === "sans" ? "Sans" : "System"}
                  </button>
                ))}
              </div>
            </Row>
          </>
        );
      case "voice":
        if (web?.voice)
          return (
            <>
              <h2>Voice</h2>
              <Row title="Voice mode" detail={web.voice}>
                {web.updateConnect ? (
                  <button
                    type="button"
                    className="settings-button primary"
                    onClick={web.updateConnect}
                  >
                    Update Anur Connect
                  </button>
                ) : null}
              </Row>
            </>
          );
        return (
          <>
            <h2>
              Voice<span className="settings-beta">Beta</span>
            </h2>
            <VoicePicker />
          </>
        );
      case "agent":
        if (web)
          return (
            <>
              <h2>Agents</h2>
              {web.agents}
            </>
          );
        return (
          <>
            <h2>Agents</h2>
            <AgentRows
              defaultAgent={main?.defaultAgent ?? null}
              onDefault={(id) => {
                change({ defaultAgent: id });
              }}
            />
            <SessionsRow />
            <Row
              title="Runs at once"
              detail="Steps of a plan marked ⇉ Together run side by side, up to this many; the rest wait their turn."
            >
              <div className="segmented" role="radiogroup" aria-label="Runs at once">
                {[1, 2, 3, 4, 6].map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={(main?.runsAtOnce ?? 3) === v}
                    className="segmented-option"
                    disabled={!main}
                    onClick={() => {
                      change({ runsAtOnce: v });
                    }}
                  >
                    {String(v)}
                  </button>
                ))}
              </div>
            </Row>
          </>
        );
      case "core":
        return (
          <>
            <h2>Core plugins</h2>
            {/* Every one is on and can't be turned off: a switch shown on, greyed (2026-12-12). */}
            {FEATURES.map((f) => (
              <Row key={f.id} title={f.name} detail={f.what}>
                <Switch on label={`${f.name}: always on`} disabled />
              </Row>
            ))}
          </>
        );
      case "community":
        // The Mac app's own on the web too: plugins run in Anur Connect there.
        return (
          <>
            <h2>Plugins</h2>
            <Market folder={folder} />
          </>
        );
    }
  })();

  return (
    <div
      className="palette-backdrop settings-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings" role="dialog" aria-modal="true" aria-label="Settings">
        <nav className="settings-nav" aria-label="Settings sections">
          {sections.map((s) => (
            <div key={s.id}>
              {s.group ? <div className="settings-nav-group">{s.group}</div> : null}
              <button
                type="button"
                className="settings-nav-item"
                aria-current={section === s.id ? "page" : undefined}
                onClick={() => {
                  onSection(s.id);
                }}
              >
                {s.label}
                {s.beta ? <span className="settings-beta">Beta</span> : null}
              </button>
            </div>
          ))}
        </nav>
        <div className="settings-body">
          <button
            type="button"
            className="icon-button settings-close"
            aria-label="Close settings"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
          {body}
        </div>
      </div>
    </div>
  );
}
