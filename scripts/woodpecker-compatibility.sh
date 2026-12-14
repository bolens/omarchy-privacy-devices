#!/usr/bin/env bash
# Full plugin gate and strict QML lint against one Omarchy revision or branch.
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
printf 'Omarchy %s resolved to %s\n' "$ref" "$(git -C "$omarchy" rev-parse HEAD)"
export QMLLINT=/usr/lib/qt6/bin/qmllint OMARCHY_PATH="$omarchy"
export OMARCHY_PLUGIN_VALIDATE="$omarchy/bin/omarchy-plugin-validate"
export OMABAR_QML_TESTS=never OMABAR_LIVE_TESTS=never MMW_QML_TESTS=never
export P2P_RUNTIME_TESTS=never PRIVACY_RUNTIME_TESTS=never
# The locked site-test dependencies are part of the behavior suite.
npm ci --ignore-scripts --no-audit --no-fund
bash scripts/with-qml-imports.sh "$omarchy/shell" npm test
bash scripts/with-qml-imports.sh "$omarchy/shell" scripts/lint-qml
