# Development environments

[Documentation](../DOCUMENTATION.md)

Install [Nix and devenv](https://devenv.sh/getting-started/), then run from this checkout:

```sh
devenv shell
repo-check
# Or run the same portable gate non-interactively:
devenv test
```

The shell supplies Python, Node.js 24, Ruby, Bash, Git, jq, ShellCheck, and GNU utilities. `repo-check` installs locked npm dependencies with install scripts disabled, runs the explicit portable mode (`bash tests/run_all.sh --portable`: Node, Python and ShellCheck checks), then validates the plugin archive with the validator from the same pinned Omarchy revision as CI; no desktop installation is required. The ordinary `npm test` runs the full gate through `scripts/test-headless`, which needs rootless Podman or Docker on the host. See [TESTING.md](../TESTING.md) for the full matrix. Live camera, microphone, screen capture, PipeWire, compositor, and privileged operations require their owning Linux/Omarchy host and explicit authorization.

Commit `devenv.lock` with deliberate input updates. Local state and `devenv.local.nix` / `devenv.local.yaml` overrides are ignored. Existing Nix cache settings are used without changing daemon trust.

## Docker and Podman

Build and load the development image, then run a command with a local engine:

```sh
python3 scripts/development-container.py build podman
python3 scripts/development-container.py run podman -- bash -c 'npm ci --ignore-scripts --no-audit && bash tests/run_all.sh --portable'
# Substitute docker for podman to use Docker.
```

Omit the command for an interactive Bash shell. The helper mounts the checkout at `/workspace`, runs with the caller's UID/GID, and uses Podman's keep-id mapping. It forwards arguments and exit status without constructing a shell command. These mounts require a local engine with access to the checkout path; remote Docker daemons need their own source transfer. Paths containing commas are rejected because they cannot be represented by this mount syntax.

The image contains tools, not checkout files. Build archives live under `.devenv/containers/` and are never uploaded by the helper. Existing production images and Compose stacks are separate from this development image.

## Apple container

[Apple container](https://github.com/apple/container) requires a supported Apple-silicon Mac. Start its runtime according to Apple's installation guide. With a Linux Nix builder configured:

```sh
python3 scripts/development-container.py build apple
python3 scripts/development-container.py run apple -- bash -c 'npm ci --ignore-scripts --no-audit && bash tests/run_all.sh --portable'
```

The helper exports an OCI archive and uses `container image load`. Native ARM Macs target `aarch64-linux`; x86 Linux builds target `x86_64-linux`. [Building Linux images from macOS requires a Linux builder](https://devenv.sh/containers/). This workflow does not assume Apple container implements Docker Compose or Docker's daemon API.

Apple execution is not verified by Linux tests. Quickshell, Wayland, and privacy-device behavior require a supported Linux/Omarchy host. Successful container validation does not establish those capabilities.

The tracked inputs use devenv 2.4.0. Its installed CLI is pinned to the same
reviewed commit in CI. The scoped `--accept-flake-config` belongs only to that
immutable outer CLI flake; it does not globally trust repository flake settings.
Keep the standard `nixbld` build group. Explicit hook inputs preserve the existing
locked hook graph after the 2.x migration. The reviewed nix2container revision is
pinned for the compatible archive-copy implementation; keep all other root
inputs unchanged during this update.

The local helper uses `devenv container copy shell --registry ...` with the
registry option on the copy subcommand. Docker and OCI exports retain their
existing engine load and non-root checkout contracts. Updating a lockfile is
separate from proving the actual native and generated-image development checks.
