import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PAGE_POLICY, PAGE_SCHEME, WebPages, isWebPage } from "./web-page.ts";

function folder() {
  const root = mkdtempSync(path.join(tmpdir(), "anur-pages-"));
  const put = (rel: string, text = "x") => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  };
  put("mocks/Mock - Smart Map.html", "<h1>Mock</h1>");
  put("mocks/shot.png");
  put("mocks/style.css");
  put("mocks/app.js");
  put("deck/slides/cover.htm");
  put("notes.md");
  put("secrets.txt");
  put(".env", "KEY=1");
  put(".anur/docs/d1/ids/dev.jsonl");
  put(".git/config");
  return root;
}

describe("a folder's HTML pages", () => {
  it("gives a page an address that names neither the folder nor the Mac", () => {
    const root = folder();
    const pages = new WebPages();
    const url = pages.open(root, "mocks/Mock - Smart Map.html");
    expect(url).toMatch(/^anur-page:\/\/[0-9a-f]{24}\/mocks\/Mock%20-%20Smart%20Map\.html$/);
    expect(url).not.toContain(path.basename(root));
    // One address per folder, so a page's own files sit beside it.
    expect(new URL(pages.open(root, "deck/slides/cover.htm")).hostname).toBe(new URL(url).hostname);
    expect(new URL(new WebPages().open(root, "notes.html")).hostname).not.toBe(
      new URL(url).hostname,
    );
    expect(isWebPage("a/B.HTML")).toBe(true);
    expect(isWebPage("a/b.html.md")).toBe(false);
  });

  it("serves the page and what sits in the folder with it", async () => {
    const root = folder();
    const pages = new WebPages();
    const at = (rel: string) => pages.fileFor(new URL(rel, pages.open(root, "mocks/x.html")).href);
    expect(await at("Mock%20-%20Smart%20Map.html")).toMatchObject({
      type: "text/html; charset=utf-8",
      page: true,
    });
    expect(await at("shot.png")).toMatchObject({ type: "image/png", page: false });
    expect(await at("style.css")).toMatchObject({ type: "text/css; charset=utf-8" });
    expect(await at("app.js")).toMatchObject({ type: "text/javascript; charset=utf-8" });
    // Another page of the folder, as a deck's next slide.
    expect(await at("../deck/slides/cover.htm")).toMatchObject({ page: true });
  });

  it("serves nothing else: not other kinds, hidden files, or anything outside the folder", async () => {
    const root = folder();
    const outside = mkdtempSync(path.join(tmpdir(), "anur-pages-out-"));
    writeFileSync(path.join(outside, "private.png"), "x");
    symlinkSync(path.join(outside, "private.png"), path.join(root, "mocks", "linked.png"));
    symlinkSync(outside, path.join(root, "mocks", "out"));
    const pages = new WebPages();
    const base = pages.open(root, "mocks/x.html");
    const host = new URL(base).hostname;
    const at = (p: string) => pages.fileFor(`${PAGE_SCHEME}://${host}/${p}`);
    // Kinds a page has no use for.
    expect(await at("notes.md")).toBeNull();
    expect(await at("secrets.txt")).toBeNull();
    // Hidden files and folders, however they're spelled.
    expect(await at(".env")).toBeNull();
    expect(await at(".git/config")).toBeNull();
    expect(await at(".anur/docs/d1/ids/dev.jsonl")).toBeNull();
    expect(await at("%2Eenv")).toBeNull();
    // Out of the folder: by steps up, an encoded slash, or a link on disk.
    expect(await at("mocks/%2E%2E/%2E%2E/etc/hosts.html")).toBeNull();
    expect(await at("mocks/..%2F..%2Fshot.png")).toBeNull();
    expect(await at("mocks/linked.png")).toBeNull();
    expect(await at("mocks/out/private.png")).toBeNull();
    // Missing, a folder, another scheme, an address nobody gave out.
    expect(await at("mocks/none.png")).toBeNull();
    expect(await at("mocks")).toBeNull();
    expect(await pages.fileFor(`https://${host}/mocks/shot.png`)).toBeNull();
    expect(
      await pages.fileFor(`${PAGE_SCHEME}://0123456789abcdef01234567/mocks/shot.png`),
    ).toBeNull();
    expect(await pages.fileFor("not a url")).toBeNull();
    // The one beside them is still served: the refusals above aren't the folder being unreadable.
    expect(await at("mocks/shot.png")).not.toBeNull();
  });

  it("sends a policy that lets nothing in from, or out to, the network", () => {
    expect(PAGE_POLICY).toContain("default-src 'none'");
    expect(PAGE_POLICY).toContain("sandbox allow-scripts");
    expect(PAGE_POLICY).not.toMatch(/https?:|\*|connect-src|allow-same-origin|allow-top/);
  });
});
