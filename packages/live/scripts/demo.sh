#!/bin/bash
# Try live typing on one Mac (docs/live-typing.md): the live server, and two
# copies of Anur Dev, each on its own clone of one small repo, as two
# teammates' Macs would be. Type in one window and watch the other.
# Closing this script (Ctrl-C) quits both copies and the server it started.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
app="$(cd "$here/../desktop" && pwd)/dist/mac-arm64/Anur Dev.app"
if [ ! -d "$app" ]; then
  echo "Build Anur Dev first: pnpm --filter @anur/desktop package" >&2
  exit 1
fi

demo="${ANUR_LIVE_DEMO:-$HOME/Library/Caches/anur-live-demo}"
port=8792
# A key set for the server on this Mac (.dev.vars) goes into both copies' link.
key="$(sed -n 's/^LIVE_KEY=//p' "$here/.dev.vars" 2>/dev/null | head -1)"
link="127.0.0.1:$port${key:+#$key}"
mkdir -p "$demo"

if [ ! -d "$demo/origin.git" ]; then
  git init -q --bare "$demo/origin.git"
  git clone -q "$demo/origin.git" "$demo/mac-one" 2>/dev/null
  (
    cd "$demo/mac-one"
    git checkout -q -b main
    printf '# Launch plan\n\nType here, and watch the other window.\n\n## Goals\n\n- \n\n## Risks\n\n- \n' >Launch.md
    git add Launch.md
    git -c user.name="One" -c user.email="one@example.com" commit -q -m "Launch plan"
    git push -q -u origin main
  )
  git clone -q -b main "$demo/origin.git" "$demo/mac-two"
  git -C "$demo/mac-one" config user.name "Teammate One"
  git -C "$demo/mac-two" config user.name "Teammate Two"
fi

started=""
if ! nc -z 127.0.0.1 "$port" 2>/dev/null; then
  (cd "$here" && WRANGLER_SEND_METRICS=false pnpm dev >"$demo/server.log" 2>&1) &
  started=$!
  for _ in $(seq 1 60); do
    nc -z 127.0.0.1 "$port" 2>/dev/null && break
    sleep 0.5
  done
fi

# Each copy has its own profile (ANUR_PROFILE), so both run beside the Anur Dev
# already open. macOS hands each one its page, as a double-click would.
for mac in mac-one mac-two; do
  mkdir -p "$demo/profile-$mac"
  # The first-run tour would cover the page.
  [ -f "$demo/profile-$mac/tour.json" ] || printf '{"seen":true}' >"$demo/profile-$mac/tour.json"
  open -n -a "$app" \
    --env "ANUR_LIVE_URL=$link" --env "ANUR_PROFILE=$demo/profile-$mac" \
    "$demo/$mac/Launch.md"
done

# The server runs under pnpm and wrangler: stop every process below the one started here.
stop_tree() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null); do stop_tree "$child"; done
  kill "$1" 2>/dev/null || true
}

nap=""
cleanup() {
  trap - EXIT INT TERM
  [ -n "$nap" ] && kill "$nap" 2>/dev/null || true
  for mac in mac-one mac-two; do
    # Chromium names the copy that holds a profile in its lock: "<host>-<pid>".
    lock="$(readlink "$demo/profile-$mac/SingletonLock" 2>/dev/null || true)"
    [ -n "$lock" ] && kill "${lock##*-}" 2>/dev/null || true
  done
  [ -n "$started" ] && stop_tree "$started"
  return 0
}
trap cleanup EXIT
trap 'cleanup; exit 0' INT TERM
echo "Two copies of Anur Dev are open on Launch.md. Type in one and watch the other. Ctrl-C to quit."
# Stay until Ctrl-C.
while :; do
  sleep 3600 &
  nap=$!
  wait "$nap"
done
