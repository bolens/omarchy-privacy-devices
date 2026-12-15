#!/usr/bin/env bash
# Full plugin gate against one Omarchy revision or branch. Shared from
# bolens/.github (omarchy-plugin/); edit it there, not in a plugin repository.
#
# The supported revision (scripts/qml-import-profile.json) uses the reviewed,
# hash-pinned import preparation. Any other ref is a canary: its shell is
# prepared without the reviewed pins (scripts/prepare-qml-imports.py --canary),
# so the run reports real upstream drift instead of stopping at the review gate.
#
# COMPATIBILITY_EXTRA, when set in .woodpecker/compatibility.yml, is a further
# command run against the same prepared imports (for example scripts/lint-qml).
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
[[ $# == 1 && $1 =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "Usage: woodpecker-compatibility.sh <omarchy-ref>" >&2; exit 2; }
ref=$1
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
export HOME="$scratch/home" XDG_CONFIG_HOME="$scratch/config" XDG_CACHE_HOME="$scratch/cache"
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0="$PWD"
omarchy="$scratch/omarchy"
git init --quiet "$omarchy"
git -C "$omarchy" remote add origin https://github.com/omacom/omarchy.git
GIT_TERMINAL_PROMPT=0 git -C "$omarchy" fetch --quiet --no-tags --depth 1 origin "$ref"
git -C "$omarchy" checkout --quiet --detach FETCH_HEAD
resolved=$(git -C "$omarchy" rev-parse HEAD)
supported=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["revision"])' scripts/qml-import-profile.json)
if [[ $resolved == "$supported" ]]; then
  unset OMARCHY_IMPORTS_CANARY
  printf 'Omarchy %s resolved to %s (supported, reviewed imports)\n' "$ref" "$resolved"
else
  export OMARCHY_IMPORTS_CANARY=1
  printf 'Omarchy %s resolved to %s (canary, unreviewed imports)\n' "$ref" "$resolved"
fi
# The selected revision's own validator replaces the host `omarchy` command.
export QMLLINT=/usr/lib/qt6/bin/qmllint OMARCHY_PATH="$omarchy"
export OMARCHY_PLUGIN_VALIDATE="$omarchy/bin/omarchy-plugin-validate"
# Session and live harnesses need a desktop; the owned headless runtime still runs.
export OMABAR_QML_TESTS=never OMABAR_LIVE_TESTS=never MMW_QML_TESTS=never
export P2P_RUNTIME_TESTS=never PRIVACY_RUNTIME_TESTS=never
# The locked site-test dependencies are part of the behavior suite.
npm ci --ignore-scripts --no-audit --no-fund
bash scripts/with-qml-imports.sh "$omarchy/shell" npm test
if [[ -n ${COMPATIBILITY_EXTRA:-} ]]; then
  bash scripts/with-qml-imports.sh "$omarchy/shell" bash -c "$COMPATIBILITY_EXTRA"
fi
