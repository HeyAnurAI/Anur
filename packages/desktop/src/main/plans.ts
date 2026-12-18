import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Each doc's plan, kept on this Mac (38.8): one file per folder in app support, so a restart
 * picks the plan up where it was. One person's, so never in `.anur/`. The plan is the window's
 * JSON as it gave it, with each step's section ID; one window holds a doc's plan at a time,
 * so two never run it.
 */
export class PlanFiles {
  /** The window holding each folder's doc's plan. */
  private readonly holders = new Map<string, number>();
  /** Saves one after another, so two never write the file at once. */
  private saving: Promise<void> = Promise.resolve();

  constructor(private readonly dir: string) {}

  private file(folder: string): string {
    const key = createHash("sha1").update(folder).digest("hex").slice(0, 16);
    return path.join(this.dir, `${key}.json`);
  }

  private async all(folder: string): Promise<Record<string, string>> {
    try {
      const raw: unknown = JSON.parse(await readFile(this.file(folder), "utf8"));
      return raw && typeof raw === "object" ? (raw as Record<string, string>) : {};
    } catch {
      return {};
    }
  }

  /** The doc's plan for this window, or null: none kept, or another live window holds it. */
  async load(folder: string, doc: string, window: number, live: (w: number) => boolean) {
    if (!this.take(folder, doc, window, live)) return null;
    // Taken before the read, so a second window asking meanwhile is turned away.
    await this.saving;
    return (await this.all(folder))[doc] ?? null;
  }

  /**
   * Keep the doc's plan as this window has it now; null when it has none. Only the window
   * that holds it, or any while none live does.
   */
  save(
    folder: string,
    doc: string,
    window: number,
    plan: string | null,
    live: (w: number) => boolean,
  ): Promise<void> {
    if (!this.take(folder, doc, window, live)) return Promise.resolve();
    this.saving = this.saving.then(() => this.write(folder, doc, plan)).catch(() => undefined);
    return this.saving;
  }

  /** This window holds the doc's plan now, unless another live one does. */
  private take(folder: string, doc: string, window: number, live: (w: number) => boolean) {
    const key = `${folder}\n${doc}`;
    const holder = this.holders.get(key);
    if (holder !== undefined && holder !== window && live(holder)) return false;
    this.holders.set(key, window);
    return true;
  }

  private async write(folder: string, doc: string, plan: string | null): Promise<void> {
    const all = Object.fromEntries(
      Object.entries(await this.all(folder)).filter(([d]) => d !== doc),
    );
    if (plan !== null) all[doc] = plan;
    await mkdir(this.dir, { recursive: true });
    const to = this.file(folder);
    // Written aside, then moved over: a crash mid-write leaves the last plan whole.
    await writeFile(`${to}.tmp`, JSON.stringify(all));
    await rename(`${to}.tmp`, to);
  }
}
