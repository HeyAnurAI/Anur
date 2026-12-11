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

It runs the checks, builds the app for Apple silicon (not Intel: see "Anur ships for Apple silicon only" in `decisions.md`), signs it with the Developer ID (team D3YY6RV4C3), notarises and staples the app and the DMG, uploads them and `latest-mac.yml` to S3, tags `v0.1.0` and makes a GitHub release with the changes since the last tag.

It needs AWS signed in, on any Mac and in any shell:

```bash
aws sso login --profile aws-anur
```

Notarising uses the App Store Connect API key "Anur Notarisation" (Developer role, team D3YY6RV4C3), kept in AWS Secrets Manager as `anur/notary-key` (`{keyId, issuerId, key}`, the key being the `.p8`'s text). `scripts/notary.mjs` reads it at release time, writes it to a folder only you can read and removes it when the release ends; Anur Connect's release uses it too. Nothing is kept in the Keychain. To replace the key, generate a new one in App Store Connect (Users and Access → Integrations → Team Keys, Developer access), put it in the secret, then revoke the old one:

```bash
python3 -c 'import json,sys; print(json.dumps({"keyId":"<KEY ID>","issuerId":"<ISSUER ID>","key":open(sys.argv[1]).read()}))' ~/Downloads/AuthKey_<KEY ID>.p8 | AWS_PROFILE=aws-anur aws secretsmanager put-secret-value --region us-east-1 --secret-id anur/notary-key --secret-string file:///dev/stdin && rm ~/Downloads/AuthKey_<KEY ID>.p8
```

## Windows

Windows is built from `main`, by the same `pnpm release`: after the Mac app is out, it builds the Windows installer on the Mac from the same commit, at the same version. If the Windows step fails, the Mac release stands, the web map still goes out, and the command ends with an error naming the line to run again:

```bash
pnpm release:win 0.1.0
```

That releases Windows alone, at a version the Mac app already has, from a checkout with no changes. It builds the installer, unsigned, and uploads it to the bucket the Mac release uses (`anur-releases`, CloudFront `EVKBSGJARHF1U`), under `windows/`:

- `AnurSetup.exe`: always the newest; the link heyanur.ai gives out.
- `Anur-Setup-<version>.exe` and its `.blockmap`: that version, kept.
- `latest.yml`: the feed a Windows app checks, on the same schedule as the Mac's. An update installs when Anur quits, or on Restart to update.

`pnpm --filter @anur/desktop release:win 0.1.0 --build-only` builds into `packages/desktop/dist/` and uploads nothing. Windows makes no tag and no GitHub release of its own: the Mac's stand for both.

CI runs on Linux and a Mac, never on Windows. Before a release that changes what's switched by system (the hook, paths, finding an agent, the installer), run the tests and open the installed app on the Windows test computer (Google Cloud project `anur-prod`, instance `anur-windows-test`; stop it after).

## Homebrew

`brew install hianur/tap/anur` installs Anur from the cask `Casks/anur.rb` in the public repo `HiAnur/homebrew-tap`. `pnpm release` and `pnpm release:mac` rewrite it after the Mac app is out: `packages/desktop/scripts/release-brew.mjs` hashes that version's DMG and writes the cask through `gh api`. Never edit the cask by hand; the text is `packages/desktop/src/shared/brew-cask.ts`.

If that step fails, the rest of the release goes on and the command ends naming the line to run again:

```bash
pnpm release:brew 0.1.0
```

It takes a version the Mac app already has, hashes the DMG in `dist/` or downloads it, and does nothing if the cask already says that version. To check the cask as Homebrew will: `brew tap hianur/tap`, `brew trust hianur/tap`, then `brew audit --cask --strict --online hianur/tap/anur`.

## Plugins

- `pnpm release` checks Anur's plugins first (`pnpm plugins:check`): a plugin whose code changed without a new `version` in its `manifest.json` stops the release before the long build. After the app is up, it publishes the plugins newer than the live feed (`pnpm plugins:publish`); the rest are left as they are.
- The feed is `…/plugins/index.json`, signed with the plugin key (Keychain `anur-plugin-signing`, backed up in AWS Secrets Manager as `anur/plugin-signing-key`), beside each version's file, kept for good. Installed plugins update themselves from it.
- Between releases, `pnpm plugins:publish` from main ships plugins alone.

## Where it goes

- Bucket `anur-releases` in the aws-anur account (516737685507), private; CloudFront `EVKBSGJARHF1U` reads it and serves it at `apps.heyanur.ai` (zone `heyanur.ai` in Route 53 in the same account; the certificate, in ACM us-east-1, also covers the old `spaces.hianur.com`). Installs from 0.1.68 on read updates and plugins from `apps.heyanur.ai`; older ones still read `spaces.hianur.com` (a CNAME at Hostinger to `do7t8q39ulre5.cloudfront.net`), which must stay until they've updated.
- `https://apps.heyanur.ai/mac/Anur.dmg`: always the newest; the link to share, beside `windows/AnurSetup.exe`. `apps/Anur.dmg` and `Anur.dmg` at the root are the same file, kept for links sent before.
- `…/Anur-<version>-arm64.dmg`: that version, kept (`-universal` up to 0.1.76).
- `…/latest-mac.yml`: the feed Anur checks on launch, every 4 hours, and on Anur → Check for Updates…. A version waiting for its restart is checked against the feed every 30 minutes and again on Restart (up to 2 seconds), and replaced by a newer one, so one restart lands on the newest. Updates are always automatic (no setting since 2026-12-05): they download quietly, the status bar offers Restart to update, and an update not restarted for installs on quit. Anur also restarts by itself when nobody could notice (`quiet-restart.ts`). Plugins update themselves the same way.
