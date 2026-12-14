const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

const root = path.join(__dirname, "..")
const runnerPath = path.join(__dirname, "run_all.sh")
const runner = fs.existsSync(runnerPath) ? fs.readFileSync(runnerPath, "utf8") : ""
const ci = fs.readFileSync(path.join(root, ".github", "workflows", "ci.yml"), "utf8")
const testing = fs.readFileSync(path.join(root, "TESTING.md"), "utf8")
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"))
const qmlLintPath = path.join(root, "scripts", "lint-qml")
assert.ok(fs.existsSync(qmlLintPath), "one shared QML lint entry point must exist")
const qmlLint = fs.readFileSync(qmlLintPath, "utf8")
const live = fs.readFileSync(path.join(root, "scripts", "verify-live"), "utf8")
const qmlModule = fs.readFileSync(path.join(root, "qmldir"), "utf8")
const qmlLintPolicy = fs.readFileSync(path.join(root, ".qmllint.ini"), "utf8")

assert.match(runner, /for test_file in tests\/\*\.test\.js/, "the canonical runner must discover every JavaScript suite")
assert.match(runner, /python3 -m unittest discover -s tests -p 'test_\*\.py'/, "the canonical runner must discover every Python suite")
for (const helper of ["privacy-audio-devices", "privacy-diagnostics", "privacy-history", "privacy-location", "privacy-menu-entry", "privacy-observe", "privacy-settings"])
  assert.match(runner, new RegExp(`python3 -m py_compile[^\\n]*${helper}`), `the canonical runner must compile ${helper}`)
assert.match(runner, /shellcheck[\s\S]*?privacy-control[\s\S]*?tests\/run_qml_runtime\.sh[\s\S]*?tests\/fixtures\/\*/, "the canonical runner must lint runtime, maintainer, and fixture shell scripts")
assert.match(runner, /runtime_mode=\$\{PRIVACY_RUNTIME_TESTS:-never\}/, "the canonical runner must expose one opt-in session runtime switch")
assert.match(runner, /tests\/run_qml_runtime\.sh/, "the canonical runner must be able to execute the runtime QML suite")
assert.match(runner, /PRIVACY_RUNTIME_TESTS must be always or never/, "the canonical runner must reject invalid runtime modes")
assert.match(runner, /^  always\|never\|auto\) ;;$/m, "legacy auto stays accepted")
assert.match(runner, /if \[\[ \$runtime_mode == always \]\]; then[\s\S]*?tests\/run_qml_runtime\.sh/,
  "only an explicit always reaches the session harnesses; auto means never")
{
  // Invalid modes and arguments fail before any suite runs, including in portable mode.
  const run = (args, env) => spawnSync("bash", [runnerPath, ...args], { cwd: root, encoding: "utf8", env: { ...process.env, ...env } })
  const invalid = run(["--portable"], { PRIVACY_RUNTIME_TESTS: "sometimes" })
  assert.equal(invalid.status, 2, invalid.stderr)
  assert.match(invalid.stderr, /PRIVACY_RUNTIME_TESTS must be always or never/)
  assert.equal(run(["--bogus"], {}).status, 2)
  // An explicit session run without prepared imports refuses instead of
  // delegating to the container, which can never see the host display.
  const session = run([], { PRIVACY_RUNTIME_TESTS: "always", OMARCHY_SHELL_ROOT: "", CONTAINER_ENGINE: "/nonexistent/engine" })
  assert.equal(session.status, 2, session.stderr)
  assert.match(session.stderr, /bash scripts\/with-qml-imports\.sh "\$OMARCHY_PATH\/shell" npm test/)
  assert.doesNotMatch(session.stdout, /running the full gate headless/)
}
{
  // A failed dependency check must not leave owned temporary state behind.
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "privacy-runtime-deps-"))
  try {
    const missing = spawnSync("bash", [path.join(__dirname, "run_qml_runtime.sh")], { cwd: root, encoding: "utf8",
      env: { ...process.env, QUICKSHELL_BIN: "true", OMARCHY_SHELL_ROOT: path.join(sandbox, "absent-shell"), TMPDIR: sandbox } })
    assert.equal(missing.status, 1, missing.stderr)
    assert.match(missing.stderr, /Omarchy Shell modules not found/)
    assert.deepEqual(fs.readdirSync(sandbox), [], "no runtime directory may leak")
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true })
  }
}
assert.match(runner, /OMARCHY_PLUGIN_VALIDATE/,
  "the canonical runner must accept CI's pinned validator command")
assert.match(ci, /OMARCHY_PLUGIN_VALIDATE: \.omarchy\/bin\/omarchy-plugin-validate/,
  "CI must pass its pinned validator to the canonical runner")
for (const helper of ["privacy-action", "scripts/build-site.sh"])
  assert.match(runner, new RegExp(`shellcheck[\\s\\S]*?${helper.replace(".", "\\.")}`), `the canonical runner must lint ${helper}`)
assert.match(ci, /name: Run behavior suite[\s\S]*?run: tests\/run_all\.sh/, "CI must delegate the behavior suite to the canonical runner")
const pluginJob = ci.slice(ci.indexOf("\n  plugin-fast:\n"), ci.indexOf("\n  plugin-qml:\n"))
assert.ok(pluginJob.indexOf("run: npm ci") >= 0 && pluginJob.indexOf("run: npm ci") < pluginJob.indexOf("run: tests/run_all.sh"),
  "the plugin job must install declared test dependencies before the canonical suite")
assert.equal(packageJson.scripts.test, "bash tests/run_all.sh", "npm test must delegate to the canonical runner")
assert.match(testing, /npm test/, "the contributor testing entry point must use the canonical runner")
assert.match(testing, /PRIVACY_RUNTIME_TESTS=always/, "testing guidance must describe the forced runtime-QML path")
assert.match(qmlLint, /\.\/\*\.qml[\s\S]*?\.\/tests\/qml\/\*\.qml[\s\S]*?sort/,
  "QML linting must discover production and runtime harnesses deterministically")
assert.match(qmlLint, /printf '%s\\n' \.\/\*\.qml \.\/tests\/qml\/\*\.qml \| LC_ALL=C sort/,
  "QML lint order must not depend on the caller's locale collation")
{
  // Regression: under a natural-language locale, sort interleaves tests/qml
  // harnesses with root components. The lint inventory must stay byte-ordered.
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "privacy-lint-order-"))
  try {
    const record = path.join(sandbox, "args")
    const stub = path.join(sandbox, "qmllint")
    fs.writeFileSync(stub, `#!/bin/sh\n[ -e "${record}" ] || printf '%s\\n' "$@" > "${record}"\nexit 0\n`, { mode: 0o755 })
    const env = { ...process.env, QMLLINT: stub, LC_ALL: "en_US.UTF-8", LANG: "en_US.UTF-8", TMPDIR: sandbox }
    for (const name of ["OMARCHY_SHELL_ROOT", "OMARCHY_PATH", "QML_TOOLING_IMPORT_ROOT"]) delete env[name]
    // The stub cannot satisfy the real-linter controls afterwards; only the first invocation matters.
    spawnSync("bash", [qmlLintPath], { cwd: root, encoding: "utf8", env, timeout: 30000 })
    const linted = fs.readFileSync(record, "utf8").trim().split("\n").filter(arg => arg.endsWith(".qml"))
    const byteOrder = (a, b) => (Buffer.compare(Buffer.from(a), Buffer.from(b)))
    const expected = [
      ...fs.readdirSync(root).filter(name => name.endsWith(".qml")).map(name => `./${name}`),
      ...fs.readdirSync(path.join(root, "tests", "qml")).filter(name => name.endsWith(".qml")).map(name => `./tests/qml/${name}`),
    ].sort(byteOrder).map(name => name.startsWith("./tests/qml/") ? name.slice("./tests/qml/".length) : name)
    assert.deepEqual(linted, expected, "lint inventory must be byte-ordered under any locale")
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true })
  }
}
assert.match(qmlLint, /QMLLINT:-\/usr\/lib\/qt6\/bin\/qmllint/,
  "local linting must prefer the current Qt 6 qmllint")
assert.match(qmlModule, /^module io\.github\.bolens\.privacy_devices$/m)
assert.match(qmlModule, /^PrivacySettingsController 1\.0 PrivacySettingsController\.qml$/m)
assert.match(qmlLintPolicy, /^UnreachableCode=error$/m)
assert.match(ci, /QMLLINT=\/usr\/lib\/qt6\/bin\/qmllint[\s\S]*?scripts\/lint-qml/,
  "CI must use the same QML lint inventory as contributors")
assert.match(testing, /scripts\/lint-qml/, "testing guidance must advertise the shared QML lint entry point")
assert.match(live, /diagnostics summary/)
assert.match(live, /toggle __invalid__/)
assert.doesNotMatch(live, /\b(clearHistory|lockdown|refresh|rescan)\b/,
  "live IPC verification must remain read-only")
assert.equal(packageJson.scripts["verify:live"], "bash scripts/verify-live")

console.log("canonical test runner checks passed")
