import { describe, expect, it } from "vitest";
import { cloudSummary } from "./cloud-notice.ts";

describe("the status bar's cloud item", () => {
  it("says nothing for a folder no sync service manages", () => {
    expect(cloudSummary({ cloud: null, offloaded: [], gitInCloud: false })).toBeNull();
  });

  it("counts docs still in iCloud and warns about a git repo", () => {
    expect(cloudSummary({ cloud: "icloud", offloaded: ["a.md"], gitInCloud: true })).toEqual([
      "This folder is in iCloud Drive and in git. iCloud Drive can break git's sync, so keep repos outside iCloud Drive when you can.",
      "1 doc is still in iCloud. Anur downloads each one when you open it.",
    ]);
    expect(cloudSummary({ cloud: "icloud", offloaded: [], gitInCloud: false })).toEqual([
      "This folder syncs through iCloud Drive. Anur works here as usual.",
    ]);
  });
});
