import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cookieUnder, signedIn, siteOf, VisitStore } from "./sites.ts";

describe("siteOf", () => {
  it("keeps the site a host belongs to", () => {
    expect(siteOf("app.linear.app")).toBe("linear.app");
    expect(siteOf("www.notion.so")).toBe("notion.so");
    expect(siteOf("github.com")).toBe("github.com");
    expect(siteOf("www.bbc.co.uk")).toBe("bbc.co.uk");
    expect(siteOf("127.0.0.1")).toBe("127.0.0.1");
  });
});

describe("cookieUnder", () => {
  it("matches the site and its subdomains, never a name that only ends the same", () => {
    expect(cookieUnder(".linear.app", "linear.app")).toBe(true);
    expect(cookieUnder("app.linear.app", "linear.app")).toBe(true);
    expect(cookieUnder("notlinear.app", "linear.app")).toBe(false);
    expect(cookieUnder(".app", "linear.app")).toBe(false);
  });
});

describe("signedIn", () => {
  it("lists visited sites that still hold a cookie, newest first", () => {
    const visits = {
      "linear.app": { origins: ["https://linear.app"], at: 1 },
      "github.com": { origins: ["https://github.com"], at: 3 },
      "example.com": { origins: ["https://example.com"], at: 2 },
    };
    expect(signedIn(visits, [".linear.app", "github.com", "ads.tracker.net"])).toEqual([
      { site: "github.com", at: 3 },
      { site: "linear.app", at: 1 },
    ]);
  });

  it("leaves out a site whose cookies were only set from another visit", () => {
    expect(signedIn({}, [".tracker.net"])).toEqual([]);
  });
});

describe("VisitStore", () => {
  it("keeps each site's origins on this Mac, and forgets one or all", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "visits-"));
    const store = new VisitStore(dir);
    await store.note("https://linear.app/anur/issue/PIC-1", 10);
    await store.note("https://app.linear.app/x", 20);
    await store.note("file:///etc/passwd", 30);
    await store.note("not a url", 40);
    expect(await new VisitStore(dir).all()).toEqual({
      "linear.app": { origins: ["https://linear.app", "https://app.linear.app"], at: 20 },
    });
    expect(await store.remove("linear.app")).toEqual({
      origins: ["https://linear.app", "https://app.linear.app"],
      at: 20,
    });
    expect(JSON.parse(await readFile(path.join(dir, "web-sites.json"), "utf8"))).toEqual({});
    await store.note("https://github.com", 50);
    await store.clear();
    expect(await new VisitStore(dir).all()).toEqual({});
  });
});
