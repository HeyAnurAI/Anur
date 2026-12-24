/**
 * What Settings shows on the web in place of the Mac app's own (Settings.tsx's `web`):
 * the agents Anur Connect found, and why voice mode can't be on yet. The web map and
 * the Mac app's interface on the web (space-main.tsx) both use it.
 */
import type { WebSettings } from "../../desktop/src/renderer/src/regions/Settings.tsx";
import { track } from "../../desktop/src/renderer/src/usage.ts";
import { AgentsList } from "./Agents.tsx";
import type { Link } from "./connection.ts";
import type { Session } from "./session.ts";
import { settingsHost } from "./settings-host.ts";

/** How the link to Anur Connect stands, in a word or two, as the bar says it. */
export function status(link: Link): string {
  switch (link.kind) {
    case "on": {
      // Which agents is the agents list beneath it: this stays one word however many there are.
      const ready = link.agents.some(
        (a) => a.on !== false && a.runs !== false && a.state === "ready",
      );
      if (ready) return "Connected";
      return link.agent.state === "ready"
        ? "Connected"
        : link.agent.state === "missing"
          ? "No agent"
          : "Not signed in";
    }
    case "connecting":
      return "Connecting…";
    case "blocked":
      return "Blocked by Chrome";
    case "away":
      return "Anur Connect not open";
    case "expired":
      return "Link expired";
    case "old":
      return "Anur Connect needs an update";
    case "updating":
      return "Updating Anur Connect…";
    case "unsupported":
    case "none":
      return "Not connected";
  }
}

export function webSettingsOf(session: Session, link: Link): WebSettings {
  return {
    agents:
      link.kind === "on" ? (
        <AgentsList
          link={link}
          acts={{
            setAgent: (id, value) => {
              session.setAgent(id, value);
            },
            setDefault: (id) => {
              session.setDefault(id);
            },
            update: () => {
              session.updateConnect();
            },
          }}
        />
      ) : (
        <p className="settings-row-detail">{status(link)}.</p>
      ),
    voice:
      link.kind !== "on"
        ? "Talk to the map and hear it answer, with Anur Connect on your Mac. Connect it first."
        : link.voice
          ? null
          : "Talk to the map and hear it answer: update Anur Connect to the latest version first.",
    ...(link.kind === "on" && !link.voice && link.updates
      ? {
          updateConnect: () => {
            track("helper.update_clicked", {});
            session.updateConnect();
          },
        }
      : {}),
  };
}

/** Settings for the interface's web host (web-host.ts), following the link to Anur Connect. */
export const webSettingsHost = (session: Session) =>
  settingsHost(session, (link) => webSettingsOf(session, link));
