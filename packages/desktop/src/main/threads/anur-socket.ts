import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { chmod, mkdir, rm } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import path from "node:path";

/**
 * The one path into Anur for an agent's tools (Agents and Models, "How the
 * MCP server is reached"): a local socket in a folder only this account can
 * open, or on Windows a named pipe only this account can write to. Every
 * request carries a token made for one thread's session, and a request
 * without a known token is refused.
 */

/**
 * Where the socket listens. Windows has no socket files: a pipe takes their
 * place, named at random because pipe names are one list for the whole PC.
 */
export function socketPath(dir: string, platform: NodeJS.Platform = process.platform): string {
  if (platform !== "win32") return path.join(dir, "s");
  return `\\\\.\\pipe\\anur-${randomBytes(12).toString("hex")}`;
}

/** A tool's answer; an image rides along for inputs a person added (10.3). */
export type ToolAnswer =
  { text: string; image?: { data: string; mimeType: string } } | { error: string };
export type ToolHandler = (tool: string, args: unknown) => Promise<ToolAnswer>;

export class AnurSocket {
  private server: Server | null = null;
  private readonly tokens = new Map<string, ToolHandler>();
  readonly path: string;
  private readonly dir: string;
  /** A pipe is no file: there is nothing to remove first or to close with chmod. */
  private readonly file: boolean;

  /** `dir` holds the socket; its path stays short, as Unix sockets need. */
  constructor(dir: string, platform: NodeJS.Platform = process.platform) {
    this.dir = dir;
    this.path = socketPath(dir, platform);
    this.file = platform !== "win32";
  }

  private starting: Promise<void> | null = null;

  /** Start listening; called again, it waits for the same start. */
  start(): Promise<void> {
    this.starting ??= this.listen();
    return this.starting;
  }

  private async listen(): Promise<void> {
    if (this.server) return;
    if (this.file) {
      await mkdir(this.dir, { recursive: true });
      await chmod(this.dir, 0o700);
      await rm(this.path, { force: true });
    }
    const server = createServer((conn) => {
      let buf = "";
      conn.on("data", (d) => {
        buf += d.toString();
        const nl = buf.indexOf("\n");
        if (nl < 0) return;
        const line = buf.slice(0, nl);
        buf = "";
        void this.answer(line).then((a) => {
          conn.end(`${JSON.stringify(a)}\n`);
        });
      });
      conn.on("error", () => undefined);
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.path, resolve);
    });
    // Windows gives a new pipe to its maker alone for writing; others can't send a request.
    if (this.file) await chmod(this.path, 0o600);
    this.server = server;
  }

  private async answer(line: string): Promise<ToolAnswer> {
    let req: { token?: unknown; tool?: unknown; args?: unknown };
    try {
      req = JSON.parse(line) as typeof req;
    } catch {
      return { error: "Anur couldn't read that request." };
    }
    const handler = typeof req.token === "string" ? this.tokens.get(req.token) : undefined;
    if (!handler) return { error: "Anur refused the request: its token isn't one Anur gave out." };
    if (typeof req.tool !== "string") return { error: "Anur needs a tool name." };
    try {
      return await handler(req.tool, req.args ?? {});
    } catch (e) {
      return { error: `Anur couldn't answer: ${e instanceof Error ? e.message : String(e)}` };
    }
  }

  /** A new token for one thread's session, answered by `handler`. */
  issue(handler: ToolHandler): string {
    const token = randomBytes(24).toString("hex");
    this.tokens.set(token, handler);
    return token;
  }

  revoke(token: string): void {
    this.tokens.delete(token);
  }

  close(): void {
    this.server?.close();
    this.server = null;
    // Its folder goes with it: one was left in the temporary folder every launch.
    rmSync(this.dir, { recursive: true, force: true });
  }
}
