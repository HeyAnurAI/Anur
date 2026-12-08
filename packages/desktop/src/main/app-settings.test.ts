import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AppSettingsStore, commitsAnur, setCommitsAnur } from "./app-settings.ts";

const dir = () => mkdtempSync(path.join(tmpdir(), "anur-settings-"));

describe("settings main acts on", () => {
  it("keep every Core feature on by default, and remember a change", async () => {
    const d = dir();
    expect((await new AppSettingsStore(d).load()).features).toEqual({
      links: true,
      history: true,
      actions: true,
      linear: false,
    });
    const store = new AppSettingsStore(d);
    await store.load();
    await store.set({ features: { links: true, history: false, actions: false, linear: true } });
    expect((await new AppSettingsStore(d).load()).features).toEqual({
      links: true,
      history: false,
      actions: false,
      linear: true,
    });
  });

  it("share usage data unless turned off, and remember turning it off", async () => {
    const d = dir();
    expect((await new AppSettingsStore(d).load()).shareUsage).toBe(true);
    const store = new AppSettingsStore(d);
    await store.load();
    await store.set({ shareUsage: false });
    expect((await new AppSettingsStore(d).load()).shareUsage).toBe(false);
    writeFileSync(path.join(d, "app-settings.json"), JSON.stringify({ shareUsage: "no" }));
    expect((await new AppSettingsStore(d).load()).shareUsage).toBe(true);
  });

  it("in Anur Dev, share no usage data until turned on, whatever the old default saved", async () => {
    const d = dir();
    writeFileSync(path.join(d, "app-settings.json"), JSON.stringify({ shareUsage: true }));
    expect((await new AppSettingsStore(d, true).load()).shareUsage).toBe(false);
    const store = new AppSettingsStore(d, true);
    await store.load();
    await store.set({ shareUsage: true });
    expect((await new AppSettingsStore(d, true).load()).shareUsage).toBe(true);
    expect(JSON.parse(readFileSync(path.join(d, "app-settings.json"), "utf8"))).toMatchObject({
      shareUsageDev: true,
    });
  });

  it("carry the old history switch over once", async () => {
    const d = dir();
    writeFileSync(path.join(d, "app-settings.json"), JSON.stringify({ sectionHistory: false }));
    expect((await new AppSettingsStore(d).load()).features.history).toBe(false);
  });

  it("commit .anur/ by taking the * line out, and stop by putting it back, other lines and decisions kept", async () => {
    const f = dir();
    mkdirSync(path.join(f, ".anur"));
    expect(await commitsAnur(f)).toBe(true);
    writeFileSync(path.join(f, ".anur", ".gitignore"), "*\nopen/\n");
    expect(await commitsAnur(f)).toBe(false);
    await setCommitsAnur(f, true);
    expect(await commitsAnur(f)).toBe(true);
    expect(readFileSync(path.join(f, ".anur", ".gitignore"), "utf8")).toBe("open/\n");
    await setCommitsAnur(f, false);
    expect(readFileSync(path.join(f, ".anur", ".gitignore"), "utf8")).toBe(
      "*\nopen/\n!.gitignore\n!decisions/\n!decisions/*.jsonl\n!home-id\n",
    );
    expect(await commitsAnur(f)).toBe(false);
  });
});
