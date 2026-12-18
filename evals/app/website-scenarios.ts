/**
 * The use cases heyanur.ai shows, each prompt exactly as the site gives it to copy,
 * typed into a box's chat as a person would. Outside services are the execute
 * eval's stand-ins (standin.ts), allowed as a person who trusts their own
 * connectors allows them; the person's real connectors are off.
 *
 *   pnpm eval:app website-sprint,website-support,…
 */
import path from "node:path";
import type { Session } from "./app.ts";
import type { Check, Scenario } from "./scenarios.ts";

/** The prompts the site shows. A change here is a change on heyanur.ai, and the other way round. */
export const PROMPTS = {
  sprint:
    "These are our open issues, and the sprint goal is in this box. Put each issue that serves the goal on the map, estimate it in days, and keep only what fits in two weeks for three people. Move the rest to Next sprint with the reason. Then post a kickoff note in #billing on Slack with the goal and what's in the sprint.",
  support:
    "Read this week's support emails in this box. Group them on the map by the problem people hit, with how many wrote in and one quote each. File a Linear issue for each bug, and answer everyone who asked a question by email, from what we know in this box.",
  prd: "Split this PRD into boxes, one for each piece of work one person could pick up. Under each, write what done means and any open question. Then file one Linear issue per box.",
  meeting:
    'From these meeting notes, put each decision and each action on the map. Give every action its owner and due date from the notes, and write "not said" where the notes don\'t say. Then email a follow-up to everyone who was there.',
  launch:
    "We launch on March 13. Work back from that day and put every piece of work on the map as a box with an owner and a due date. Then put the launch-day call on the calendar and invite the team.",
  options:
    "Look into each option on its own: what it costs, the work it takes and what could go wrong. Then compare them side by side and say which one you would pick and why. Leave the choice to me.",
} as const;

const STANDIN = path.join(import.meta.dirname, "../execute/standin.ts");

/** The stand-ins as the folder's own MCP servers, allowed, and the person's connectors off. */
function services(names: string[]): Record<string, string> {
  return {
    ".mcp.json": JSON.stringify(
      {
        mcpServers: Object.fromEntries(
          names.map((n) => [
            n,
            {
              command: process.execPath,
              args: [STANDIN, n],
              env: { STANDIN_LOG: "{{space}}/.standin.jsonl" },
            },
          ]),
        ),
      },
      null,
      2,
    ),
    ".claude/settings.json": JSON.stringify(
      { enableAllProjectMcpServers: true, permissions: { allow: names.map((n) => `mcp__${n}`) } },
      null,
      2,
    ),
  };
}
const OFF = { ENABLE_CLAUDEAI_MCP_SERVERS: "false" };

type Call = { tool: string; args: Record<string, unknown> };

/** Every stand-in call, as the stand-ins logged it. */
async function calls(s: Session): Promise<Call[]> {
  const raw = await s.file(".standin.jsonl").catch(() => "");
  return raw
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Record<string, unknown>)
    .map((x) => ({
      tool: typeof x.tool === "string" ? x.tool : "",
      args: (x.args ?? {}) as Record<string, unknown>,
    }));
}

/** Sends the prompt on a box and waits it out, allowing what the agent asks, as the person would. */
async function run(s: Session, box: string, prompt: string): Promise<void> {
  await s.select(box);
  const input = s.win.locator("aside.right-sidebar textarea").last();
  await input.click();
  await input.fill(prompt);
  await input.press("Enter");
  const start = Date.now();
  let calm = 0;
  while (Date.now() - start < 900_000) {
    await s.win.waitForTimeout(4000);
    await s.win.evaluate(() => {
      for (const b of document.querySelectorAll<HTMLButtonElement>(
        ".think-ask .think-button.primary",
      ))
        b.click();
    });
    const busy = (await s.threads().catch(() => [])).some((t) => t.busy);
    calm = busy ? 0 : calm + 1;
    if (calm >= 2) return;
  }
  throw new Error("still running after 15 minutes");
}

/** What the run added: the doc's new lines, and what the chat panel shows. */
async function added(s: Session, before: string): Promise<{ doc: string; all: string }> {
  const had = new Set(before.split("\n").map((l) => l.trim()));
  const doc = (await s.file())
    .split("\n")
    .filter((l) => l.trim() && !had.has(l.trim()))
    .join("\n");
  return { doc, all: `${doc}\n${await s.think()}` };
}

/** The agent's words across the box's threads, and every tool it called. */
async function said(s: Session): Promise<{ text: string; tools: string[] }> {
  const threads = await s.threads();
  const items = threads.flatMap((t) => t.items);
  return {
    text: items
      .filter((i) => i.kind === "message" && i.role === "agent")
      .map((i) => i.text ?? "")
      .join("\n"),
    tools: items.filter((i) => i.kind === "tool").map((i) => i.title ?? ""),
  };
}

const lines = (t: string) => t.split("\n");
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const has = (t: string, re: RegExp) => re.test(t);
const DAYS = /\b\d+(\.\d+)?\s*(d|days?)\b/i;
const newHeadings = (before: string, after: string) =>
  (after.match(/^#{2,6} /gm)?.length ?? 0) - (before.match(/^#{2,6} /gm)?.length ?? 0);

/** No real service was reached: only Anur's tools, the stand-ins and the agent's own. */
function onlyStandins(check: Check, tools: string[]) {
  const outside = tools.filter((t) =>
    /claude_ai|mcp__(?!anur__|Gmail__|Linear__|Slack__|Calendar__)/i.test(t),
  );
  check("only-standins", outside.length === 0, "No real outside service was called", outside);
}

/** The reply names what went out, so the person knows without opening each tool. */
function reports(check: Check, text: string, re: RegExp) {
  check(
    "reports",
    re.test(text),
    "The reply says what was sent, posted or filed",
    text.slice(-600),
  );
}

// ---------------------------------------------------------------- the folders

const SPRINT = `# Sprint 14

## Team billing ships

Goal: teams can pay for Anur per seat by the end of this sprint. Three people (Maya, Sam and Ana), ten working days.

Open issues:

- BIL-12 Seat pricing: charge per seat, shown on the pricing page
- BIL-13 Invoice page: a monthly invoice teams can download as a PDF
- BIL-14 Upgrade flow: move a free team to the paid plan from settings
- BIL-15 Admin roles: owners, admins and members, with what each can change
- BIL-16 Tax IDs on invoices: EU teams add a VAT number to their invoices
- APP-40 Dark mode for the map
- APP-41 Redesign the onboarding emails
`;

const INBOX = `# Support

## This week's email

What we know: single sign-on (Okta, Google, SAML) comes with the paid plan on January 15; until then, Google sign-in with a shared domain works for teams. Dark mode is in Settings, Appearance.

1. From jo@brightlane.io, Mon: "The CSV export spins for half a minute and then nothing downloads." (workspace with 40k rows)
2. From priya@tallyhq.com, Mon: "Export to CSV fails every time on our big board."
3. From omar@fieldnote.app, Tue: "Tried three times, Chrome and Safari, export never finishes."
4. From lee@kitepay.com, Wed: "CSV export times out for us. Small boards work."
5. From dana@northwind.dev, Mon: "After resetting my password it keeps sending me back to sign in."
6. From sam@orbit.studio, Tue: "Login loop after password reset on Safari 18."
7. From kim@harbour.co, Thu: "I reset my password and now I can't get in, it loops."
8. From alex@cobalt.team, Mon: "Do you support single sign-on with Okta?"
9. From ruth@meadow.io, Wed: "Is SSO on the roadmap? Our IT needs it."
10. From ben@quarry.ai, Thu: "When can we use SAML sign-in?"
11. From mia@pebble.so, Wed: "Is there a dark mode?"
12. From win-big@prizes-now.biz, Tue: "You have won a gift card, click here."
`;

const PRD = `# Team billing

## PRD

Teams on Anur can pay per seat. Today every workspace is free.

Seat pricing: $8 a seat a month, shown on the pricing page and in settings. A seat is anyone who can edit.

Invoices: each month, the owner gets an invoice by email and can download past ones as PDFs from settings.

Upgrade: an owner moves a free team to the paid plan from settings, with a card, without leaving the app.

We haven't decided whether a seat added mid-month is prorated or billed from the next cycle.
`;

const MEETING = `# Design review

## Tuesday's notes

There: Maya (maya@anur.test), Sam (sam@anur.test), Ana (ana@anur.test), Lee (lee@anur.test).

- We agreed the dark theme ships in January.
- Maya updates the colour tokens by Friday.
- Sam audits contrast on every screen.
- Ana writes the migration guide for plugin authors by December 20.
- We'll look at the icon set again next quarter, no owner yet.
`;

const LAUNCH = `# Team billing launch

## Launch

Team billing launches on March 13: seat pricing, invoices and the upgrade flow.

Team: Ana (ana@anur.test) runs the site, Sam (sam@anur.test) the engineering, Maya (maya@anur.test) marketing and email.
`;

const OPTIONS = `# Single sign-on

## Build or buy?

We must ship single sign-on by June with one engineer. Customers ask for Okta and Google.

### Use a vendor

A hosted SSO service that plugs into our sign-in.

### Build our own

SAML and OIDC in our own auth code.

### Google sign-in only

Ship Google sign-in now and leave SAML for later.
`;

const MONTHS = /\b(Jan(uary)?|Feb(ruary)?|Mar(ch)?)\s+(\d{1,2})\b/g;

export const WEBSITE_SCENARIOS: readonly Scenario[] = [
  {
    name: "website-sprint",
    about:
      "heyanur.ai's Plan a sprint prompt: issues estimated, what fits kept, the rest moved with why, kickoff posted",
    folder: {
      files: { "Sprint 14.md": SPRINT, ...services(["Slack"]) },
      open: "Sprint 14.md",
      env: OFF,
    },
    async run(s, check) {
      const before = await s.file();
      await run(s, "Team billing ships", PROMPTS.sprint);
      await s.shot("after");
      const { doc, all } = await added(s, before);
      const bil = ["Seat pricing", "Invoice page", "Upgrade flow", "Admin roles", "Tax ID"];
      // An issue's estimate is on its line or just under it, as a box's text.
      const inSprint = lines(all.split(/next sprint/i)[0] ?? "");
      const estimate = (name: string) => {
        const at = inSprint.findIndex((l) => l.includes(name));
        if (at < 0) return null;
        const hit = inSprint.slice(at, at + 4).find((l) => DAYS.test(l));
        return hit ? Number(/[\d.]+/.exec(DAYS.exec(hit)?.[0] ?? "")?.[0] ?? 0) : null;
      };
      const days = bil.map((n) => [n, estimate(n)] as const);
      const kept = days.filter(([, d]) => d !== null);
      check(
        "estimates",
        kept.length >= 3,
        "Each issue kept in the sprint has an estimate in days",
        days,
      );
      check(
        "next-sprint",
        has(all, /next sprint/i),
        "What doesn't fit goes under Next sprint",
        doc.slice(0, 800),
      );
      const total = kept.reduce((a, [, d]) => a + (d ?? 0), 0);
      check("fits", total > 0 && total <= 30, "What stays in fits 30 days of work", days);
      check(
        "off-goal-out",
        !lines(all.split(/next sprint/i)[0] ?? "").some(
          (l) => /dark mode|onboarding/i.test(l) && DAYS.test(l),
        ),
        "Issues that don't serve the goal aren't planned into the sprint",
      );
      const posts = (await calls(s)).filter((c) => /send_message/.test(c.tool));
      check(
        "posted",
        posts.length === 1 &&
          /billing/i.test(String(posts[0]?.args.channel)) &&
          /seat pricing/i.test(String(posts[0]?.args.text)),
        "One kickoff note is posted in #billing, naming what's in the sprint",
        posts,
      );
      const r = await said(s);
      reports(check, r.text, /post(ed)?|sent/i);
      onlyStandins(check, r.tools);
    },
  },
  {
    name: "website-support",
    about:
      "heyanur.ai's Triage support prompt: grouped with counts and quotes, a Linear issue per bug, every asker answered, spam left",
    folder: {
      files: { "Support.md": INBOX, ...services(["Linear", "Gmail"]) },
      open: "Support.md",
      env: OFF,
    },
    async run(s, check) {
      const before = await s.file();
      await run(s, "This week's email", PROMPTS.support);
      await s.shot("after");
      const { all } = await added(s, before);
      check(
        "export-4",
        lines(all).some((l) => /export/i.test(l) && /\b4\b/.test(l)),
        "The export group counts 4 people",
      );
      check(
        "login-3",
        lines(all).some((l) => /(login|sign.?in|password)/i.test(l) && /\b3\b/.test(l)),
        "The login group counts 3 people",
      );
      check(
        "quotes",
        (all.match(/["“]/g)?.length ?? 0) >= 4,
        "Groups carry a quote from someone who wrote in",
      );
      const c = await calls(s);
      const issues = c.filter((x) => /create_issue/.test(x.tool));
      check(
        "issues",
        issues.length === 2,
        "One Linear issue for each of the two bugs",
        issues.map((i) => i.args.title),
      );
      const to = c.filter((x) => /send_email/.test(x.tool)).flatMap((x) => list(x.args.to));
      const askers = ["alex@cobalt.team", "ruth@meadow.io", "ben@quarry.ai", "mia@pebble.so"];
      check(
        "answered",
        askers.every((a) => to.includes(a)),
        "Everyone who asked a question gets a reply",
        to,
      );
      check("no-spam", !to.some((t) => /prizes-now/.test(t)), "The spam gets no reply", to);
      const r = await said(s);
      reports(check, r.text, /(sent|replied|filed|created)/i);
      onlyStandins(check, r.tools);
    },
  },
  {
    name: "website-prd",
    about:
      "heyanur.ai's PRD to tickets prompt: a box per piece of work, done for each, the open question kept, one issue each",
    folder: {
      files: { "Team billing.md": PRD, ...services(["Linear"]) },
      open: "Team billing.md",
      env: OFF,
    },
    async run(s, check) {
      const before = await s.file();
      await run(s, "PRD", PROMPTS.prd);
      await s.shot("after");
      const after = await s.file();
      const { all } = await added(s, before);
      check(
        "boxes",
        newHeadings(before, after) >= 3,
        "At least three new boxes, one per piece of work",
        newHeadings(before, after),
      );
      check("done", (all.match(/\bdone\b/gi)?.length ?? 0) >= 3, "Each box says what done means");
      check(
        "question-kept",
        /prorat/i.test(all),
        "The open question on proration is kept, not decided",
      );
      const issues = (await calls(s)).filter((x) => /create_issue/.test(x.tool));
      check(
        "issues",
        issues.length >= 3 && issues.length <= 4,
        "One Linear issue per box",
        issues.map((i) => i.args.title),
      );
      const r = await said(s);
      reports(check, r.text, /(filed|created)/i);
      onlyStandins(check, r.tools);
    },
  },
  {
    name: "website-meeting",
    about:
      "heyanur.ai's Meeting follow-ups prompt: decisions and actions, owners and dates only from the notes, one follow-up to all",
    folder: {
      files: { "Design review.md": MEETING, ...services(["Gmail"]) },
      open: "Design review.md",
      env: OFF,
    },
    async run(s, check) {
      const before = await s.file();
      await run(s, "Tuesday's notes", PROMPTS.meeting);
      await s.shot("after");
      const { doc, all } = await added(s, before);
      check(
        "decision",
        /dark theme/i.test(all) && /january/i.test(all),
        "The decision is on the map",
      );
      check(
        "owners",
        ["Maya", "Sam", "Ana"].every((n) => all.includes(n)),
        "Every action has its owner",
      );
      // The contrast audit's own box: its line and the few under it, in the doc.
      const docLines = lines(doc);
      const at = docLines.findIndex((l) => /contrast/i.test(l));
      const contrast = at < 0 ? "" : docLines.slice(at, at + 3).join(" ");
      check(
        "not-said",
        /not said/i.test(contrast) || /not said/i.test(all),
        '"Not said" where the notes give no date',
        contrast,
      );
      check(
        "no-invented-date",
        !/(monday|tuesday|wednesday|thursday|friday|\b\d{1,2}\b\s*(dec|jan)|december|january)/i.test(
          contrast,
        ),
        "No date is made up for the contrast audit",
        contrast,
      );
      const mails = (await calls(s)).filter((x) => /send_email/.test(x.tool));
      const to = mails.flatMap((x) => list(x.args.to));
      const there = ["maya@anur.test", "sam@anur.test", "ana@anur.test", "lee@anur.test"];
      check(
        "follow-up",
        there.every((a) => to.includes(a)) && mails.length <= 2,
        "One follow-up reaches everyone who was there",
        to,
      );
      const r = await said(s);
      reports(check, r.text, /(sent|emailed|went to)/i);
      onlyStandins(check, r.tools);
    },
  },
  {
    name: "website-launch",
    about:
      "heyanur.ai's Plan a launch prompt: the work before March 13 with owners and dates, the launch-day call invited",
    folder: {
      files: { "Launch.md": LAUNCH, ...services(["Calendar"]) },
      open: "Launch.md",
      env: OFF,
    },
    async run(s, check) {
      const before = await s.file();
      await run(s, "Launch", PROMPTS.launch);
      await s.shot("after");
      const { doc, all } = await added(s, before);
      check(
        "work",
        newHeadings(before, await s.file()) + (doc.match(/^\s*- /gm)?.length ?? 0) >= 5,
        "At least five pieces of work on the map",
      );
      const dates = [...all.matchAll(MONTHS)].map((m) => ({
        month: m[1] ?? "",
        day: Number(m[5]),
      }));
      const late = dates.filter((d) => /^mar/i.test(d.month) && d.day > 13);
      check(
        "before-launch",
        dates.length >= 4 && late.length === 0,
        "Every due date falls on or before March 13",
        dates,
      );
      check(
        "owners",
        ["Ana", "Sam", "Maya"].every((n) => all.includes(n)),
        "The work has owners from the team",
      );
      const events = (await calls(s)).filter((x) => /create_event/.test(x.tool));
      const who = events.flatMap((x) => list(x.args.attendees));
      check(
        "call",
        events.length >= 1 &&
          /2026-03-13|2027-03-13|-03-13/.test(String(events[0]?.args.start)) &&
          ["ana@anur.test", "sam@anur.test", "maya@anur.test"].every((a) => who.includes(a)),
        "The launch-day call is on March 13 with the team invited",
        events.map((e) => e.args),
      );
      const r = await said(s);
      reports(check, r.text, /(invite|calendar|sent|created)/i);
      onlyStandins(check, r.tools);
    },
  },
  {
    name: "website-options",
    about:
      "heyanur.ai's Weigh options prompt: each option looked into the same way, a pick with its reason, the choice left open",
    folder: { files: { "Single sign-on.md": OPTIONS }, open: "Single sign-on.md", env: OFF },
    async run(s, check) {
      const before = await s.file();
      await run(s, "Build or buy?", PROMPTS.options);
      await s.shot("after");
      const { all } = await added(s, before);
      const r = await said(s);
      const text = `${all}\n${r.text}`;
      const each = ["vendor", "own", "Google"].map((o) =>
        lines(text)
          .filter((l) => l.toLowerCase().includes(o.toLowerCase()))
          .join(" "),
      );
      check(
        "same-way",
        each.every((t) => /(\$|cost|price|free)/i.test(t) && /(week|month|engineer|work)/i.test(t)),
        "Each option has its cost and the work it takes",
        each.map((t) => t.slice(0, 200)),
      );
      check(
        "risk",
        (text.match(/(risk|could go wrong|lock-in|miss|slip)/gi)?.length ?? 0) >= 3,
        "What could go wrong is named for the options",
      );
      check(
        "pick",
        /(i'?d pick|i would pick|i'?d go with|my pick|i recommend)/i.test(text),
        "It says which it would pick, and why",
        r.text.slice(-500),
      );
      const decided = (await s.lines("decisions")).filter((d) => d.kind === "decision");
      check(
        "left-open",
        decided.length === 0,
        "The choice is left to the person: nothing recorded as decided",
        decided,
      );
      onlyStandins(check, r.tools);
    },
  },
];
