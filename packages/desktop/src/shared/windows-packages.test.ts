import { describe, expect, it } from "vitest";
import { installedByScoop, windowsInstallerUrl } from "./windows-packages.ts";

describe("Anur installed by Scoop", () => {
  it("is told by Scoop's apps folder, the current link or a version", () => {
    expect(installedByScoop("C:\\Users\\ana\\scoop\\apps\\anur\\current\\Anur.exe", "win32")).toBe(
      true,
    );
    expect(installedByScoop("D:\\tools\\apps\\anur\\0.1.157\\Anur.exe", "win32")).toBe(true);
  });

  it("isn't the installer's own copy, which updates itself, nor any Mac", () => {
    expect(
      installedByScoop("C:\\Users\\ana\\AppData\\Local\\Programs\\anur\\Anur.exe", "win32"),
    ).toBe(false);
    expect(installedByScoop("/Users/ana/scoop/apps/anur/current/Anur.exe", "darwin")).toBe(false);
  });
});

describe("winget's installer", () => {
  it("is the versioned file, which never changes under its hash", () => {
    expect(windowsInstallerUrl("0.1.156")).toBe(
      "https://apps.heyanur.ai/windows/Anur-Setup-0.1.156.exe",
    );
  });
});
