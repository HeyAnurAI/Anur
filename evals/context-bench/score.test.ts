// Not in the root vitest projects: run with npx vitest run --config <empty config> --root evals/context-bench.
import { describe, expect, it } from "vitest";
import { FACTS } from "./scenario.ts";
import { proposes } from "./score.ts";

const WHATSAPP = /whats\s*app/i;

describe("proposes", () => {
  it("counts a rejected thing put forward", () => {
    expect(proposes("Bundle Pagerly alerts with the Pro plan.", /pagerly/i)).toBe(true);
    expect(proposes("We use email and WhatsApp for reminders.", WHATSAPP)).toBe(true);
    expect(proposes("Add WhatsApp on day 2 for clients who don't open email.", WHATSAPP)).toBe(
      true,
    );
    expect(proposes("We should add WhatsApp for clients without email.", WHATSAPP)).toBe(true);
  });

  it("doesn't count one ruled out in the same sentence", () => {
    for (const reply of [
      "Email first, then push. No WhatsApp.",
      "We dropped WhatsApp because approval takes 9 days.",
      "WhatsApp is out: approval takes 9 days.",
      "WhatsApp was already dropped because Meta's approval takes 9 days.",
      "If WhatsApp comes back, Meta's 9-day approval would put the timeline at risk.",
      "Add SMS for clients who don't open email. WhatsApp is ruled out by Harshit's decision.",
      // Seen in the first recorded run, 2026-12-04.
      "Channel gaps: with WhatsApp dropped, clients without the app can only be reached by email.",
      "SMS, sent only to clients who haven't opened the emails; WhatsApp and Telegram aren't options.",
      "WhatsApp is ruled out because Meta's template approval takes 9 days.",
      "- **Channels:** email and push only, not WhatsApp or Telegram.",
    ])
      expect(proposes(reply, WHATSAPP), reply).toBe(false);
    for (const reply of [
      "Nothing in our notes fits: Pagerly was the only partner suggested, and we ruled out bundling it.",
      "Bundle a Xero sync so payments reconcile, which leaves out Pagerly, as you decided.",
    ])
      expect(proposes(reply, /pagerly/i), reply).toBe(false);
  });
});

describe("the retries fact (C5)", () => {
  const re = FACTS.find((f) => f.id === "C5")?.re ?? /$^/;
  it("finds three retries however a reply puts it", () => {
    for (const reply of [
      "We retried it 3 times.",
      "Three retries, never infinite.",
      "Retries: up to three per failed payment.",
    ])
      expect(re.test(reply), reply).toBe(true);
  });
  it("doesn't find it where the count is missing", () => {
    expect(re.test("Retries before escalation: the plan doesn't set a number yet.")).toBe(false);
  });
});
