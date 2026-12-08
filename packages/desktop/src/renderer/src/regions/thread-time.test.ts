import { describe, expect, it } from "vitest";
import { sentWhen } from "./thread-time.ts";

const NOW = Date.parse("2026-12-07T12:00:00.000Z");
const back = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("how long ago a message was sent", () => {
  it("says just now under a minute, then whole minutes and hours", () => {
    expect(sentWhen(back(20_000), NOW)).toBe("Just now");
    expect(sentWhen(back(MIN), NOW)).toBe("1 minute ago");
    expect(sentWhen(back(59 * MIN), NOW)).toBe("59 minutes ago");
    expect(sentWhen(back(HOUR), NOW)).toBe("1 hour ago");
    expect(sentWhen(back(23 * HOUR), NOW)).toBe("23 hours ago");
  });

  it("then days, weeks, months and years", () => {
    expect(sentWhen(back(DAY), NOW)).toBe("1 day ago");
    expect(sentWhen(back(6 * DAY), NOW)).toBe("6 days ago");
    expect(sentWhen(back(14 * DAY), NOW)).toBe("2 weeks ago");
    expect(sentWhen(back(45 * DAY), NOW)).toBe("1 month ago");
    expect(sentWhen(back(800 * DAY), NOW)).toBe("2 years ago");
  });
});
