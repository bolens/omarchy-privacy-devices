#!/usr/bin/env bash
# Fail when docs/changelog/index.html differs from a fresh render of CHANGELOG.md.
# Renders through the repository's own scripts/build-site.sh, which holds the
# site name, URL and accent, in a throwaway copy of the tracked files.
set -euo pipefail
repo_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
page=docs/changelog/index.html
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
(cd "$repo_root" && git ls-files -z) | (cd "$repo_root" && xargs -0 cp --parents -t "$scratch")
# History stays in the original repository for build steps that read git log.
GIT_DIR=$(git -C "$repo_root" rev-parse --absolute-git-dir) GIT_WORK_TREE=$scratch \
  SITE_RELEASE_VERSION=0.0.0 bash "$scratch/scripts/build-site.sh" >/dev/null
if ! cmp -s "$repo_root/$page" "$scratch/$page"; then
  echo "$page is stale: regenerate it from CHANGELOG.md with scripts/build-site.sh and commit it." >&2
  diff -u --label "committed $page" --label "rendered $page" "$repo_root/$page" "$scratch/$page" | head -n 40 >&2 || true
  exit 1
fi
echo "Changelog page matches CHANGELOG.md."
