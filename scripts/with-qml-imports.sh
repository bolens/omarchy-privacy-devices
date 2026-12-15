#!/usr/bin/env bash
# Keep installed Omarchy and Qt files unchanged; all preparation is private.
# Shared from bolens/.github (omarchy-plugin/); edit it there.
#
# OMARCHY_IMPORTS_CANARY=1 prepares an unreviewed Omarchy revision for the
# compatibility canary (see scripts/prepare-qml-imports.py --canary).
set -euo pipefail
plugin_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
[[ $# -ge 2 ]] || { printf 'Usage: with-qml-imports.sh <source-shell> <command> [args...]\n' >&2; exit 2; }
source_shell=$1
shift
mode=()
[[ ${OMARCHY_IMPORTS_CANARY:-0} == 1 ]] && mode=(--canary)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
python3 "$plugin_dir/scripts/prepare-qml-imports.py" "${mode[@]}" --source-shell "$source_shell" --output "$scratch/shell"
python3 "$plugin_dir/scripts/prepare-qml-tooling.py" --output "$scratch/tooling"
export OMARCHY_SHELL_ROOT="$scratch/shell" QML_TOOLING_IMPORT_ROOT="$scratch/tooling"
"$@"
