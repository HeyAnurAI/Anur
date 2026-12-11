import { describe, expect, it } from "vitest";
import { FOLDER_DOC } from "@anur/core";
import { chatsOfBox } from "./file-chats.ts";

type Chat = { id: string; about?: string };
const space: Chat = { id: "space" };
const drawing: Chat = { id: "drawing", about: "design/flow.excalidraw.md" };
const site: Chat = { id: "site", about: "https://example.com/pricing" };
const all = [space, drawing, site];

describe("whose chats the panel lists", () => {
  it("lists only a file's own chats while it's open and picked", () => {
    expect(chatsOfBox(all, FOLDER_DOC, "design/flow.excalidraw.md")).toEqual([drawing]);
    expect(chatsOfBox(all, FOLDER_DOC, "https://example.com/pricing")).toEqual([site]);
    expect(chatsOfBox(all, FOLDER_DOC, "other.png")).toEqual([]);
  });

  it("lists the space's own chats, those with no file and those from before files were kept, on the whole space", () => {
    expect(chatsOfBox(all, FOLDER_DOC, null)).toEqual([space]);
  });

  it("leaves a doc's chats as they are", () => {
    expect(chatsOfBox(all, "plan.md", null)).toEqual(all);
  });
});
