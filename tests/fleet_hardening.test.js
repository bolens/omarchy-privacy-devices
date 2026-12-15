const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { execFileSync } = require("node:child_process")

const read = path => fs.readFileSync(path, "utf8")
const ci = read(".github/workflows/ci.yml")
const release = read(".github/workflows/release.yml")
const dependabot = read(".github/dependabot.yml")
const packageMetadata = JSON.parse(read("package.json"))
const compatibility = read(".woodpecker/compatibility.yml")
const compatibilityScript = read("scripts/woodpecker-compatibility.sh")
const labeler = read(".github/labeler.yml")
const labelsWorkflow = read(".github/workflows/labels.yml")
const issueForms = fs.readdirSync(".github/ISSUE_TEMPLATE")
  .filter(name => name.endsWith(".yml") && name !== "config.yml")
  .map(name => read(`.github/ISSUE_TEMPLATE/${name}`))
const capture = fs.existsSync("scripts/capture-screenshots")
  ? read("scripts/capture-screenshots")
  : ""
const runner = read("tests/run_all.sh")
const preCommit = read("scripts/pre-commit")

assert.match(ci, /bolens\/\.github\/\.github\/workflows\/reusable-actionlint\.yml@b179e4783aca035374a85da9676e0be893fa1701/)
assert.match(ci, /security-audit: true/)
assert.match(ci, /dorny\/paths-filter@ceb8a2b8f2d89434be7ff52d3de7ec3738c5cc9d/)
assert.equal((ci.match(/'\.github\/labeler\.yml'/g) || []).length, 2)
assert.match(ci, /filters:\s*\|[\s\S]*?plugin:[\s\S]*?'\.github\/labeler\.yml'[\s\S]*?repository:/)
assert.match(ci, /repository:[\s\S]*?'\.github\/labeler\.yml'/)
assert.match(ci, /plugin:\s*\$\{\{\s*github\.event_name\s*!=\s*'pull_request'\s*\|\|\s*steps\.filter\.outputs\.plugin\s*==\s*'true'\s*\}\}/)
assert.match(ci, /repository:\s*\$\{\{\s*github\.event_name\s*!=\s*'pull_request'\s*\|\|\s*steps\.filter\.outputs\.repository\s*==\s*'true'\s*\}\}/)
assert.equal((ci.match(/CHANGES_RESULT:\s*\$\{\{ needs\.changes\.result \}\}/g) || []).length, 2)
assert.equal((ci.match(/\[\[ "\$CHANGES_RESULT" == success \]\]/g) || []).length, 2)
assert.equal((ci.match(/\[\[ "\$SELECTED" == true \|\| "\$SELECTED" == false \]\]/g) || []).length, 2)
assert.match(ci, /plugin-result:[\s\S]*name: Plugin[\s\S]*if: always\(\) && inputs\.release_validation/)
assert.match(ci, /repository-result:[\s\S]*name: Repository[\s\S]*if: always\(\)/)
assert.match(ci, /actions\/setup-node@[a-f0-9]{40}(?:\s|$)/)
assert.match(ci, /shellcheck/)
assert.match(ci, /lycheeverse\/lychee-action@e7477775783ea5526144ba13e8db5eec57747ce8/)
assert.match(ci, /--exclude-path '[^']*node_modules/)
assert.match(ci, /accessibility\.score\s*===\s*1|score\s*===\s*1/)
assert.match(ci, /13f18b2cb7286fb54f87daf571a031aa6af3d8f0/)
assert.match(ci, /concurrency:[\s\S]*cancel-in-progress:\s*true/)
assert.doesNotMatch(ci, /runs-on:\s*ubuntu-latest/)
assert.match(ci, /PRIVATE KEY\|gh\[pousr\]_/)

assert.match(compatibility, /- event: cron\n    cron: compatibility/)
assert.ok(!fs.existsSync(".github/workflows/compatibility.yml"), "compatibility runs natively in Woodpecker")
// GitHub blocks pull_request_target on public repositories by default; only
// same-repository, non-Dependabot pull requests can receive a label token.
assert.doesNotMatch(labelsWorkflow, /^\s*pull_request_target:/m)
assert.match(labelsWorkflow, /^  pull_request:\n    types: \[opened, synchronize, reopened\]/m)
assert.match(labelsWorkflow, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/)
assert.match(labelsWorkflow, /github\.actor != 'dependabot\[bot\]'/)
assert.doesNotMatch(read(".github/workflows/auto-assign.yml"), /^\s*pull_request_target:/m)
assert.match(labelsWorkflow, /permissions:\s*\{\}/)
assert.match(labelsWorkflow, /pull-requests:\s*write/)
assert.doesNotMatch(labelsWorkflow, /issues:\s*write/)
assert.doesNotMatch(labelsWorkflow, /actions\/checkout@/)
assert.match(labelsWorkflow, /actions\/labeler@bf12e9b00b37c5c0ca2b87b79b2daf7891dbda13/)
assert.match(labelsWorkflow, /sync-labels:\s*true/)
for (const label of ["bug", "enhancement", "documentation", "dependencies", "docker", "github-actions", "ci", "tests", "qml", "javascript", "shell", "site", "metadata", "release"])
  assert.match(labeler, new RegExp(`^${label}:`, "m"))
assert.ok(issueForms.length >= 2)
for (const form of issueForms) assert.match(form, /^labels: .*needs-triage/m)
// Keep every native and retained consumer on the same immutable toolchain.
const nativeToolchain = read(".woodpecker/plugin.yml").match(/ghcr\.io\/bolens\/omarchy-plugin-ci@sha256:[0-9a-f]{64}/g) || []
assert.equal(nativeToolchain.length, 2, "preparation and offline validation require pinned images")
assert.equal(new Set(nativeToolchain).size, 1, "native steps must use the same admitted image")
for (const [consumer, count] of [[ci, 1], [compatibility, 2], [read(".woodpecker/site.yml"), 1]]) {
  const images = consumer.match(/ghcr\.io\/bolens\/omarchy-plugin-ci@sha256:[0-9a-f]{64}/g) || []
  assert.deepEqual(images, Array(count).fill(nativeToolchain[0]), "every consumer must share the native immutable image")
}
assert.doesNotMatch(ci, /\bpacman\s+-Syu\b/)
assert.doesNotMatch(compatibility, /\bpacman\s+-Syu\b/)
assert.match(compatibility, /13f18b2cb7286fb54f87daf571a031aa6af3d8f0/)
assert.match(compatibility, /woodpecker-compatibility\.sh quattro/)
assert.match(compatibility, /- name: quattro-canary\n(?:    .+\n)*?    failure: ignore/, "the canary reports drift without failing")
assert.doesNotMatch(compatibility.split("- name: quattro-canary")[0], /failure: ignore/, "the supported release must pass")
assert.match(compatibility, /- event: manual/)
assert.match(compatibilityScript, /npm ci --ignore-scripts/)
assert.match(compatibilityScript, /\[\[ \$# == 1 && \$1 =~ \^\[A-Za-z0-9\._\/-\]\+\$ \]\]/, "only a plain Omarchy ref is accepted")
assert.match(compatibilityScript, /scratch=\$\(mktemp -d\)\ntrap 'rm -rf -- "\$scratch"' EXIT/,
  "the fetched Omarchy tree and HOME/XDG roots are private and removed")
assert.match(compatibilityScript, /export HOME="\$scratch\/home" XDG_CONFIG_HOME="\$scratch\/config"/)
assert.match(compatibilityScript, /OMARCHY_PLUGIN_VALIDATE="\$omarchy\/bin\/omarchy-plugin-validate"/,
  "archive validation uses the fetched revision, not a host install")
assert.match(compatibilityScript, /PRIVACY_RUNTIME_TESTS=never/)
assert.match(compatibilityScript, /with-qml-imports\.sh "\$omarchy\/shell" npm test\n/)
assert.match(compatibilityScript, /with-qml-imports\.sh "\$omarchy\/shell" bash -c "\$COMPATIBILITY_EXTRA"\n/)
for (const step of compatibility.split("  - name: ").slice(1))
  assert.match(step, /^      COMPATIBILITY_EXTRA: scripts\/lint-qml$/m, "both compatibility steps run strict QML lint")
assert.match(runner, /git archive HEAD \| tar -x -C "\$validation_dir"/)
assert.match(runner, /omarchy plugin validate "\$validation_dir"/)
assert.match(preCommit, /archive "\$\(git -C "\$root" write-tree\)"/)
assert.match(preCommit, /^npm run test:portable$/m, "commits run the portable suite only")
assert.doesNotMatch(preCommit, /^[^#\n]*npm test/m)
assert.ok(fs.statSync(".githooks/pre-commit").mode & 0o100)

assert.match(release, /actions\/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8/)
assert.match(release, /id-token:\s*write/)
assert.match(release, /attestations:\s*write/)
assert.match(release, /validate:[\s\S]*?checks:\s*write/)
assert.match(ci, /workflow_call:\n    inputs:\n      release_validation:[\s\S]*?type: boolean\n        default: true/,
  "existing reusable callers must retain hosted plugin validation by default")
for (const job of ["plugin-fast", "plugin-qml"]) {
  const block = ci.match(new RegExp(`^  ${job}:\\n[\\s\\S]*?(?=^  \\S)`, "m"))
  assert.ok(block, `missing hosted release validation job: ${job}`)
  assert.match(block[0], /if: inputs\.release_validation && needs\.changes\.outputs\.plugin == 'true'/,
    "ordinary PR/main validation must be native; reusable releases remain explicit")
}
const releaseValidateJob = release.match(/^  validate:\n[\s\S]*?(?=^  \S)/m)
assert.ok(releaseValidateJob, "release workflow must define the reusable validate job")
assert.match(releaseValidateJob[0], /uses: \.\/\.github\/workflows\/ci\.yml\n    with:\n      release_validation: true/,
  "signed releases must explicitly keep the full hosted plugin validation gate")
assert.match(releaseValidateJob[0], /^    permissions:\n(?:(?:      .+)\n)*?      pull-requests:\s*read$/m)
assert.match(release, /concurrency:[\s\S]*cancel-in-progress:\s*false/)
assert.doesNotMatch(release, /runs-on:\s*ubuntu-latest/)
assert.match(release, /persist-credentials:\s*false/)

assert.equal(packageMetadata.engines.node, ">=24.19.0")
assert.equal(packageMetadata.packageManager, "npm@11.19.0")
assert.equal((dependabot.match(/interval:\s*weekly/g) || []).length, 3)
assert.match(dependabot, /package-ecosystem:\s*docker[\s\S]*directory:\s*["']?\/\.devcontainer/)

assert.ok(fs.statSync("scripts/capture-screenshots").mode & 0o100)
assert.match(capture, /trap .*?(cleanup|restore)/)
assert.match(capture, /restore/)
assert.match(capture, /--verify/)
assert.match(capture, /--report/)
assert.doesNotMatch(capture, /quickshell\s+(kill|--kill)|qs\s+kill/)

console.log("Fleet hardening contracts passed")

// A graphical workstation must not turn an ordinary push into a desktop test;
// the full gate is the opt-in isolated headless container.
const hookSandbox = fs.mkdtempSync(path.join(os.tmpdir(), "privacy-push-hook-"))
try {
  const stubs = {
    git: 'printf "%s\\n" "$HOOK_TEST_ROOT"',
    npm: 'if [ "$1" = test ] || [ "$1" = run ]; then printf "%s\\n" "$*"; fi',
    python3: ':',
    ruby: ':',
    actionlint: ':',
    zizmor: ':',
  }
  for (const [name, body] of Object.entries(stubs))
    fs.writeFileSync(path.join(hookSandbox, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
  const env = { ...process.env, PATH: `${hookSandbox}:${process.env.PATH}`, HOOK_TEST_ROOT: process.cwd() }
  delete env.PRIVACY_RUNTIME_TESTS
  delete env.PLUGIN_PREPUSH_HEADLESS
  const runHook = overrides => execFileSync("bash", [".githooks/pre-push"], {
    env: { ...env, ...overrides }, encoding: "utf8",
  }).trim()
  const tests = output => output.split("\n").filter(line => /^(test|run test)/.test(line))
  assert.deepEqual(tests(runHook({ WAYLAND_DISPLAY: "wayland-1" })), ["run test:portable", "run test:docs"],
    "ordinary pushes run portable checks even inside a graphical session")
  assert.deepEqual(tests(runHook({ PLUGIN_PREPUSH_HEADLESS: "1" })),
    ["run test:portable", "run test:headless", "run test:docs"], "the full gate is an explicit headless opt-in")
} finally {
  fs.rmSync(hookSandbox, { recursive: true, force: true })
}
