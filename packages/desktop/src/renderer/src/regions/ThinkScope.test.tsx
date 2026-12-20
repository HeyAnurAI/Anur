import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SectionNode } from "@anur/core";
import { ScopeChip } from "./ThinkScope.tsx";

const section = { index: 0, path: ["Space"] } as unknown as SectionNode;
const chip = (value: "section" | "doc" | "folder", fileName: string | null) =>
  renderToStaticMarkup(
    <ScopeChip
      scope={{ value, folderName: "Space", docName: null, fileName, onChange: () => undefined }}
      section={section}
      disabled={false}
    />,
  );

describe("what a new chat is about, with a file open that has no map", () => {
  it("is that file, by its kind: the title and placeholder name it", () => {
    expect(chip("section", "New Tab.html")).toContain('<span class="truncate">This file</span>');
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
