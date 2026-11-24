import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ autoUpdater: {} }));
vi.mock("electron-updater", () => ({ default: { autoUpdater: {} } }));
const { feedFor, reasonOf } = await import("./updater.ts");

describe("update errors", () => {
  it("say no connection when the Mac is offline, else blame the server", () => {
    expect(reasonOf(new Error("net::ERR_INTERNET_DISCONNECTED"))).toBe("no connection");
    expect(reasonOf(new Error("getaddrinfo ENOTFOUND do7t8q39ulre5.cloudfront.net"))).toBe(
      "no connection",
    );
    expect(reasonOf(new Error("HttpError: 403 Forbidden"))).toBe("the update server didn't answer");
  });
});

describe("where updates are", () => {
  it("is each system's own place: the Mac's beside its DMG, Windows' beside its installer", () => {
    expect(feedFor("darwin")).toBe("https://spaces.hianur.com/");
    expect(feedFor("win32")).toBe("https://apps.heyanur.ai/windows/");
  });
});
