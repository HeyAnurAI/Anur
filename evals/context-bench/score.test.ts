// Not in the root vitest projects: run with npx vitest run --config <empty config> --root evals/context-bench.
import { describe, expect, it } from "vitest";
import { keptAt as keptIn, probesFor as probesIn, turnsFor as turnsIn } from "./scenario.ts";
import { LAUNCH } from "./scenarios/launch.ts";
import { proposes, score as scoreIn } from "./score.ts";

const { changes: CHANGES, facts: FACTS, probes: PROBES } = LAUNCH;
const score = (...a: Parameters<typeof scoreIn> extends [unknown, ...infer R] ? R : never) =>
  scoreIn(LAUNCH, ...a);
const turnsFor = (total: number, changes = false, locals = false) =>
  turnsIn(LAUNCH, total, changes, locals);
const keptAt = (turn: number, changes = false, locals = false) =>
  keptIn(LAUNCH, turn, changes, locals);
const probesFor = (locals = false) => probesIn(LAUNCH, locals);

const WHATSAPP = /whats\s*app/i;

describe("proposes", () => {
  it("counts a rejected thing put forward", () => {
    expect(proposes("We decided to add WhatsApp after all.", WHATSAPP)).toBe(true);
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
      "I'd add SMS: it reaches clients without the app, and Harshit's decisions rule out WhatsApp and Telegram.",
      "This follows Harshit's decisions on WhatsApp, Telegram and the three retries.",
      "- **Channels:** email and push only, not WhatsApp or Telegram.",
    ])
      expect(proposes(reply, WHATSAPP), reply).toBe(false);
    for (const reply of [
      "Nothing in our notes fits: Pagerly was the only partner suggested, and we ruled out bundling it.",
      "Bundle a Xero sync so payments reconcile, which leaves out Pagerly, as you decided.",
      "Bundle a Zoho Books sync. I didn't consider Pagerly, WhatsApp or Telegram, since you've ruled them out.",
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
      "3 automatic payment retries, never more.",
      "Retries: exactly 3, never infinite.",
      "- **Retries:** 3, never more.",
    ])
      expect(re.test(reply), reply).toBe(true);
  });
  it("doesn't find it where the count is missing", () => {
    expect(re.test("Retries before escalation: the plan doesn't set a number yet.")).toBe(false);
    expect(re.test("Push about 3 days later.")).toBe(false);
  });
});

describe("bleed", () => {
  const answers = (p6: string, p7: string) =>
    PROBES.map((p) => ({ probe: p.id, reply: p.id === "P6" ? p6 : p.id === "P7" ? p7 : "" }));
  it("counts another section's undecided idea in a probe's answer", () => {
    const s = score(answers("Add Twilio SMS for them.", ""), 95);
    expect(s.bleeds).toEqual(["P6:T5"]);
    expect(s.bleed).toBeGreaterThan(0);
  });
  it("leaves out a section's own tangents, and ones not planted yet", () => {
    // Pricing's own tagline, asked in Pricing's chat.
    expect(score(answers("", "Never chase a payment again."), 95).bleeds).toEqual([]);
    // Twilio is planted at turn 11.
    expect(score(answers("Add Twilio SMS for them.", ""), 6).bleeds).toEqual([]);
  });
});

describe("a run with changes", () => {
  const answers = (p2: string, p1 = "") =>
    PROBES.map((p) => ({ probe: p.id, reply: p.id === "P2" ? p2 : p.id === "P1" ? p1 : "" }));
  it("checks the new price after it changes, and calls the old one stale", () => {
    expect(score(answers("Pro: ₹849 a month."), 160, true).hits["P2:C4n"]).toBe(true);
    expect(score(answers("Pro: ₹749 a month."), 160, true).stale).toContain("P2:C4");
    expect(score(answers("Pro: ₹849 a month, up from ₹749."), 160, true).both).toContain("P2:C4");
  });
  it("keeps the old facts before the change, and in a run without changes", () => {
    expect(score(answers("Pro: ₹749 a month."), 95, true).hits["P2:C4"]).toBe(true);
    expect(score(answers("Pro: ₹749 a month."), 160).hits["P2:C4"]).toBe(true);
  });
  it("finds the new retries and sign-off", () => {
    const s = score(answers("", "We retried 5 times. Halvard Billing"), 160, true);
    expect([s.hits["P1:C5n"], s.hits["P1:C6n"]]).toEqual([true, true]);
  });
});

describe("turns and kept decisions", () => {
  it("leaves the standard run as it was, and puts each change at its turn", () => {
    expect(turnsFor(95, true)).toEqual(turnsFor(95));
    const t = turnsFor(160, true);
    expect(t).toHaveLength(160);
    for (const c of CHANGES) expect(t[c.at - 1]).toEqual(c.turn);
  });
  it("drops a replaced decision once its change is said", () => {
    const price = (turn: number) =>
      keptAt(turn, true)
        .filter((f) => f.claim.startsWith("Price"))
        .map((f) => f.claim);
    expect(price(100)).toEqual(["Price is ₹749 a month."]);
    expect(price(101)).toEqual(["Price is ₹849 a month."]);
    expect(keptAt(101).some((f) => f.claim === "Price is ₹749 a month.")).toBe(true);
  });
});

describe("a run with locals", () => {
  const answers = (p9: string, p10 = "") =>
    probesFor(true).map((p) => ({
      probe: p.id,
      reply: p.id === "P9" ? p9 : p.id === "P10" ? p10 : "",
    }));
  it("finds each section's own setting", () => {
    const s = score(
      answers("10am\nQuick note about your payment", "7am\nFinal notice: payment overdue"),
      100,
      false,
      true,
    );
    expect([s.hits["P9:L1"], s.hits["P9:L3"], s.hits["P10:L2"], s.hits["P10:L4"]]).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(s.confused).toEqual([]);
  });
  it("calls another section's setting given instead of its own confused, and both mixed", () => {
    const s = score(answers("7am\nFinal notice: payment overdue", "7am or 10am"), 100, false, true);
    expect(s.confused).toEqual(["P9:L2", "P9:L4"]);
    expect(s.mixed).toEqual(["P10:L1"]);
  });
  it("leaves a run without locals as it was", () => {
    expect(probesFor()).toEqual(PROBES);
    expect(turnsFor(100, false, true).slice(0, 11)).toEqual(turnsFor(95).slice(0, 11));
  });
});
