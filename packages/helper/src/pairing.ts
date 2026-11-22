/**
 * Who may drive the agent: one page's origin, holding a one-time code from the
 * helper's link or the token that code was traded for. Any site can reach a
 * loopback port, so both are needed.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SUBPROTOCOL } from "./protocol.ts";

const CODE_MS = 10 * 60 * 1000;

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The token kept for this Mac, made the first time. */
export function keptToken(dir: string): string {
  const file = path.join(dir, "token");
  try {
    const kept = readFileSync(file, "utf8").trim();
    if (/^[0-9a-f]{64}$/.test(kept)) return kept;
  } catch {
    // None yet.
  }
  const token = randomBytes(32).toString("hex");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file, token, { mode: 0o600 });
  return token;
}

export type Asking = {
  origin: string | undefined;
  host: string | undefined;
  protocols: readonly string[];
};

export function createPairing(opts: {
  token: string;
  origin: string;
  host: () => string;
  now?: () => number;
}) {
  const now = opts.now ?? Date.now;
  let code: { value: string; until: number } | null = null;
  return {
    /** A code for the link: one use, ten minutes. A new one replaces the last. */
    newCode(): string {
      code = { value: randomBytes(24).toString("hex"), until: now() + CODE_MS };
      return code.value;
    },
    allows({ origin, host, protocols }: Asking): boolean {
      // The host is checked too: a name rebound to 127.0.0.1 carries its own.
      if (origin !== opts.origin || host !== opts.host()) return false;
      if (!protocols.includes(SUBPROTOCOL)) return false;
      for (const p of protocols) {
        if (p.startsWith("token.") && same(p.slice(6), opts.token)) return true;
        if (p.startsWith("code.") && code && code.until > now() && same(p.slice(5), code.value)) {
          code = null;
          return true;
        }
      }
      return false;
    },
  };
}
