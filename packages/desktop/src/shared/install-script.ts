/**
 * Anur's curl install for the Mac, served at https://apps.heyanur.ai/install.sh:
 * `curl -fsSL https://apps.heyanur.ai/install.sh | sh`. It reads the newest version
 * from the update feed each time, so it never needs a new copy per release;
 * scripts/release-curl.mjs uploads it. This is the only copy of what it says.
 */
export const SITE = "https://apps.heyanur.ai";
export const INSTALL_SCRIPT_KEY = "install.sh";

// Plain POSIX sh: macOS runs `sh` as bash in sh mode, or dash on newer systems.
// Everything sits in main(), called on the last line, so a download cut short runs nothing.
export const installScript = `#!/bin/sh
# Installs Anur on a Mac with Apple silicon:
#   curl -fsSL ${SITE}/install.sh | sh
# It reads the newest version from ${SITE}/latest-mac.yml, checks the DMG's
# SHA-512 against it, copies Anur.app into /Applications and opens it. Anur then
# updates itself. To install somewhere else:
#   curl -fsSL ${SITE}/install.sh | ANUR_INSTALL_DIR=~/Applications sh
set -eu

SITE="${SITE}"

say() { printf '%s\\n' "$1"; }
fail() {
  printf '✗ %s\\n' "$1" >&2
  exit 1
}

main() {
  [ "$(uname -s)" = Darwin ] || fail "This installs Anur for Mac. On Windows: $SITE/windows/AnurSetup.exe"
  # hw.optional.arm64 is 1 on Apple silicon, even in a shell running under Rosetta.
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] || fail "Anur needs a Mac with Apple silicon."
  major=$(sw_vers -productVersion | cut -d. -f1)
  [ "$major" -ge 13 ] || fail "Anur needs macOS 13 Ventura or later."

  feed=$(curl -fsSL "$SITE/latest-mac.yml") || fail "Couldn't reach $SITE; check the connection and try again."
  version=$(printf '%s\\n' "$feed" | sed -n 's/^version: *//p' | head -n 1)
  case "$version" in
    "" | *[!0-9.]*) fail "The update feed didn't name a version." ;;
  esac
  dmg="Anur-$version-arm64.dmg"
  sha=$(printf '%s\\n' "$feed" | awk -v f="$dmg" '$1 == "-" && $2 == "url:" && $3 == f { getline; print $2; exit }')
  [ -n "$sha" ] || fail "The update feed has no checksum for $dmg."

  dir="\${ANUR_INSTALL_DIR:-/Applications}"
  app="$dir/Anur.app"
  if [ -d "$app" ]; then
    have=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist" 2>/dev/null || true)
    if [ "$have" = "$version" ]; then
      say "Anur $version is already installed in $dir."
      open "$app"
      exit 0
    fi
    if pgrep -f "$app/Contents/MacOS/" >/dev/null 2>&1; then
      fail "Anur $have is open. Quit it, then run this again."
    fi
  fi
  mkdir -p "$dir" 2>/dev/null || true
  [ -w "$dir" ] || fail "Can't write to $dir. To install for this account only: curl -fsSL $SITE/install.sh | ANUR_INSTALL_DIR=~/Applications sh"

  tmp=$(mktemp -d)
  trap 'hdiutil detach -quiet "$tmp/mnt" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT

  say "Downloading Anur $version…"
  curl -fL --progress-bar -o "$tmp/$dmg" "$SITE/$dmg" || fail "The download failed; try again."
  got=$(openssl dgst -sha512 -binary "$tmp/$dmg" | base64 | tr -d '\\n')
  [ "$got" = "$sha" ] || fail "The download doesn't match its checksum; nothing was installed. Try again."

  mkdir "$tmp/mnt"
  hdiutil attach -nobrowse -readonly -noautoopen -quiet -mountpoint "$tmp/mnt" "$tmp/$dmg" || fail "Couldn't open the disk image."
  [ -d "$tmp/mnt/Anur.app" ] || fail "The disk image has no Anur.app."

  # Copied beside the old one first, so a failed copy leaves the old one in place.
  rm -rf "$dir/.Anur.app.installing"
  ditto "$tmp/mnt/Anur.app" "$dir/.Anur.app.installing"
  rm -rf "$app"
  mv "$dir/.Anur.app.installing" "$app"

  say "✓ Anur $version is installed in $dir."
  open "$app"
}

main "$@"
`;
