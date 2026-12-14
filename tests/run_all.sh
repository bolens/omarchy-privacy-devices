#!/usr/bin/env bash
set -euo pipefail

plugin_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$plugin_dir"
portable=false
if [[ ${1:-} == --portable ]]; then portable=true; shift; fi
[[ $# -eq 0 ]] || { printf 'Usage: tests/run_all.sh [--portable]\n' >&2; exit 2; }

# The full gate lints and runs against the pinned, prepared Omarchy imports
# (OMARCHY_SHELL_ROOT, set by woodpecker-plugin.sh and with-qml-imports.sh).
# Omarchy exports OMARCHY_PATH in every desktop session, so it never selects
# the host shell here. Without prepared imports, run the identical CI gate in
# its isolated container: an owned headless compositor and private PipeWire
# registry, never the host desktop, audio or devices.
shell_root=${OMARCHY_SHELL_ROOT:-}
if [[ $portable == false && -z $shell_root && ${PRIVACY_RUNTIME_TESTS:-never} == always ]]; then
  # The container never sees the host display, so an explicit session run
  # cannot be delegated; refuse instead of silently dropping the request.
  # shellcheck disable=SC2016 # the command is printed literally for the user
  printf 'Session Privacy runtime tests need prepared imports: %s\n' \
    'bash scripts/with-qml-imports.sh "$OMARCHY_PATH/shell" npm test' >&2
  exit 2
fi
if [[ $portable == false && -z $shell_root ]]; then
  printf 'No prepared Omarchy imports; running the full gate headless (scripts/test-headless).\n'
  exec bash "$plugin_dir/scripts/test-headless" plugin
fi

# Validate the runtime mode before any work so a typo never silently skips.
runtime_mode=${PRIVACY_RUNTIME_TESTS:-never}
case "$runtime_mode" in
  always|never|auto) ;;
  *) printf 'PRIVACY_RUNTIME_TESTS must be always or never.\n' >&2; exit 2 ;;
esac

for test_file in tests/*.test.js; do
  node "$test_file"
done

python3 -m py_compile privacy-history privacy-location privacy-observe privacy-diagnostics privacy-settings privacy-audio-devices privacy-menu-entry
python3 -m unittest discover -s tests -p 'test_*.py'

shellcheck \
  privacy-action privacy-control privacy-deps privacy-recording privacy-screenshot \
  scripts/build-site.sh \
  scripts/capture-environment-guard scripts/capture-plugin-fingerprint scripts/capture-screenshots \
  scripts/deploy-shell-runtime \
  scripts/prune-capture-recovery scripts/verify-capture-postconditions \
  scripts/verify-live \
  scripts/test-headless scripts/woodpecker-compatibility.sh scripts/woodpecker-devenv.sh \
  scripts/publish-screenshot-assets scripts/restart-shell-safely scripts/restore-capture-state \
  tests/run_all.sh tests/run_qml_runtime.sh \
  tests/fixtures/*

if [[ $portable == true ]]; then
  printf 'Portable validation passed; Qt lint, plugin archive validation and the QML runtime require the full gate (npm test).\n'
  exit 0
fi

qmllint_bin=${QMLLINT:-/usr/lib/qt6/bin/qmllint}
qml_import_args=(-I "$shell_root")
if [[ -n ${QML_TOOLING_IMPORT_ROOT:-} ]]; then
  qml_import_args=(--bare -I "$QML_TOOLING_IMPORT_ROOT" -I "$shell_root" -I . -I /usr/lib/qt6/qml)
fi
if [[ -x "$qmllint_bin" ]]; then
  "$qmllint_bin" "${qml_import_args[@]}" -I . -i "$plugin_dir/qmldir" \
    -i "$shell_root/Commons/qmldir" -i "$shell_root/Ui/qmldir" ./*.qml
  python3 "$plugin_dir/scripts/check-qml-lint-controls.py" --qmllint "$qmllint_bin" \
    --shell-root "$shell_root" --policy "$plugin_dir/.qmllint.ini"
else
  printf 'Qt 6 qmllint unavailable; production QML lint is covered by the dedicated CI job.\n'
fi

validation_dir=$(mktemp -d)
trap 'rm -rf -- "$validation_dir"' EXIT
git archive HEAD | tar -x -C "$validation_dir"
if [[ -n ${OMARCHY_PLUGIN_VALIDATE:-} ]]; then
  "$OMARCHY_PLUGIN_VALIDATE" "$validation_dir"
else
  omarchy plugin validate "$validation_dir"
fi
rm -rf -- "$validation_dir"
trap - EXIT

# Session runtime tests are opt-in only: tests/run_qml_runtime.sh attaches to
# the current Wayland session and is visible there. The owned headless runtime
# (scripts/qml-runtime-fixture.py in scripts/test-headless) is the default gate.
# "auto" is still accepted for existing callers and means "never".
if [[ $runtime_mode == always ]]; then
  printf 'Running session QML harnesses on the current Wayland display (PRIVACY_RUNTIME_TESTS=always).\n'
  tests/run_qml_runtime.sh
else
  printf 'Session QML harnesses skipped; the owned headless runtime runs in scripts/test-headless (PRIVACY_RUNTIME_TESTS=always opts in).\n'
fi
