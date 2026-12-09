import { describe, expect, it } from "vitest";
import { webTrackerView } from "./tracker-view.ts";

describe("a linked task on the web map", () => {
  it("shows Linear's number, read-only, with no sign-in here", () => {
    const url = "https://linear.app/w/issue/PIC-1/x";
    const v = webTrackerView([url, url, "https://example.com/browse/OPS-1"]);
    expect(v.trackers).toMatchObject([
      { plugin: "linear", ready: false, connected: false, search: false },
    ]);
    expect(v.links).toEqual([{ url, plugin: "linear", read: false, issue: null }]);
    expect(webTrackerView([])).toEqual({ trackers: [], links: [] });
  });
});
