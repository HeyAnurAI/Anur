import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { PluginContext } from "@anur/core";
import { writeFileAtomic } from "../../vault/anur-folder.ts";

/**
 * Each downloaded plugin's one secret on this Mac, such as a sign-in's tokens:
 * a file per plugin beside the app's settings, encrypted with the Mac's
 * Keychain, never in a space or `.anur`. One for the plugin whichever folder
 * asks, read once and kept in memory, so every folder sees the same value the
 * moment one of them changes it.
 */

/** How a secret is locked: Electron's `safeStorage` in the app. */
export type Lock = {
  encrypt: (text: string) => Promise<Buffer>;
  decrypt: (bytes: Buffer) => Promise<string>;
};

export class PluginSecrets {
  private readonly values = new Map<string, Promise<string | null>>();

  constructor(
    private readonly dir: string,
    private readonly lock: Lock,
  ) {}

  private file(plugin: string) {
    return path.join(this.dir, `${plugin}.bin`);
  }

  private get(plugin: string): Promise<string | null> {
    let v = this.values.get(plugin);
    if (!v) {
      v = readFile(this.file(plugin))
        .then((bytes) => this.lock.decrypt(bytes))
        .catch(() => null);
      this.values.set(plugin, v);
    }
    return v;
  }

  private async set(plugin: string, value: string | null): Promise<void> {
    this.values.set(plugin, Promise.resolve(value));
    if (value === null) {
      await rm(this.file(plugin), { force: true });
      return;
    }
    await mkdir(this.dir, { recursive: true });
    await writeFileAtomic(this.file(plugin), await this.lock.encrypt(value));
  }

  /** One plugin's secret, as its context gives it. */
  of(plugin: string): PluginContext["secret"] {
    return { get: () => this.get(plugin), set: (value) => this.set(plugin, value) };
  }
}
