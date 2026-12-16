#!/usr/bin/env node
/**
 * Uploads the curl install script (src/shared/install-script.ts) to
 * https://apps.heyanur.ai/install.sh: `pnpm release:curl`. `pnpm release` runs it
 * with the Mac app. It reads the newest version from the feed itself, so it only
 * changes when the script does; it does nothing if the live copy is the same.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { INSTALL_SCRIPT_KEY, SITE, installScript } from "../src/shared/install-script.ts";

const BUCKET = "anur-releases";
const DISTRIBUTION = "EVKBSGJARHF1U";
const AWS = { ...process.env, AWS_PROFILE: "aws-anur" };

console.log(`\n▸ curl install: ${SITE}/${INSTALL_SCRIPT_KEY}`);
const live = await fetch(`${SITE}/${INSTALL_SCRIPT_KEY}`, { cache: "no-store" })
  .then((r) => (r.ok ? r.text() : null))
  .catch(() => null);
if (live === installScript) {
  console.log("  Already live; nothing to do.");
  process.exit(0);
}

const dir = mkdtempSync(path.join(tmpdir(), "anur-install-"));
try {
  const file = path.join(dir, INSTALL_SCRIPT_KEY);
  writeFileSync(file, installScript);
  execFileSync(
    "aws",
    [
      "s3",
      "cp",
      file,
      `s3://${BUCKET}/${INSTALL_SCRIPT_KEY}`,
      "--content-type",
      "text/x-shellscript; charset=utf-8",
      "--cache-control",
      "public, max-age=300",
    ],
    { env: AWS, stdio: "inherit" },
  );
  execFileSync(
    "aws",
    [
      "cloudfront",
      "create-invalidation",
      "--distribution-id",
      DISTRIBUTION,
      "--paths",
      `/${INSTALL_SCRIPT_KEY}`,
    ],
    { env: AWS, stdio: "ignore" },
  );
  console.log(`  ✓ Live: curl -fsSL ${SITE}/${INSTALL_SCRIPT_KEY} | sh`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
