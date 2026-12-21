import { describe, expect, it } from "vitest";
import {
  anurAppLink,
  anurLink,
  anurPathLink,
  githubRepoOf,
  readAnurLink,
  readAnurPathLink,
} from "./anur-link.ts";

const space = "0123456789abcdef0123456789abcdef";

describe("Anur links", () => {
  it("reads back what it copies, with a heading and the repo", () => {
    const link = {
      space,
      file: "company/fundraising/Village Global - Pitch Q&A.md",
      heading: "🚀 What traction do you have?",
      repo: "HiAnur/AnurObsidian",
    };
    const url = anurLink(link);
    expect(url.startsWith("https://spaces.heyanur.ai/open.html?space=")).toBe(true);
    expect(readAnurLink(url)).toEqual(link);
  });

  it("reads the anur://open its page hands the app", () => {
    const https = anurLink({ space, file: "plan.md", heading: null, repo: null });
    const app = `anur://open${https.slice(https.indexOf("?"))}`;
    expect(readAnurLink(app)).toEqual({ space, file: "plan.md", heading: null, repo: null });
  });

  it("copies the app's own link as what the https link's page hands the app", () => {
    const link = { space, file: "notes/Plan B.md", heading: "Next steps", repo: "HiAnur/Notes" };
    const https = anurLink(link);
    expect(anurAppLink(link)).toBe(`anur://open${https.slice(https.indexOf("?"))}`);
    expect(readAnurLink(anurAppLink(link))).toEqual(link);
  });

  it("takes no link to anywhere else, nor a path that climbs out of its home", () => {
    expect(readAnurLink("https://example.com/open.html?space=" + space + "&file=a.md")).toBeNull();
    expect(readAnurLink(`anur://open?space=${space}&file=../secret.md`)).toBeNull();
    expect(readAnurLink(`anur://open?space=${space}&file=a//b.md`)).toBeNull();
    expect(readAnurLink(`anur://open?space=nope&file=a.md`)).toBeNull();
    expect(readAnurLink("not a link")).toBeNull();
  });

  it("drops a repo that isn't owner/name", () => {
    expect(readAnurLink(`anur://open?space=${space}&file=a.md&repo=evil.com/x/y`)?.repo).toBeNull();
  });

  it("names a GitHub remote as owner/name", () => {
    expect(githubRepoOf("git@github.com:HiAnur/AnurObsidian.git")).toBe("HiAnur/AnurObsidian");
    expect(githubRepoOf("https://github.com/HiAnur/AnurObsidian")).toBe("HiAnur/AnurObsidian");
    expect(githubRepoOf("https://gitlab.com/a/b.git")).toBeNull();
  });
});

describe("Anur path links", () => {
  it("reads back a full path, on a Mac or Windows", () => {
    const mac = "/Users/sam/Notes/My Graph";
    expect(anurPathLink(mac)).toBe("anur://open?path=%2FUsers%2Fsam%2FNotes%2FMy%20Graph");
    expect(readAnurPathLink(anurPathLink(mac))).toBe(mac);
    expect(readAnurPathLink(anurPathLink("C:\\Users\\sam\\Plan.md"))).toBe(
      "C:\\Users\\sam\\Plan.md",
    );
  });

  it("takes no relative path, no path that climbs, and nothing but anur://open", () => {
    expect(readAnurPathLink("anur://open?path=Notes")).toBeNull();
    expect(readAnurPathLink(anurPathLink("/Users/sam/../root"))).toBeNull();
    expect(readAnurPathLink("https://spaces.heyanur.ai/open.html?path=%2Ftmp")).toBeNull();
    expect(readAnurPathLink("anur://open?space=x&file=a.md")).toBeNull();
  });

  it("isn't taken for a space link, nor a space link for it", () => {
    expect(readAnurLink(anurPathLink("/Users/sam/Notes"))).toBeNull();
  });
});
