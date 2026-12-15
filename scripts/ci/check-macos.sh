#!/bin/bash
set -euo pipefail
[[ $(uname -s) == Darwin && $(uname -m) == x86_64 ]]
[[ $(git rev-parse HEAD) == "$CI_COMMIT_SHA" ]]
export PATH="/nix/var/nix/profiles/default/bin:$PATH"
# The locked devenv CLI and rolling package set no longer target Intel Macs.
# Evaluate only the repo's package list with the Intel-compatible Darwin pin.
# shellcheck disable=SC2016
nix run --impure --expr '
  let
    pkgs = import (builtins.fetchTarball {
      name = "ec62a4a1d82c8354aa61aaa377d4d513e51e466f";
      url = "https://codeload.github.com/NixOS/nixpkgs/tar.gz/ec62a4a1d82c8354aa61aaa377d4d513e51e466f";
      sha256 = "sha256-+Vz0eBlz+xyA0uRWqQpkycl7ojWKWRnFVnaoaXmCE6g=";
    }) { system = "x86_64-darwin"; };
    lock = (builtins.fromJSON (builtins.readFile ./devenv.lock)).nodes;
    omarchy = lock.${lock.root.inputs.omarchy}.locked;
    inputs.omarchy = builtins.fetchTarball {
      url = "https://codeload.github.com/${omarchy.owner}/${omarchy.repo}/tar.gz/${omarchy.rev}";
      sha256 = omarchy.narHash;
    };
    env = import ./devenv.nix { inherit pkgs inputs; inherit (pkgs) lib; config = {}; };
  in assert env.enterTest == "repo-check";
     pkgs.writeShellScriptBin "repo-check" (
       "set -euo pipefail\nexport PATH=${pkgs.lib.makeBinPath env.packages}:$PATH\n"
       + pkgs.lib.concatStringsSep "\n" (pkgs.lib.mapAttrsToList
           (name: value: "export ${name}=${pkgs.lib.escapeShellArg value}") env.env)
       + "\n" + env.scripts.repo-check.exec
     )
'
