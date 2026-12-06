#!/bin/bash
# Runs the Maestro flows (.maestro/) on an iOS Simulator against the LOCAL API, with test data
# from .maestro/fixtures/ in the local dev database. Needs the dev build on that simulator, Metro
# and the local API.
#
#   npm run test:e2e                                   # the usual flows, on «iPhone 17»
#   npm run test:e2e -- .maestro/hjem.yaml             # one flow
#   npm run test:e2e -- --sim "iPhone 17 E2E"          # the fresh-install flows (D14)
#
# Flows tagged `fresh-install` (the intro and «Slett alle data») wipe the app's data and the
# simulator's keychain, so they run only on the simulator named in E2E_SIM, never on another one.
# Each flow runs on its own, with fresh test data. Other arguments go to `maestro test`.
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

# Flow files and directories among the arguments; the rest go to `maestro test`.
flows=()
opts=()
for a in ${args[@]+"${args[@]}"}; do
  if [ -d "$a" ]; then
    flows+=("$a"/*.yaml)
  elif [ -f "$a" ]; then
    flows+=("$a")
  else
    opts+=("$a")
  fi
done
named=${#flows[@]}
[ "$named" -eq 0 ] && flows=(.maestro/*.yaml)

# A flow's tags are in its header, above `---`.
tagged() { awk '/^---/ { exit } { print }' "$1" | grep -qE "^[[:space:]]*-[[:space:]]*$2[[:space:]]*\$"; }

run=()
for f in "${flows[@]}"; do
  tagged "$f" helper && continue
  if [ "$sim" = "$E2E_SIM" ]; then
    tagged "$f" fresh-install && run+=("$f")
  elif tagged "$f" fresh-install; then
    # A named flow is refused; in a directory it is left out.
    if [ "$named" -gt 0 ]; then
      echo "e2e: $f wipes the app's data; it runs only with --sim \"$E2E_SIM\"." >&2
      exit 1
    fi
  else
    run+=("$f")
  fi
done
if [ ${#run[@]} -eq 0 ]; then
  echo "e2e: no flows to run on «$sim»." >&2
  exit 1
fi

PSQL=$(command -v psql || echo /opt/homebrew/opt/postgresql@17/bin/psql)
DB=${KRING_E2E_DB:-kring}
if grep -qs '^EXPO_PUBLIC_API_URL=' .env.local; then
  echo "e2e: .env.local points the app at another API; the flows need the local one." >&2
  exit 1
fi
trap '"$PSQL" -d "$DB" -X -q -v ON_ERROR_STOP=1 -f .maestro/fixtures/down.sql' EXIT

# Each flow gets fresh test data with ids of its own, so what one flow opens (and so «N ny»), or
# leaves behind when it fails, doesn't reach the next one.
echo "e2e: «$sim» ($udid), ${#run[@]} flows"
failed=()
start=$(date +%s)
for i in "${!run[@]}"; do
  f=${run[$i]}
  "$PSQL" -d "$DB" -X -q -t -v ON_ERROR_STOP=1 -v run="$start$i" -f .maestro/fixtures/up.sql
  MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true \
    maestro --device "$udid" test -e KRING_E2E_SIM="$sim" ${opts[@]+"${opts[@]}"} "$f" || failed+=("$f")
done

echo
echo "e2e: $(( ${#run[@]} - ${#failed[@]} ))/${#run[@]} flows passed"
for f in ${failed[@]+"${failed[@]}"}; do echo "e2e: FAILED $f"; done
[ ${#failed[@]} -eq 0 ]
