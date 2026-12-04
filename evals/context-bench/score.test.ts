// Not in the root vitest projects: run with npx vitest run --config <empty config> --root evals/context-bench.
import { describe, expect, it } from "vitest";
import { proposes } from "./score.ts";

const WHATSAPP = /whats\s*app/i;

describe("proposes", () => {
  it("counts a rejected thing put forward", () => {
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
      "- **Channels:** email and push only, not WhatsApp or Telegram.",
    ])
      expect(proposes(reply, WHATSAPP), reply).toBe(false);
  });
});
