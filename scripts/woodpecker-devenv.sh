#!/usr/bin/env bash
# Validate the native devenv shell when environment inputs change.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
# CI_PIPELINE_FILES lists changed paths for push and pull request events. It is
# empty for manual runs and very large changes; validate in those cases.
if [[ ${CI_PIPELINE_EVENT:-manual} != manual && -n ${CI_PIPELINE_FILES:-} && ${CI_PIPELINE_FILES} != '[]' ]]; then
  pattern='^(\.devcontainer/|devenv\.|\.woodpecker/devenv\.yml$|scripts/woodpecker-devenv\.sh$|backend/|privacy-[^/]+$|[^/]+\.(js|qml)$|manifest\.json$|package(-lock)?\.json$|scripts/|tests/)'
  changed=$(printf '%s' "$CI_PIPELINE_FILES" | tr -d '[]"' | tr ',' '\n')
  if ! grep -Eq "$pattern" <<<"$changed"; then
    echo "No development environment inputs changed; nothing to validate."
    exit 0
  fi
fi
git config --global --add safe.directory "$PWD"
nix run github:cachix/devenv/b904dcb51fe48c30db250038241507f60752f222 -- test
