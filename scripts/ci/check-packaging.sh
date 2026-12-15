#!/usr/bin/env bash
# cspell:ignore substituters cachix
# Exercise the editor image and the source-free Nix development image.
set -euo pipefail
root=$(git rev-parse --show-toplevel)
revision=$(git rev-parse HEAD)
[[ -z "${CI_COMMIT_SHA:-}" || "$revision" == "$CI_COMMIT_SHA" ]]
work=$(mktemp -d)
image="plugin-packaging-$(date +%s)-$$"
cleanup() {
    local status=$?
    if docker image inspect "$image" >/dev/null 2>&1; then
        docker image rm --force "$image" >/dev/null || status=1
    fi
    rm -f -- "$root/.devenv/containers/docker.tar" || status=1
    rm -rf -- "$work" || status=1
    exit "$status"
}
trap cleanup EXIT
case "${1:?Specify editor or nix}" in
    editor)
        docker build --pull --tag "$image" --file "$root/.devcontainer/Dockerfile" "$root/.devcontainer"
        git -c init.templateDir= clone --quiet --no-local -- "$root" "$work/repo"
        git -C "$work/repo" checkout --quiet --detach "$revision"
        chown -R 1000:1000 "$work/repo"
        docker run --rm --read-only --cap-drop ALL \
            --security-opt no-new-privileges --pids-limit 128 --memory 1g \
            --cpus 2 --user 1000:1000 --tmpfs /tmp:rw,size=256m \
            --env HOME=/tmp/editor-home \
            --mount "type=bind,source=$work/repo,target=/workspace" \
            --workdir /workspace "$image" bash .devcontainer/post-create.sh
        ;;
    nix)
        export NIX_CONFIG='experimental-features = nix-command flakes
sandbox = false
max-jobs = 1
cores = 2
extra-substituters = https://devenv.cachix.org
extra-trusted-public-keys = devenv.cachix.org-1:w1cLUi8dv3hnoSPGAuibQv+f9TZLr6cv/Hm9XgU50cw='
        nix build --out-link "$work/devenv" github:cachix/devenv/b904dcb51fe48c30db250038241507f60752f222
        export PATH="$work/devenv/bin:$PATH"
        # The existing helper owns the archive format and load contract.
        python3 scripts/development-container.py build docker
        # Rename the invocation-owned image for cleanup and use an isolated
        # writable source snapshot with the image's documented /env directory.
        docker tag localhost/omarchy-privacy-devices-dev:latest "$image"
        docker image rm localhost/omarchy-privacy-devices-dev:latest
        git -c init.templateDir= clone --quiet --no-local -- "$root" "$work/repo"
        git -C "$work/repo" checkout --quiet --detach "$revision"
        chown -R 1000:1000 "$work/repo"
        docker run --rm --user 1000:1000 --cap-drop=ALL --security-opt=no-new-privileges \
            --env HOME=/env --env XDG_CONFIG_HOME=/env/config \
            --env XDG_CACHE_HOME=/env/cache --env XDG_STATE_HOME=/env/state \
            --mount "type=bind,source=$work/repo,target=/workspace" \
            --workdir /workspace "$image" bash -c 'npm ci --ignore-scripts --no-audit && bash tests/run_all.sh --portable'
        rm -f -- "$root/.devenv/containers/docker.tar"
        ;;
    *) echo 'Unknown packaging variant.' >&2; exit 2 ;;
esac
