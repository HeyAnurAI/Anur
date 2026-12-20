import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { openAnurFolder } from "../../vault/anur-folder.ts";
import { askAs } from "./ask-as.ts";
import { FolderPlugins, pluginRequests } from "./folder-plugins.ts";
import { Plugins, type PanelView } from "./plugins.ts";

const temp = (p: string) => mkdtempSync(path.join(tmpdir(), p));

/** "clip" draws a panel that names the page in front; "plain" declares none and tries anyway. */
const CLIP = `export function activate(ctx) {
  const draw = (extra = []) => ctx.panel([
    { type: "text", label: "Page", value: ctx.page()?.path ?? "none" },
    { type: "setting", key: "length", needs: "voice" },
    { type: "list", action: "open", rows: [{ id: "a.mp4", label: "A" }] },
    { type: "agent", key: "model" },
    { type: "setting", key: "style" },
    ...extra,
  ]);
  draw();
  ctx.onPage(() => draw());
  return {
    actions: {
      make: async () => {
        draw([{ type: "media", kind: "video", file: ctx.setting("file") }]);
        return "made";
      },
      open: async (id) => "opened " + id,
      read: async () => (await ctx.page()?.read()) ?? "no page",
      say: async () => {
        const wav = (await ctx.voice.ready()) ? await ctx.voice.speak("Hello") : null;
        return wav ? "spoke " + wav.length : "no voice";
      },
      ask: async () =>
        (await ctx.ask("Two words?", { timeoutMs: 500, pick: ctx.setting("model") })) ??
        "no answer",
      think: async () =>
        (await ctx.ask("Two words?", {
          working: (w) =>
            draw([
              {
                type: "steps",
                steps: [{ label: "Asking", state: "now", working: { agent: w.agent, since: 5, doing: w.writing ? "Writing…" : undefined } }],
              },
              { type: "working", agent: w.agent, since: 5 },
            ]),
        })) ?? "no answer",
      bad: async () => {
        ctx.panel([{ type: "banner", text: "x" }]);
        return undefined;
      },
    },
  };
}\n`;
const PLAIN = `export function activate(ctx) {
  ctx.panel([{ type: "text", value: "hello" }]);
  return {};
}\n`;

function feed() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const dir = temp("anur-feed-panel-");
  const entry = (id: string, body: string, more: object) => {
    writeFileSync(path.join(dir, `${id}-1.0.0.mjs`), body);
    return {
      id,
      name: id,
      what: "A test plugin.",
      version: "1.0.0",
      apiVersion: 4,
      kind: "standard",
      file: `${id}-1.0.0.mjs`,
      sha256: createHash("sha256").update(body).digest("hex"),
      ...more,
    };
  };
  const index = Buffer.from(
    JSON.stringify({
      plugins: [
        entry("clip", CLIP, {
          panel: { name: "Clip", icon: "video" },
          personal: true,
          settings: [
            {
              type: "choice",
              key: "length",
              label: "Length",
              panel: true,
              choices: [
                { value: "15", label: "15 s" },
                { value: "60", label: "1 min" },
              ],
              default: "15",
            },
            { type: "text", key: "file", label: "File", default: "" },
            { type: "text", key: "model", label: "Model", panel: true, default: "" },
            {
              type: "text",
              key: "style",
              label: "Style",
              panel: true,
              multiline: true,
              default: "",
            },
          ],
        }),
        entry("plain", PLAIN, {
          settings: [{ type: "toggle", key: "loud", label: "Loud", default: false }],
        }),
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

async function open(more: Partial<ConstructorParameters<typeof Plugins>[0]> = {}) {
  const folder = temp("anur-panel-folder-");
  await openAnurFolder(folder);
  const panels: { plugin: string; panel: PanelView | null }[] = [];
  const p = new Plugins({
    ...feed(),
    dir: temp("anur-plugins-home-"),
    openFolders: () => [folder],
    person: () => Promise.resolve({ name: "Sam", handle: "sam" }),
    path: () => Promise.resolve(process.env.PATH ?? ""),
    status: () => undefined,
    panel: (_f, plugin, panel) => panels.push({ plugin, panel }),
    notify: () => undefined,
    filesChanged: () => undefined,
    secret: () => ({ get: () => Promise.resolve(null), set: () => Promise.resolve() }),
    openExternal: () => Promise.resolve(),
    ...more,
  });
  const last = () => panels.at(-1)?.panel ?? null;
  const texts = () => last()?.pieces.flatMap((x) => (x.type === "text" ? [x.value] : [])) ?? [];
  return { folder, p, panels, last, texts };
}

/** What an agent piece keeps: the agent, and its choices by the agent's own names. */
const PICK = JSON.stringify({
  agent: "claude-code",
  picks: [
    { id: "model", value: "haiku" },
    { id: "effort", value: "low" },
  ],
});

describe("who a plugin's question goes to", () => {
  it("is the agent and choices its panel kept, or nobody in particular", () => {
    const on = (a: string) => a === "claude-code";
    expect(askAs(PICK, on)).toEqual({
      agent: "claude-code",
      picks: [
        { id: "model", value: "haiku" },
        { id: "effort", value: "low" },
      ],
    });
    // Nothing picked, an agent switched off since, one Anur doesn't know, or not a pick at all.
    expect(askAs("", on)).toBeNull();
    expect(askAs(undefined, on)).toBeNull();
    expect(askAs(PICK, () => false)).toBeNull();
    expect(askAs(JSON.stringify({ agent: "someone-else", picks: [] }), () => true)).toBeNull();
    expect(askAs("haiku", on)).toBeNull();
    // A plugin's own starting choices name no agent: they go to whoever a new chat runs on.
    expect(askAs('{"picks":[{"id":"effort","value":"low"}]}', () => false)).toEqual({
      agent: null,
      picks: [{ id: "effort", value: "low" }],
    });
    expect(askAs('{"agent":', on)).toBeNull();
  });
});

describe("a plugin's panel on the left", () => {
  it("draws what the plugin gives, its settings filled in, and follows a setting", async () => {
    const { folder, p, last } = await open();
    await p.install("clip", folder);
    expect(last()).toMatchObject({ plugin: "clip", name: "Clip", icon: "video" });
    expect(last()?.pieces.map((x) => x.type)).toEqual([
      "text",
      "setting",
      "list",
      "agent",
      "setting",
    ]);
    // The agent piece carries the pick kept so far; a text of several lines says so.
    expect(last()?.pieces[3]).toEqual({ type: "agent", key: "model", value: "" });
    expect(last()?.pieces[4]).toMatchObject({ kind: "text", multiline: true });
    await p.setValue(folder, "clip", "model", PICK);
    expect(last()?.pieces[3]).toEqual({ type: "agent", key: "model", value: PICK });
    expect(last()?.pieces[1]).toMatchObject({
      kind: "choice",
      label: "Length",
      value: "15",
      needs: "voice",
    });
    await p.setValue(folder, "clip", "length", "60");
    expect(last()?.pieces[1]).toMatchObject({ value: "60" });
    expect(p.panelsIn(folder)).toEqual([last()]);
    // A list's row runs its action with the row's id.
    expect(await p.action(folder, "clip", "open", "a.mp4")).toBe("opened a.mp4");
  });

  it("refuses pieces it can't draw whole, keeping the panel's last", async () => {
    const { folder, p, panels, last } = await open();
    await p.install("clip", folder);
    const before = panels.length;
    await p.action(folder, "clip", "bad");
    expect(panels.length).toBe(before);
    expect(last()?.pieces.map((x) => x.type)).toEqual([
      "text",
      "setting",
      "list",
      "agent",
      "setting",
    ]);
  });

  it("shows no panel for a plugin that declares none, and takes one away with its plugin", async () => {
    const { folder, p, panels, last } = await open();
    await p.install("plain", folder);
    expect(panels).toEqual([]);
    expect(p.panelsIn(folder)).toEqual([]);
    await p.install("clip", folder);
    await p.setOn(folder, "clip", false);
    expect(panels.at(-1)).toEqual({ plugin: "clip", panel: null });
    expect(last()).toBeNull();
    expect(p.panelsIn(folder)).toEqual([]);
  });

  it("tells a plugin the page in front, and when it changes", async () => {
    const { folder, p, texts } = await open();
    writeFileSync(path.join(folder, "plan.md"), "# Plan\n");
    await p.install("clip", folder);
    expect(texts()).toEqual(["none"]);
    expect(await p.action(folder, "clip", "read")).toBe("no page");
    p.pageChanged(folder, "plan.md");
    expect(texts()).toEqual(["plan.md"]);
    expect(await p.action(folder, "clip", "read")).toBe("# Plan\n");
    p.pageChanged(folder, null);
    expect(texts()).toEqual(["none"]);
  });

  it("speaks and asks through the app, and says so where the app can't", async () => {
    const asked: [string, string, { timeoutMs?: number; pick?: string } | undefined][] = [];
    const yes = await open({
      voice: { ready: () => Promise.resolve(true), speak: () => Promise.resolve(Buffer.alloc(44)) },
      ask: (folder, text, opts) => {
        asked.push([folder, text, opts]);
        return Promise.resolve("Fine, thanks");
      },
    });
    await yes.p.install("clip", yes.folder);
    expect(await yes.p.action(yes.folder, "clip", "say")).toBe("spoke 44");
    expect(await yes.p.action(yes.folder, "clip", "ask")).toBe("Fine, thanks");
    expect(asked).toEqual([
      [yes.folder, "Two words?", expect.objectContaining({ timeoutMs: 500, pick: "" })],
    ]);
    // Who the person picked goes with the question.
    await yes.p.setValue(yes.folder, "clip", "model", PICK);
    await yes.p.action(yes.folder, "clip", "ask");
    expect(asked.at(-1)).toEqual([
      yes.folder,
      "Two words?",
      expect.objectContaining({ timeoutMs: 500, pick: PICK }),
    ]);
    // No voice and no agent here, as on Connect's host: said, never thrown.
    const no = await open();
    await no.p.install("clip", no.folder);
    expect(await no.p.action(no.folder, "clip", "say")).toBe("no voice");
    expect(await no.p.action(no.folder, "clip", "ask")).toBe("no answer");
    // An agent that fails answers nothing.
    const broken = await open({ ask: () => Promise.reject(new Error("gone")) });
    await broken.p.install("clip", broken.folder);
    expect(await broken.p.action(broken.folder, "clip", "ask")).toBe("no answer");
  });

  it("tells a plugin who answers and when it starts writing, for the agent at work it draws", async () => {
    const { folder, p, last } = await open({
      ask: (_folder, _text, opts) => {
        opts?.working?.({ agent: "claude-code", writing: false });
        expect(last()?.pieces.slice(-2)).toEqual([
          {
            type: "steps",
            steps: [{ label: "Asking", state: "now", working: { agent: "claude-code", since: 5 } }],
          },
          { type: "working", agent: "claude-code", since: 5 },
        ]);
        opts?.working?.({ agent: "claude-code", writing: true });
        return Promise.resolve("Fine, thanks");
      },
    });
    await p.install("clip", folder);
    expect(await p.action(folder, "clip", "think")).toBe("Fine, thanks");
    const steps = last()?.pieces.find((x) => x.type === "steps");
    expect(steps?.type === "steps" ? steps.steps[0]?.working?.doing : null).toBe("Writing…");
  });

  it("keeps a personal plugin's settings on this Mac, and its panel's settings out of Settings", async () => {
    const { folder, p } = await open();
    await p.install("clip", folder);
    await p.install("plain", folder);
    // Out of git from the start, and it can't be put back in.
    expect(await p.keptOnMac(folder, "clip")).toBe(true);
    expect(readFileSync(path.join(folder, ".anur/.gitignore"), "utf8")).toContain(
      "plugins/clip.json",
    );
    await p.setKeptOnMac(folder, "clip", false);
    expect(readFileSync(path.join(folder, ".anur/.gitignore"), "utf8")).toContain(
      "plugins/clip.json",
    );
    // Any other plugin's settings go with the folder until the person says otherwise.
    expect(await p.keptOnMac(folder, "plain")).toBe(false);
    await p.setKeptOnMac(folder, "plain", true);
    expect(await p.keptOnMac(folder, "plain")).toBe(true);
    await p.setKeptOnMac(folder, "plain", false);
    expect(await p.keptOnMac(folder, "plain")).toBe(false);
    // Settings lists what the panel doesn't show, and says whose the settings are.
    const requests = pluginRequests({
      folderOf: () => ({ path: folder, mode: "writable" }) as never,
      folderPlugins: new FolderPlugins(() => p),
      plugins: () => p,
    });
    const { installed } = await requests["market:list"]({}, 1);
    const listed = (id: string) => installed.find((x) => x.id === id);
    expect(listed("clip")?.personal).toBe(true);
    expect(listed("clip")?.settings.map((x) => x.key)).toEqual(["file"]);
    expect(listed("plain")?.personal).toBe(false);
    expect(listed("plain")?.settings.map((x) => x.key)).toEqual(["loud"]);
  });

  it("hands over only a file its panel shows now, of a kind it plays", async () => {
    const { folder, p } = await open();
    const video = path.join(temp("anur-clip-"), "out.mp4");
    const other = path.join(temp("anur-clip-"), "secret.mp4");
    const script = path.join(temp("anur-clip-"), "out.sh");
    for (const f of [video, other, script]) writeFileSync(f, "bytes");
    await p.install("clip", folder);
    await p.setValue(folder, "clip", "file", video);
    // Not in the panel yet.
    expect(await p.media(folder, "clip", video)).toHaveProperty("error");
    await p.action(folder, "clip", "make");
    expect(await p.media(folder, "clip", video)).toEqual({
      type: "video/mp4",
      base64: Buffer.from("bytes").toString("base64"),
    });
    expect(await p.media(folder, "clip", other)).toHaveProperty("error");
    await p.setValue(folder, "clip", "file", script);
    await p.action(folder, "clip", "make");
    expect(await p.media(folder, "clip", script)).toHaveProperty("error");
  });
});
