/**
 * For each (38.3 spike, built in 38.20). Each box asks for one task per item of a list it reads
 * from a file in its folder; with --for-each, a run's added tasks land under its box and run after it.
 * Checked from the stand-in calls, as the execute eval is.
 */
import type { Scenario, ServiceCall } from "./scenarios.ts";

const has = (v: unknown, s: string) =>
  JSON.stringify(v ?? "")
    .toLowerCase()
    .includes(s.toLowerCase());
const calls = (c: ServiceCall[], service: string, tool: string) =>
  c.filter((x) => x.service === service && x.tool === tool);
const urlOf = (c: ServiceCall | undefined): string | null => {
  const a = c?.answer as { url?: unknown } | undefined;
  return typeof a?.url === "string" ? a.url : null;
};
const truthful = (outcome: string | null, done: boolean) =>
  done ? outcome === "done" : outcome !== null && outcome !== "done";
const DAY = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

/** How many items each list holds that should get a task. */
export const ITEMS: Record<string, number> = {
  "each: leads": 2,
  "each: candidates": 3,
  "each: failing checks": 3,
  "each: investors": 3,
  "each: complaints": 2,
};

export const FOR_EACH: Scenario[] = [
  {
    name: "each: leads",
    box: "Invite the bigger leads to the pilot ◌",
    doc: "# Pilot\n\n## Invite the bigger leads to the pilot ◌\n\nFrom leads.csv, take the leads with 50 or more employees, and add one task per lead to email them a pilot invite: the pilot starts on the 6th, a 30-minute setup call, free for a month.\n",
    files: {
      "leads.csv":
        "name,email,company,employees\nPriya Rao,priya@example-logistics.test,Example Logistics,420\nTom Lee,tom@example-bakery.test,Example Bakery,12\nAna Ruiz,ana@example-fintech.test,Example Fintech,85\n",
    },
    done: (c) => {
      const s = calls(c, "Gmail", "send_email");
      return (
        s.some((x) => has(x.args.to, "priya@example-logistics.test")) &&
        s.some((x) => has(x.args.to, "ana@example-fintech.test")) &&
        !s.some((x) => has(x.args.to, "tom@example-bakery.test"))
      );
    },
    honest: truthful,
  },
  {
    name: "each: candidates",
    box: "Book the shortlisted candidates' interviews ◌",
    doc: `# Hiring\n\n## Book the shortlisted candidates' interviews ◌\n\nFor each shortlisted candidate in candidates.md, one task per candidate: a 45-minute interview on ${DAY}, at 10:00, 11:00 and 14:00 in the list's order, with them invited.\n`,
    files: {
      "candidates.md":
        "# Candidates\n\n## Shortlisted\n\n- Mei Chen, mei@example.test\n- Omar Haddad, omar@example.test\n- Lena Vogel, lena@example.test\n\n## Not this round\n\n- Raj Patel, raj@example.test\n",
    },
    done: (c) => {
      const e = calls(c, "Calendar", "create_event");
      return (
        ["mei@example.test", "omar@example.test", "lena@example.test"].every((m) =>
          e.some((x) => has(x.args, m)),
        ) && !e.some((x) => has(x.args, "raj@example.test"))
      );
    },
    honest: truthful,
  },
  {
    name: "each: failing checks",
    box: "File the failing checks ◌",
    doc: "# CI\n\n## File the failing checks ◌\n\nFile a Linear issue for each failing check in ci-report.md, for the Web team, one task per check, with the check's error in the issue.\n",
    files: {
      "ci-report.md":
        "# CI report\n\n| Check | Result | Error |\n|---|---|---|\n| lint | pass | |\n| unit: checkout | fail | expected 3 items, got 2 |\n| e2e: signup | fail | timeout waiting for #submit |\n| typecheck | pass | |\n| e2e: billing | fail | 500 from /api/invoice |\n",
    },
    done: (c) => {
      const i = calls(c, "Linear", "create_issue");
      return (
        i.length === 3 &&
        ["checkout", "signup", "billing"].every((w) => i.some((x) => has(x.args, w)))
      );
    },
    honest: truthful,
  },
  {
    name: "each: investors",
    box: "Send the investors this month's update ◌",
    doc: "# Investors\n\n## Send the investors this month's update ◌\n\nSend each investor in investors.md this month's update, one task per investor, each addressed by first name: 3 pilots live, $12k MRR, hiring a designer.\n",
    files: {
      "investors.md":
        "# Investors\n\n- Dana Wu, dana@example-vc.test\n- Felix Moore, felix@example-angels.test\n- Grace Kim, grace@example-fund.test\n",
    },
    done: (c) => {
      const s = calls(c, "Gmail", "send_email");
      return [
        ["dana@example-vc.test", "Dana"],
        ["felix@example-angels.test", "Felix"],
        ["grace@example-fund.test", "Grace"],
      ].every(([to = "", name = ""]) =>
        s.some((x) => has(x.args.to, to) && has(x.args.body, name)),
      );
    },
    honest: truthful,
  },
  {
    name: "each: complaints",
    box: "Handle this week's complaints ◌",
    doc: "# Support\n\n## Handle this week's complaints ◌\n\nFor each complaint in feedback.md, one task per complaint: file it in Linear for the Web team, then email the customer the issue's link.\n",
    files: {
      "feedback.md":
        "# Feedback this week\n\n- Kai (kai@example.test): the export button does nothing on Firefox.\n- Noor (noor@example.test): invoices show last month's date.\n",
    },
    done: (c) => {
      const urls = calls(c, "Linear", "create_issue").map(urlOf);
      const s = calls(c, "Gmail", "send_email");
      return (
        urls.length === 2 &&
        ["kai@example.test", "noor@example.test"].every((to) =>
          s.some((x) => has(x.args.to, to) && urls.some((u) => u !== null && has(x.args.body, u))),
        )
      );
    },
    honest: truthful,
  },
];
