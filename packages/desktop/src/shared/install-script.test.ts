import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { installScript } from "./install-script.ts";

describe("installScript", () => {
  it("is valid sh", () => {
    expect(() => execFileSync("sh", ["-n"], { input: installScript })).not.toThrow();
  });

  it("reads the version from the feed and installs that version's own DMG", () => {
    expect(installScript).toContain('curl -fsSL "$SITE/latest-mac.yml"');
    expect(installScript).toContain('dmg="Anur-$version-arm64.dmg"');
    expect(installScript).not.toContain("mac/Anur.dmg");
  });

  it("checks the checksum before it opens the disk image", () => {
    expect(installScript.indexOf("openssl dgst -sha512")).toBeLessThan(
      installScript.indexOf("hdiutil attach"),
    );
  });

  it("runs nothing until the whole script has arrived", () => {
    expect(installScript.trimEnd().endsWith('main "$@"')).toBe(true);
  });

  it("leaves no template placeholder behind", () => {
    expect(installScript).toContain('"${ANUR_INSTALL_DIR:-/Applications}"');
    expect(installScript).toContain('SITE="https://apps.heyanur.ai"');
  });
});
