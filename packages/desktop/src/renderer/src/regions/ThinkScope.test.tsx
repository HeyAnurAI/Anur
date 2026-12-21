import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SectionNode } from "@anur/core";
import { ScopeChip, ScopeMenu, type Scope, type ScopeChoice } from "./ThinkScope.tsx";

const node = (index: number, ...path: string[]) => ({ index, path }) as unknown as SectionNode;
const section = node(0, "Space");
const chip = (value: Scope, fileName: string | null) =>
  renderToStaticMarkup(
    <ScopeChip
      scope={{
        value,
        folderName: "Space",
        docName: null,
        fileName,
        box: null,
        onChange: () => undefined,
      }}
      section={section}
      disabled={false}
    />,
  );

describe("what a new chat is about, with a file open that has no map", () => {
  it("is that file, by its name", () => {
    expect(chip("section", "New Tab.html")).toContain('<span class="truncate">New Tab.html</span>');
  });

  it("is the whole space when that's picked", () => {
    expect(chip("folder", "New Tab.html")).toContain(
      '<span class="truncate">The whole space</span>',
    );
  });

  it("is the whole space with no file open", () => {
    expect(chip("section", null)).not.toContain("New Tab.html");
  });
});

describe("the menu of what a new chat is about", () => {
  const title = node(0, "Launch");
  const pricing = node(2, "Launch", "Pricing");
  /** The menu's rows: name, detail, and whether it's the one chosen or can't be. */
  const menu = (value: Scope, box: SectionNode | null, more: Partial<ScopeChoice> = {}) => {
    const html = renderToStaticMarkup(
      <ScopeMenu
        scope={{
          value,
          folderName: "Space",
          docName: "Launch",
          box,
          onChange: () => undefined,
          ...more,
        }}
        onPick={() => undefined}
      />,
    );
    return [...html.matchAll(/<button(.*?)>(.*?)<\/button>/g)].map(([, attrs = "", body = ""]) => {
      const words = body
        .replace(/<[^>]+>/g, "|")
        .split("|")
        .filter(Boolean);
      return [
        words.join(": "),
        ...(attrs.includes('aria-checked="true"') ? ["chosen"] : []),
        ...(attrs.includes("disabled") ? ["off"] : []),
      ].join(", ");
    });
  };

  it("offers the picked box whichever is chosen now", () => {
    expect(menu("section", pricing)).toEqual([
      "This section: Pricing, chosen",
      "This doc: Launch",
      "The whole space: Space",
    ]);
    expect(menu("doc", pricing)).toEqual([
      "This section: Pricing",
      "This doc: Launch, chosen",
      "The whole space: Space",
    ]);
    expect(menu("folder", pricing)).toEqual([
      "This section: Pricing",
      "This doc: Launch",
      "The whole space: Space, chosen",
    ]);
  });

  it("leaves the section out on the title, which is the whole doc", () => {
    const onDoc = ["This doc: Launch, chosen", "The whole space: Space"];
    expect(menu("section", title)).toEqual(onDoc);
    expect(menu("doc", title)).toEqual(onDoc);
    expect(menu("folder", title)).toEqual(["This doc: Launch", "The whole space: Space, chosen"]);
  });

  it("offers only the space with no doc open", () => {
    expect(menu("folder", null, { docName: null })).toEqual([
      "This doc, off",
      "The whole space: Space, chosen",
    ]);
  });

  it("offers a file with no map, or the space", () => {
    const file = { docName: null, fileName: "Deck.html" };
    expect(menu("section", null, file)).toEqual([
      "This file: Deck.html, chosen",
      "The whole space: Space",
    ]);
  });
});
