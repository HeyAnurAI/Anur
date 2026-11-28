/**
 * The Mac's Linear connection: sign-in in the browser, the tokens kept
 * encrypted with the Mac's Keychain (safeStorage), and the few calls the map
 * makes. One per app; every window shares it.
 */
import { createServer, type Server } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { safeStorage, shell } from "electron";
import type { SectionStatus } from "@anur/core";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import {
  CALLBACK_PORT,
  GRAPHQL_URL,
  REDIRECT_URI,
  REVOKE_URL,
  TOKEN_URL,
  authorizeUrl,
  issuesFrom,
  issuesQuery,
  pkce,
  stateFor,
  tokensFrom,
  type LinearIssue,
  type TeamState,
  type Tokens,
} from "./linear-api.ts";

/**
 * Anur's Linear app (linear.app/settings/api/applications, made 2026-11-28 in
 * the anur-linear workspace). Its ID is public: with PKCE no secret ships.
 * `ANUR_LINEAR_CLIENT_ID` stands in for it.
 */
const CLIENT_ID = "90a5ee5eda65575febeb1fd2e127bcbc";
const SIGN_IN_WAIT_MS = 5 * 60_000;

export type LinearTeam = { id: string; key: string; name: string };
export type LinearState = { ready: boolean; connected: boolean; teams: LinearTeam[] };

export class Linear {
  private tokens: Tokens | null = null;
  private loaded = false;
  private waiting: Server | null = null;

  constructor(
    private readonly file: string,
    private readonly clientId = process.env.ANUR_LINEAR_CLIENT_ID ?? CLIENT_ID,
  ) {}

  static in(userData: string) {
    return new Linear(path.join(userData, "linear.bin"));
  }

  private async load(): Promise<Tokens | null> {
    if (this.loaded) return this.tokens;
    this.loaded = true;
    try {
      const raw = await readFile(this.file);
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(raw);
      this.tokens = JSON.parse(result) as Tokens;
      if (shouldReEncrypt) await this.save(this.tokens);
    } catch {
      this.tokens = null;
    }
    return this.tokens;
  }

  private async save(t: Tokens | null) {
    this.tokens = t;
    this.loaded = true;
    if (!t) await rm(this.file, { force: true });
    else await writeFileAtomic(this.file, await safeStorage.encryptStringAsync(JSON.stringify(t)));
  }

  async state(): Promise<LinearState> {
    const ready = this.clientId !== "";
    if (!ready || !(await this.load())) return { ready, connected: false, teams: [] };
    const teams = await this.teams().catch(() => null);
    return { ready, connected: teams !== null, teams: teams ?? [] };
  }

  /** Opens Linear's sign-in in the browser and waits for it to come back. */
  async connect(): Promise<LinearState> {
    if (!this.clientId) return this.state();
    this.waiting?.close();
    const { verifier, challenge } = pkce();
    const state = randomBytes(16).toString("hex");
    const code = await new Promise<string | null>((resolve) => {
      const server = createServer((req, res) => {
        const url = new URL(req.url ?? "/", REDIRECT_URI);
        if (url.pathname !== "/linear/callback") {
          res.writeHead(404).end();
          return;
        }
        const ok = url.searchParams.get("state") === state && url.searchParams.get("code");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          `<!doctype html><meta charset="utf-8"><title>Anur</title><body style="font:15px -apple-system;padding:48px">${
            ok
              ? "Linear is connected. You can close this tab and go back to Anur."
              : "Linear wasn’t connected. Try again from Anur."
          }</body>`,
        );
        done(ok ? url.searchParams.get("code") : null);
      });
      const timer = setTimeout(() => {
        done(null);
      }, SIGN_IN_WAIT_MS);
      const done = (c: string | null) => {
        clearTimeout(timer);
        server.close();
        if (this.waiting === server) this.waiting = null;
        resolve(c);
      };
      server.on("error", () => {
        done(null);
      });
      this.waiting = server;
      server.listen(CALLBACK_PORT, "127.0.0.1", () => {
        void shell.openExternal(authorizeUrl(this.clientId, challenge, state));
      });
    });
    if (!code) return this.state();
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: this.clientId,
        code_verifier: verifier,
      }),
    }).catch(() => null);
    const t = res?.ok ? tokensFrom(await res.json()) : null;
    if (t) await this.save(t);
    return this.state();
  }

  async disconnect(): Promise<void> {
    const t = await this.load();
    await this.save(null);
    if (t)
      await fetch(REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: t.access }),
      }).catch(() => null);
  }

  private async refreshed(): Promise<Tokens | null> {
    const t = await this.load();
    if (!t) return null;
    if (t.expiresAt - 60_000 > Date.now()) return t;
    if (!t.refresh) {
      await this.save(null);
      return null;
    }
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: t.refresh,
        client_id: this.clientId,
      }),
    }).catch(() => null);
    if (!res) return t;
    const next = res.ok ? tokensFrom(await res.json()) : null;
    // A refused refresh means the person has to sign in again.
    if (!next && res.status >= 400 && res.status < 500) await this.save(null);
    else if (next) await this.save(next);
    return next;
  }

  private async gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const t = await this.refreshed();
    if (!t) throw new Error("Linear isn't connected");
    const res = await fetch(GRAPHQL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${t.access}` },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 401) {
      await this.save(null);
      throw new Error("Linear isn't connected");
    }
    const body = (await res.json()) as { data?: T };
    if (!body.data) throw new Error("Linear didn't answer");
    return body.data;
  }

  async teams(): Promise<LinearTeam[]> {
    const d = await this.gql<{ teams: { nodes: LinearTeam[] } }>(
      "query { teams(first: 50) { nodes { id key name } } }",
    );
    return d.teams.nodes;
  }

  /** A new issue in the team, named as the box is; its address, or null. */
  async create(title: string, teamId: string): Promise<string | null> {
    const d = await this.gql<{ issueCreate: { issue: { url: string } | null } }>(
      "mutation($title: String!, $team: String!) { issueCreate(input: { title: $title, teamId: $team }) { issue { url } } }",
      { title, team: teamId },
    );
    return d.issueCreate.issue?.url ?? null;
  }

  /** Each issue by its number; a number left out was deleted or can't be seen. */
  async issues(ids: readonly string[]): Promise<Map<string, LinearIssue>> {
    if (!ids.length) return new Map();
    // A deleted issue fails only its own alias: the rest still come back in data.
    const t = await this.refreshed();
    if (!t) throw new Error("Linear isn't connected");
    const res = await fetch(GRAPHQL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${t.access}` },
      body: JSON.stringify({ query: issuesQuery(ids) }),
    });
    if (res.status === 401) {
      await this.save(null);
      throw new Error("Linear isn't connected");
    }
    const body = (await res.json()) as { data?: unknown };
    return issuesFrom(ids, body.data);
  }

  /** Moves the issue to its team's state for that status; false when the team has none. */
  async setStatus(id: string, status: SectionStatus): Promise<boolean> {
    const d = await this.gql<{ issue: { id: string; team: { states: { nodes: TeamState[] } } } }>(
      "query($id: String!) { issue(id: $id) { id team { states { nodes { id name type position } } } } }",
      { id },
    );
    const stateId = stateFor(status, d.issue.team.states.nodes);
    if (!stateId) return false;
    const u = await this.gql<{ issueUpdate: { success: boolean } }>(
      "mutation($id: String!, $state: String!) { issueUpdate(id: $id, input: { stateId: $state }) { success } }",
      { id: d.issue.id, state: stateId },
    );
    return u.issueUpdate.success;
  }
}
