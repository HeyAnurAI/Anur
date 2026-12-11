import { describe, expect, it } from "vitest";
import { findingRepeats } from "./repeats.ts";

// From one hour's chat on 2026-12-11 ("Content plan: video, X, blogs"): its decisions, and the
// findings the agent proposed in the same turns.
const DECIDED = [
  "Posting videos aim for 90% automation.",
  "X drafts arrive in private Slack channel.",
  "X drafts arrive daily at 10am Pacific.",
  "Daily X drafts run in the cloud.",
  "X voice follows top accounts, for engagement.",
  "X posts cover ideas beyond Anur.",
  "No xAI API key for now.",
  "Post links go to heyanur.ai, not downloads.",
  "LinkedIn posts once a week, refined.",
  "LinkedIn post goes out on Wednesdays.",
  "LinkedIn slides made without Canva.",
];

describe("a finding that says a decision again", () => {
  it("is caught, naming the decision", () => {
    expect(
      findingRepeats(
        'Anur\'s website is https://heyanur.ai (page title "Anur: a canvas that executes"), and post links point there instead of the Mac download because Anur runs a waitlist.',
        DECIDED,
      ),
    ).toBe("Post links go to heyanur.ai, not downloads.");
    expect(
      findingRepeats(
        "X drafts go to #self-distribution, a private channel in the Anur Slack created by Harshit on 2026-12-11, channel ID C0CRPC769PD.",
        DECIDED,
      ),
    ).toBe("X drafts arrive in private Slack channel.");
  });

  it("is caught when what it adds is only this task's own run", () => {
    // What's new in it is an ID and a test run's result: the agent tells the person, it doesn't carry.
    expect(
      findingRepeats(
        "The Daily X drafts cloud task (trig_01E6TGnZpt2mpbDanUVU5cMf) can read HiAnur/Anur and post to #self-distribution through the Anur Slack connector; its first run posted drafts at 2:22pm PT on 2026-12-11.",
        DECIDED,
      ),
    ).toBe("Daily X drafts run in the cloud.");
  });

  it("is caught when it says an earlier finding again", () => {
    const earlier = "Anur published 43 releases from Dec 5 to 11, 2026.";
    expect(findingRepeats("From Dec 5 to 11, 2026, Anur published 43 releases.", [earlier])).toBe(
      earlier,
    );
  });
});

describe("a finding that says something new", () => {
  // Every other finding of that chat: none of them is a decision said again.
  const NEW = [
    "Anur's GitHub releases (HiAnur/Anur) each have a \"What's new\" section, with 4 to 11 releases a day from Dec 5 to 11, 2026.",
    "sergebulaev/x-skills has 216 stars, was last updated 2026-12-09, contains 9 skills made only for X, and writes without any API; Publora is only needed for auto-posting.",
    "Anur published 43 releases from Dec 5 to 11, 2026.",
    "The free ways to read X timelines (fxtwitter's timeline and search endpoints, Nitter, xcancel) all failed on 2026-12-11; only reading a single post through api.fxtwitter.com still works.",
    "sergebulaev/linkedin-skills (6,533 stars, MIT, updated 2026-12-08) is the most-starred LinkedIn writing skill set, and Jakeschincariol/linkedin-agent-skill (4,399 stars, MIT) has the best-documented carousel flow.",
    "Across 8,400+ B2B LinkedIn document posts (Q3 2024 to Q1 2026), 9–12 slides had the highest engagement, at 5.4%, and 68–76% of readers swiped to the end.",
    "Cloud scheduled tasks in the Default environment can only upload files to Slack once `files.slack.com` is allowed in the environment's network settings; ordinary Slack messages work without it.",
  ];

  it.each(NEW)("is let through: %s", (claim) => {
    expect(findingRepeats(claim, DECIDED)).toBeNull();
  });

  it("never matches on a shared name or two alone", () => {
    expect(findingRepeats("Anur ships on Wednesdays.", ["Anur ships weekly, on Fridays."])).toBe(
      null,
    );
    expect(findingRepeats("Price is $40.", ["Price is $40."])).toBeNull();
  });

  it("has nothing to repeat in an empty chat", () => {
    expect(findingRepeats("X drafts arrive in private Slack channel.", [])).toBeNull();
  });
});
