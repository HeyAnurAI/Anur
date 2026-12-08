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

Once per Mac, first:

```bash
xcrun notarytool store-credentials anur-notary --apple-id <Apple ID> --team-id D3YY6RV4C3
aws sso login --profile aws-anur
```

## Windows

Windows lives on the branch `windows`; `main` is the Mac app only and has none of its code. To bring `main`'s newer work in: `git switch windows && git merge origin/main`, settle what conflicts, run the tests on a Windows PC, then release.

Windows is released apart from the Mac, by its own command, from a checkout of `windows` with no changes, on a Mac or on Windows:

```bash
pnpm --filter @anur/desktop release:win 0.1.0
```

It builds the installer, unsigned, and uploads it to the bucket behind `apps.heyanur.ai` that the Mac release uses (`anur-releases`, CloudFront `EVKBSGJARHF1U`), under `windows/`:

- `AnurSetup.exe`: always the newest; the link heyanur.ai gives out.
- `Anur-Setup-<version>.exe` and its `.blockmap`: that version, kept.
- `latest.yml`: the feed a Windows app checks, on the same schedule as the Mac's. An update installs when Anur quits, or on Restart to update.

Once per computer, first: `aws sso login --profile aws-anur` (`ANUR_WIN_AWS_PROFILE` names another profile). `--build-only` builds into `packages/desktop/dist/` and uploads nothing. It makes no tag and no GitHub release: use the version the Mac release has, so both read the same.

## Plugins

- `pnpm release` checks Anur's plugins first (`pnpm plugins:check`): a plugin whose code changed without a new `version` in its `manifest.json` stops the release before the long build. After the app is up, it publishes the plugins newer than the live feed (`pnpm plugins:publish`); the rest are left as they are.
- The feed is `…/plugins/index.json`, signed with the plugin key (Keychain `anur-plugin-signing`, backed up in AWS Secrets Manager as `anur/plugin-signing-key`), beside each version's file, kept for good. Installed plugins update themselves from it.
- Between releases, `pnpm plugins:publish` from main ships plugins alone.

## Where it goes

- Bucket `anur-releases` in the aws-anur account (516737685507), private; CloudFront `EVKBSGJARHF1U` reads it and serves it at `apps.heyanur.ai` (zone `heyanur.ai` in Route 53 in the same account; the certificate, in ACM us-east-1, also covers the old `spaces.hianur.com`). Installs from 0.1.68 on read updates and plugins from `apps.heyanur.ai`; older ones still read `spaces.hianur.com` (a CNAME at Hostinger to `do7t8q39ulre5.cloudfront.net`), which must stay until they've updated.
- `https://apps.heyanur.ai/mac/Anur.dmg`: always the newest; the link to share, beside `windows/AnurSetup.exe`. `apps/Anur.dmg` and `Anur.dmg` at the root are the same file, kept for links sent before.
- `…/Anur-<version>-arm64.dmg`: that version, kept (`-universal` up to 0.1.76).
- `…/latest-mac.yml`: the feed Anur checks on launch, every 4 hours, and on Anur → Check for Updates…. A version waiting for its restart is checked against the feed every 30 minutes and again on Restart (up to 2 seconds), and replaced by a newer one, so one restart lands on the newest. Updates are always automatic (no setting since 2026-12-05): they download quietly, the status bar offers Restart to update, and an update not restarted for installs on quit. Anur also restarts by itself when nobody could notice (`quiet-restart.ts`). Plugins update themselves the same way.
