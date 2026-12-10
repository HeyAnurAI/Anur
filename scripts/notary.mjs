/**
 * Notarising, for Anur's release and Anur Connect's: the App Store Connect API key
 * ("Anur Notarisation", Developer role, team D3YY6RV4C3), read from AWS Secrets
 * Manager (`anur/notary-key` in aws-anur) at release time, so any Mac or shell
 * signed in to AWS can notarise; nothing lives in the Keychain. The key is written
 * to a folder only this user can read, and removed when the release ends, however
 * it ends.
 *
 *   import { notaryKey } from "../../../scripts/notary.mjs";
 *   const notary = notaryKey(awsEnv);
 *   run("xcrun", ["notarytool", "submit", file, ...notary.args, "--wait"]);
 *   process.env = { ...process.env, ...notary.env }; // for electron-builder
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const NOTARY_SECRET = "anur/notary-key";

/** The key from Secrets Manager, ready for notarytool and electron-builder; throws with why it couldn't be read. */
export function notaryKey(awsEnv) {
  let raw;
  try {
    raw = execFileSync(
      "aws",
      [
        "secretsmanager",
        "get-secret-value",
        "--region",
        "us-east-1",
        "--secret-id",
        NOTARY_SECRET,
        "--query",
        "SecretString",
        "--output",
        "text",
      ],
      { env: awsEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch {
    throw new Error(
      `Couldn't read ${NOTARY_SECRET} from AWS Secrets Manager. Sign in (aws sso login --profile aws-anur), or see docs/releasing.md for putting the key there.`,
    );
  }
  const { keyId, issuerId, key } = JSON.parse(raw);
  if (!keyId || !issuerId || !key?.includes("PRIVATE KEY"))
    throw new Error(`${NOTARY_SECRET} isn't {keyId, issuerId, key}: see docs/releasing.md.`);
  const dir = mkdtempSync(path.join(tmpdir(), "anur-notary-"));
  const file = path.join(dir, `AuthKey_${keyId}.p8`);
  writeFileSync(file, key, { mode: 0o600 });
  const done = () => {
    rmSync(dir, { recursive: true, force: true });
  };
  // Gone when the release ends: finished, failed or stopped.
  process.on("exit", done);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      done();
      process.exit(1);
    });
  return {
    args: ["--key", file, "--key-id", keyId, "--issuer", issuerId],
    /** What electron-builder notarises with (its notarize: true). */
    env: { APPLE_API_KEY: file, APPLE_API_KEY_ID: keyId, APPLE_API_ISSUER: issuerId },
    done,
  };
}
