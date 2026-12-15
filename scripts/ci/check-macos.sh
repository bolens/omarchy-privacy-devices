#!/bin/bash
set -euo pipefail
[[ $(uname -s) == Darwin && $(uname -m) == x86_64 ]]
[[ $(git rev-parse HEAD) == "$CI_COMMIT_SHA" ]]
export PATH="/nix/var/nix/profiles/default/bin:$PATH"
export NIX_CONFIG='experimental-features = nix-command flakes
max-jobs = 1
cores = 2
extra-substituters = https://devenv.cachix.org
extra-trusted-public-keys = devenv.cachix.org-1:w1cLUi8dv3hnoSPGAuibQv+f9TZLr6cv/Hm9XgU50cw='
nix --version
nix run github:cachix/devenv/b904dcb51fe48c30db250038241507f60752f222 -- test
