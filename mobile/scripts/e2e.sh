#!/bin/bash
# Runs the Maestro flows (.maestro/) on an iOS Simulator against the LOCAL API, with test data
# from .maestro/fixtures/ in the local dev database. Needs the dev build on that simulator, Metro
# and the local API.
#
#   npm run test:e2e                                   # the usual flows, on «iPhone 17»
#   npm run test:e2e -- .maestro/hjem.yaml             # one flow
#   npm run test:e2e -- --sim "iPhone 17 E2E"          # the fresh-install flows (D14)
#
# Flows tagged `fresh-install` (the intro, later «Slett alle data») wipe the app's data and the
# simulator's keychain, so they run only on the simulator named in E2E_SIM, never on another one.
# Other arguments go to `maestro test`.
set -euo pipefail
cd "$(dirname "$0")/.."

E2E_SIM="iPhone 17 E2E"
sim="iPhone 17"
args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --sim) sim="$2"; shift 2 ;;
    --sim=*) sim="${1#--sim=}"; shift ;;
    *) args+=("$1"); shift ;;
  esac
done

# The simulator's UDID, by its exact name. Several can be booted, so Maestro is always told which.
udid=$(xcrun simctl list devices available -j | SIM="$sim" python3 -c '
import json, os, sys
found = [d["udid"] for ds in json.load(sys.stdin)["devices"].values() for d in ds if d["name"] == os.environ["SIM"]]
print(found[0] if len(found) == 1 else "")')
if [ -z "$udid" ]; then
  echo "e2e: no single simulator named «$sim» (xcrun simctl list devices)." >&2
  exit 1
fi
xcrun simctl bootstatus "$udid" -b >/dev/null

flows=()
for a in ${args[@]+"${args[@]}"}; do
  case "$a" in -*) ;; *) flows+=("$a") ;; esac
done
if [ "$sim" = "$E2E_SIM" ]; then
  tags=(--include-tags=fresh-install --exclude-tags=helper)
else
  tags=(--exclude-tags=helper,fresh-install)
  # Named flows are checked too: a tag filter alone is no guard for a file given by name.
  for f in ${flows[@]+"${flows[@]}"}; do
    if [ -f "$f" ] && grep -qE '^\s*-\s*fresh-install\s*$' "$f"; then
      echo "e2e: $f wipes the app's data; it runs only with --sim \"$E2E_SIM\"." >&2
      exit 1
    fi
  done
fi

PSQL=$(command -v psql || echo /opt/homebrew/opt/postgresql@17/bin/psql)
DB=${KRING_E2E_DB:-kring}
if grep -qs '^EXPO_PUBLIC_API_URL=' .env.local; then
  echo "e2e: .env.local points the app at another API; the flows need the local one." >&2
  exit 1
fi

"$PSQL" -d "$DB" -X -q -t -v ON_ERROR_STOP=1 -v run="$(date +%s)" -f .maestro/fixtures/up.sql
trap '"$PSQL" -d "$DB" -X -q -v ON_ERROR_STOP=1 -f .maestro/fixtures/down.sql' EXIT

[ ${#flows[@]} -eq 0 ] && args+=(.maestro)
echo "e2e: «$sim» ($udid)"
MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true \
  maestro --device "$udid" test "${tags[@]}" -e KRING_E2E_SIM="$sim" ${args[@]+"${args[@]}"}
