import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { openAnurFolder } from "../../vault/anur-folder.ts";
import { Plugins } from "./plugins.ts";

const temp = (p: string) => mkdtempSync(path.join(tmpdir(), p));

/** A signed feed offering one plugin, "echo", whose status says what its setting is. */
function feedWithEcho(extra: Record<string, unknown> = {}) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const dir = temp("anur-feed-echo-");
  const body = `export function activate(ctx) {
  const say = () => ctx.status({ text: "speed " + ctx.setting("speed") });
  say();
  return { settingsChanged: say, stop: () => ctx.status(null) };
}\n`;
  writeFileSync(path.join(dir, "echo-1.0.0.mjs"), body);
  const index = Buffer.from(
    JSON.stringify({
      plugins: [
        {
          id: "echo",
          name: "Echo",
          what: "Says its setting.",
          version: "1.0.0",
          apiVersion: 1,
          kind: "standard",
          ...extra,
          file: "echo-1.0.0.mjs",
          sha256: createHash("sha256").update(body).digest("hex"),
          settings: [
            {
              type: "choice",
              key: "speed",
              label: "Speed",
              choices: [
                { value: "slow", label: "Slow" },
                { value: "fast", label: "Fast" },
              ],
              default: "slow",
            },
          ],
        },
      ],
    }),
  );
  writeFileSync(path.join(dir, "index.json"), index);
  writeFileSync(path.join(dir, "index.json.sig"), sign(null, index, privateKey).toString("base64"));
  return {
    feed: pathToFileURL(dir).href,
    key: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
  };
}

/** A signed feed offering one task tracker, "tick", that keeps what it is told as its secret. */
function feedWithTracker() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const dir = temp("anur-feed-tick-");
  const body = `export function activate(ctx) {
  const state = async () => ({ ready: true, connected: (await ctx.secret.get()) !== null, places: [] });
  return {
    tracker: {
      owns: (url) => url.startsWith("https://tick.example/"),
      state,
      connect: async () => { await ctx.secret.set("signed-in"); return state(); },
      disconnect: () => ctx.secret.set(null),
      create: () => Promise.reject(new Error("no")),
      read: () => Promise.resolve([]),
      setStatus: () => Promise.resolve(),
    },
  };
}\n`;
  writeFileSync(path.join(dir, "tick-1.0.0.mjs"), body);
  const index = Buffer.from(
    JSON.stringify({
      plugins: [
        {
          id: "tick",
          name: "Tick",
          what: "A task tracker.",
          version: "1.0.0",
          apiVersion: 2,
          kind: "standard",
          file: "tick-1.0.0.mjs",
          sha256: createHash("sha256").update(body).digest("hex"),
          tracker: { name: "Tick", icon: "tick", place: "project" },
        },
      ],
    }),
  );
  writeFileSync(path.join(dir, "index.json"), index);
  writeFileSync(path.join(dir, "index.json.sig"), sign(null, index, privateKey).toString("base64"));
  return {
    feed: pathToFileURL(dir).href,
    key: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
  };
}

function plugins(
  feed: { feed: string; key: string },
  opts: { platform?: "mac" | "windows" | "web"; dir?: string } = {},
) {
  const said: string[] = [];
  const statuses: (string | null)[] = [];
  const secrets = new Map<string, string | null>();
  const trackersChanged: string[] = [];
  const installs = { changed: 0 };
  const p = new Plugins({
    secret: (plugin) => ({
      get: () => Promise.resolve(secrets.get(plugin) ?? null),
      set: (v) => {
        secrets.set(plugin, v);
        return Promise.resolve();
      },
    }),
    openExternal: () => Promise.resolve(),
    trackersChanged: (folder) => trackersChanged.push(folder),
    installedChanged: () => {
      installs.changed++;
    },
    dir: opts.dir ?? temp("anur-plugins-home-"),
    ...(opts.platform ? { platform: opts.platform } : {}),
    openFolders: () => [],
    person: () => Promise.resolve({ name: "Sam", handle: "sam" }),
    path: () => Promise.resolve(process.env.PATH ?? ""),
    status: (_f, _id, s) => statuses.push(s?.text ?? null),
    notify: (_f, text) => said.push(text),
    filesChanged: () => undefined,
    feed: feed.feed,
    key: feed.key,
  });
  return { p, said, statuses, secrets, trackersChanged, installs };
}

describe("a folder's plugins live in the folder", () => {
  it("keeps what's on and each setting in .anur/plugins/, committed with the folder", async () => {
    const feed = feedWithEcho();
    const folder = temp("anur-plug-folder-");
    execFileSync("git", ["-C", folder, "init", "-q"]);
    await openAnurFolder(folder);
    const { p, statuses } = plugins(feed);
    await p.install("echo", folder);
    expect(statuses.at(-1)).toBe("speed slow");
    await p.setValue(folder, "echo", "speed", "fast");
    expect(statuses.at(-1)).toBe("speed fast");
    expect(
      JSON.parse(readFileSync(path.join(folder, ".anur/plugins/enabled.json"), "utf8")),
    ).toEqual({ on: ["echo"] });
    expect(JSON.parse(readFileSync(path.join(folder, ".anur/plugins/echo.json"), "utf8"))).toEqual({
      speed: "fast",
    });
    const ignored = (f: string) => {
      try {
        execFileSync("git", ["-C", folder, "check-ignore", "-q", f]);
        return true;
      } catch {
        return false;
      }
    };
    expect(ignored(".anur/plugins/echo.json")).toBe(false);
    expect(ignored(".anur/plugins/enabled.json")).toBe(false);
    // Kept on this Mac: out of git, the folder's other lines kept; and back again.
    await p.setKeptOnMac(folder, "echo", true);
    expect(await p.keptOnMac(folder, "echo")).toBe(true);
    expect(ignored(".anur/plugins/echo.json")).toBe(true);
    expect(ignored(".anur/plugins/enabled.json")).toBe(false);
    expect(readFileSync(path.join(folder, ".anur/.gitignore"), "utf8")).toContain(
      "system/last-read.json",
    );
    await p.setKeptOnMac(folder, "echo", false);
    expect(ignored(".anur/plugins/echo.json")).toBe(false);
  });

  it("installs and starts the plugins a teammate's folder has on, with their settings", async () => {
    const feed = feedWithEcho();
    const folder = temp("anur-plug-teammate-");
    mkdirSync(path.join(folder, ".anur/plugins"), { recursive: true });
    writeFileSync(path.join(folder, ".anur/plugins/enabled.json"), '{"on":["echo"]}\n');
    writeFileSync(path.join(folder, ".anur/plugins/echo.json"), '{"speed":"fast"}\n');
    const { p, said, statuses } = plugins(feed);
    expect(Object.keys(await p.installed())).toEqual([]);
    await p.startFolder(folder);
    expect(Object.keys(await p.installed())).toEqual(["echo"]);
    expect(said).toEqual(["Installed Echo, which this folder uses."]);
    expect(statuses.at(-1)).toBe("speed fast");
    // A pull changes the setting, then switches it off: the plugin follows.
    writeFileSync(path.join(folder, ".anur/plugins/echo.json"), '{"speed":"slow"}\n');
    await p.reloadFolder(folder);
    expect(statuses.at(-1)).toBe("speed slow");
    writeFileSync(path.join(folder, ".anur/plugins/enabled.json"), '{"on":[]}\n');
    await p.reloadFolder(folder);
    expect(statuses.at(-1)).toBe(null);
  });

  it("says when a plugin is installed or removed, so open windows list it at once", async () => {
    const { p, installs } = plugins(feedWithEcho());
    await p.install("echo", null);
    expect(installs.changed).toBe(1);
    await p.uninstall("echo");
    expect(installs.changed).toBe(2);
    await expect(p.install("nothing", null)).rejects.toThrow();
    expect(installs.changed).toBe(2);
  });

  it("turns Git on for a GitHub folder nobody chose plugins for, and only then", async () => {
    const feed = feedWithEcho();
    const repo = (name: string, url: string) => {
      const folder = temp(name);
      mkdirSync(path.join(folder, ".git"), { recursive: true });
      writeFileSync(path.join(folder, ".git/config"), `[remote "origin"]\n\turl = ${url}\n`);
      return folder;
    };
    const enabled = (folder: string) =>
      (
        JSON.parse(readFileSync(path.join(folder, ".anur/plugins/enabled.json"), "utf8")) as {
          on: string[];
        }
      ).on;
    const { p, said } = plugins(feed);
    const github = repo("anur-plug-gh-", "git@github.com:team/notes.git");
    await p.startFolder(github);
    expect(enabled(github)).toEqual(["git"]);
    expect(said[0]).toMatch(/^Git is on/);
    // Someone already chose: left alone, Git off stays off.
    const chosen = repo("anur-plug-chosen-", "https://github.com/team/notes.git");
    mkdirSync(path.join(chosen, ".anur/plugins"), { recursive: true });
    writeFileSync(path.join(chosen, ".anur/plugins/enabled.json"), '{"on":[]}\n');
    await p.startFolder(chosen);
    expect(enabled(chosen)).toEqual([]);
    // Not on GitHub: nothing written.
    const other = repo("anur-plug-other-", "https://gitlab.com/team/notes.git");
    await p.startFolder(other);
    expect(() => enabled(other)).toThrow();
  });
});

describe("updating one plugin now (its Update button)", () => {
  it("installs the feed's newer version and restarts it, and says when there's none", async () => {
    const dir = temp("anur-plugins-home-");
    const folder = temp("anur-plug-update-");
    mkdirSync(path.join(folder, ".anur/plugins"), { recursive: true });
    writeFileSync(path.join(folder, ".anur/plugins/enabled.json"), '{"on":["echo"]}\n');
    const old = plugins(feedWithEcho(), { dir });
    await old.p.startFolder(folder);
    expect((await old.p.installed()).echo?.version).toBe("1.0.0");

    const now = plugins(feedWithEcho({ version: "1.0.1" }), { dir });
    await now.p.startFolder(folder);
    await now.p.updateOne("echo");
    expect((await now.p.installed()).echo?.version).toBe("1.0.1");
    expect(now.p.isRunning(folder, "echo")).toBe(true);
    await expect(now.p.updateOne("echo")).rejects.toThrow(/up to date/);
  });
});

describe("a plugin made for some platforms only", () => {
  it("never installs, starts or switches on where it isn't made for, and runs where it is", async () => {
    const feed = feedWithEcho({ platforms: ["mac"] });
    const dir = temp("anur-plugins-home-");
    const folder = temp("anur-plug-platforms-");
    mkdirSync(path.join(folder, ".anur/plugins"), { recursive: true });
    writeFileSync(path.join(folder, ".anur/plugins/enabled.json"), '{"on":["echo"]}\n');

    const web = plugins(feed, { platform: "web", dir });
    await expect(web.p.install("echo", null)).rejects.toThrow(/isn't made for here/);
    // A teammate's folder has it on: on the web it's neither installed nor started, and said nothing of.
    await web.p.startFolder(folder);
    expect(Object.keys(await web.p.installed())).toEqual([]);
    expect(web.p.isRunning(folder, "echo")).toBe(false);
    expect(web.said).toEqual([]);

    const mac = plugins(feed, { platform: "mac", dir });
    await mac.p.startFolder(folder);
    expect(mac.p.isRunning(folder, "echo")).toBe(true);
    expect(mac.statuses.at(-1)).toBe("speed slow");

    // Installed on this Mac now, still never started or switched on from the web.
    const web2 = plugins(feed, { platform: "web", dir });
    await web2.p.startFolder(folder);
    expect(web2.p.isRunning(folder, "echo")).toBe(false);
    await expect(web2.p.setOn(folder, "echo", true)).rejects.toThrow(/isn't made for here/);
    expect(web2.statuses).toEqual([]);
  });
});

describe("a plugin that connects a task tracker", () => {
  it("is the folder's tracker while it's on, with a secret of its own on this Mac", async () => {
    const folder = temp("anur-plug-tracker-");
    await openAnurFolder(folder);
    const { p, secrets, trackersChanged } = plugins(feedWithTracker());
    expect(p.trackers(folder)).toEqual([]);
    await p.install("tick", folder);
    expect(trackersChanged).toEqual([folder]);
    const [on] = p.trackers(folder);
    expect(on?.plugin.tracker).toEqual({ name: "Tick", icon: "tick", place: "project" });
    expect(on?.tracker.owns("https://tick.example/T-1")).toBe(true);
    expect(await on?.tracker.connect()).toMatchObject({ connected: true });
    expect(secrets.get("tick")).toBe("signed-in");
    // Nothing of the sign-in is in the folder.
    expect(readFileSync(path.join(folder, ".anur/plugins/enabled.json"), "utf8")).not.toContain(
      "signed-in",
    );
    // Switched off, the map is told; uninstalled, its sign-in goes with it.
    await p.setOn(folder, "tick", false);
    expect(p.trackers(folder)).toEqual([]);
    expect(trackersChanged).toEqual([folder, folder]);
    await p.uninstall("tick");
    expect(secrets.get("tick")).toBeNull();
  });
});
