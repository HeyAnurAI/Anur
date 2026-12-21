# Releasing Anur

Two apps come from one code:

- **Anur**: the signed release people install. Bundle id `ai.heyanur.anur-desktop`, data in `~/Library/Application Support/Anur Desktop`. Updates itself from the feed below.
- **Anur Dev**: what `pnpm dev` runs and `pnpm package` builds (unsigned, `dist/`). Bundle id `ai.heyanur.anur-desktop.dev`, data in `~/Library/Application Support/Anur Dev`. Never updates itself.

Only the name, data folder, bundle id and updates differ. Both share folder locks, so they can't both open one folder.

## Cutting a release

Releases happen only when someone runs the release command; a commit or a merge never releases. From a clean checkout at `origin/main`:

```bash
git checkout --detach origin/main
pnpm --filter @anur/desktop release 0.1.0
```

It runs the checks, builds the app for Apple silicon (not Intel), signs it with the team's Developer ID, notarises and staples the app and the DMG, uploads them and `latest-mac.yml` to S3, tags `v0.1.0` and makes a GitHub release with the changes since the last tag.

It needs AWS signed in, on any Mac and in any shell:

```bash
aws sso login --profile aws-anur
```

Notarising uses the App Store Connect API key "Anur Notarisation" (Developer role), kept in AWS Secrets Manager as `anur/notary-key` (`{keyId, issuerId, key}`, the key being the `.p8`'s text). `scripts/notary.mjs` reads it at release time, writes it to a folder only you can read and removes it when the release ends; Anur Connect's release uses it too. Nothing is kept in the Keychain. To replace the key, generate a new one in App Store Connect (Users and Access → Integrations → Team Keys, Developer access), put it in the secret, then revoke the old one:

```bash
python3 -c 'import json,sys; print(json.dumps({"keyId":"<KEY ID>","issuerId":"<ISSUER ID>","key":open(sys.argv[1]).read()}))' ~/Downloads/AuthKey_<KEY ID>.p8 | AWS_PROFILE=aws-anur aws secretsmanager put-secret-value --region us-east-1 --secret-id anur/notary-key --secret-string file:///dev/stdin && rm ~/Downloads/AuthKey_<KEY ID>.p8
```

## Windows

Windows is built from `main`, by the same `pnpm release`: after the Mac app is out, it builds the Windows installer on the Mac from the same commit, at the same version. If the Windows step fails, the Mac release stands, the web map still goes out, and the command ends with an error naming the line to run again:

```bash
pnpm release:win 0.1.0
```

That releases Windows alone, at a version the Mac app already has, from a checkout with no changes. It builds the installer, unsigned, and uploads it to the bucket the Mac release uses (`anur-releases`, behind the CloudFront distribution the release scripts name as `DISTRIBUTION`), under `windows/`:

- `AnurSetup.exe`: always the newest; the link heyanur.ai gives out.
- `Anur-Setup-<version>.exe` and its `.blockmap`: that version, kept.
- `latest.yml`: the feed a Windows app checks, on the same schedule as the Mac's. An update installs when Anur quits, or on Restart to update.

`pnpm --filter @anur/desktop release:win 0.1.0 --build-only` builds into `packages/desktop/dist/` and uploads nothing. Windows makes no tag and no GitHub release of its own: the Mac's stand for both.

CI runs on Linux, never on Windows. Before a release that changes what's switched by system (the hook, paths, finding an agent, the installer), run the tests and open the installed app on the Windows test computer (the team's Google Cloud test instance; stop it after).

## Homebrew

`brew install heyanurai/tap/anur` installs Anur from the cask `Casks/anur.rb` in the public repo `HeyAnurAI/homebrew-tap`. `pnpm release` and `pnpm release:mac` rewrite it after the Mac app is out: `packages/desktop/scripts/release-brew.mjs` hashes that version's DMG and writes the cask through `gh api`. Never edit the cask by hand; the text is `packages/desktop/src/shared/brew-cask.ts`.

If that step fails, the rest of the release goes on and the command ends naming the line to run again:

```bash
pnpm release:brew 0.1.0
```

It takes a version the Mac app already has, hashes the DMG in `dist/` or downloads it, and does nothing if the cask already says that version. To check the cask as Homebrew will: `brew tap heyanurai/tap`, `brew trust heyanurai/tap`, then `brew audit --cask --strict --online heyanurai/tap/anur`.

## winget and Scoop

`winget install HeyAnurAI.Anur` installs the Windows app from its manifests in `microsoft/winget-pkgs` (`manifests/h/HeyAnurAI/Anur/<version>/`): per-user, from the versioned `windows/Anur-Setup-<version>.exe`, which the bucket keeps for good (pruning reads only the top level). `pnpm release` runs `pnpm release:winget <version>` after Windows: `packages/desktop/scripts/release-winget.mjs` has komac (`brew install komac`) copy the last version's manifests, read the new installer and open the PR from the releaser's fork, with the token `gh` is signed in with. winget-pkgs' validation pipeline checks it before it is merged. It does nothing until winget has a first version, which was submitted by hand. If it fails, the rest of the release goes on and the command names the line to run again.

`scoop bucket add heyanurai https://github.com/HeyAnurAI/scoop-bucket` then `scoop install heyanurai/anur` installs it from the public bucket `HeyAnurAI/scoop-bucket` (Scoop's Extras takes apps with 100 stars or more). Scoop unpacks the installer into its own folder, so that copy never updates itself (`installedByScoop` in `src/shared/windows-packages.ts`); `scoop update anur` does. The bucket's Excavator workflow reads `windows/latest.yml` every 4 hours, hashes from its SHA-512, and moves the manifest; `release:winget` starts it right away. Never edit the manifest's version by hand.

## curl

`curl -fsSL https://apps.heyanur.ai/install.sh | sh` installs Anur on a Mac with Apple silicon and macOS 13 or later. The script reads the newest version from `latest-mac.yml`, downloads that version's DMG (never `mac/Anur.dmg`, which changes under the checksum), checks its SHA-512 against the feed, copies `Anur.app` into `/Applications` (or `ANUR_INSTALL_DIR`) and opens it. It stops if Anur is open, and does nothing but open Anur if that version is already there. Anur then updates itself.

The script's text is `packages/desktop/src/shared/install-script.ts`; never edit the uploaded copy. Since it reads the feed, it needs no new copy per release: `pnpm release` and `release:mac` upload it only when its text changed, and `pnpm release:curl` does that alone, between releases. To try a change without touching `/Applications`: `ANUR_INSTALL_DIR=/tmp/anur-try sh` on the script.

## Plugins

- Plugins ship apart from the app, from HeyAnurAI/plugin-feed: its `plugins.json` names each plugin's repo and released version, and its `pnpm release` signs and uploads the ones newer than the live feed. `pnpm release` here never touches plugins.
- The feed is `…/plugins/index.json`, signed with the plugin key (Keychain `anur-plugin-signing`, backed up in AWS Secrets Manager as `anur/plugin-signing-key`), beside each version's file, kept for good. Installed plugins update themselves from it.

## Where it goes

- Bucket `anur-releases` in the team's AWS account, private; the CloudFront distribution `DISTRIBUTION` reads it and serves it at `apps.heyanur.ai` (zone `heyanur.ai` in Route 53 in the same account; the certificate, in ACM us-east-1, also covers the old `spaces.hianur.com`). Installs from 0.1.68 on read updates and plugins from `apps.heyanur.ai`; older ones still read `spaces.hianur.com` (a CNAME to an older CloudFront distribution), which must stay until they've updated.
- `https://apps.heyanur.ai/mac/Anur.dmg`: always the newest; the link to share, beside `windows/AnurSetup.exe`. `apps/Anur.dmg` and `Anur.dmg` at the root are the same file, kept for links sent before.
- `…/Anur-<version>-arm64.dmg`: that version, kept (`-universal` up to 0.1.76).
- `…/install.sh`: the curl install script, cached 5 minutes.
- `…/latest-mac.yml`: the feed Anur checks on launch, every 4 hours, and on Anur → Check for Updates…. A version waiting for its restart is checked against the feed every 30 minutes and again on Restart (up to 2 seconds), and replaced by a newer one, so one restart lands on the newest. Updates are always automatic (no setting since 2026-12-05): they download quietly, the status bar offers Restart to update, and an update not restarted for installs on quit. Anur also restarts by itself when nobody could notice (`quiet-restart.ts`). Plugins update themselves the same way.
