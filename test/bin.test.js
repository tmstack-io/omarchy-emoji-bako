// bin/ のスクリプトを実際に動かして確かめる。
// 使用回数のファイルは一時フォルダに向け、クリップボードには触れない（wl-copy などは偽物に差し替える）。
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { spawnSync } = require("node:child_process")
const cases = require("./backup-cases.js")

const bin = path.join(__dirname, "..", "bin")

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "emojibako-test-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function run(script, args, dir, extraEnv, input) {
  return spawnSync(path.join(bin, script), args, {
    cwd: dir,
    input: input || "",
    encoding: "utf8",
    env: Object.assign({}, process.env, { XDG_STATE_HOME: path.join(dir, "state"), XDG_CONFIG_HOME: path.join(dir, "config"), LANG: "ja_JP.UTF-8", LC_ALL: "", LC_MESSAGES: "" }, extraEnv),
  })
}

function usageFile(dir) {
  return path.join(dir, "state", "emojibako", "usage.json")
}

function writeUsage(dir, text) {
  fs.mkdirSync(path.dirname(usageFile(dir)), { recursive: true })
  fs.writeFileSync(usageFile(dir), text)
}

function readCounts(dir) {
  return JSON.parse(fs.readFileSync(usageFile(dir), "utf8")).counts
}

for (const testCase of cases.valid) {
  test("usage-import: 読み込める（" + testCase.name + "）", (t) => {
    const dir = sandbox(t)
    writeUsage(dir, '{"counts": {"🐈": 7}}')
    fs.writeFileSync(path.join(dir, "backup.json"), testCase.text)
    const result = run("usage-import", ["--yes", "backup.json"], dir)
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /書き出したコンピュータ: MacA/)
    assert.match(result.stdout, /書き出した日時: 2027-01-15T08:00:00Z/)
    assert.match(result.stdout, new RegExp("絵文字の種類: " + Object.keys(testCase.counts).length))
    // 足し合わせず、置き換える
    assert.deepEqual(readCounts(dir), testCase.counts)
  })
}

for (const testCase of cases.invalid) {
  test("usage-import: 読み込まない（" + testCase.name + "）", (t) => {
    const dir = sandbox(t)
    writeUsage(dir, '{"counts": {"🐈": 7}}')
    fs.writeFileSync(path.join(dir, "backup.json"), testCase.text)
    const result = run("usage-import", ["--yes", "backup.json"], dir)
    assert.notEqual(result.status, 0)
    assert.equal(result.stderr.trim(), cases.message(testCase))
    assert.deepEqual(readCounts(dir), { "🐈": 7 })
  })
}

test("usage-import: 確認で y と答えると読み込み、それ以外ではやめる", (t) => {
  const dir = sandbox(t)
  writeUsage(dir, '{"counts": {"🐈": 7}}')
  fs.writeFileSync(path.join(dir, "backup.json"), cases.backup({ counts: { "😀": 3 } }))

  const declined = run("usage-import", ["backup.json"], dir, {}, "n\n")
  assert.notEqual(declined.status, 0)
  assert.deepEqual(readCounts(dir), { "🐈": 7 })

  const noAnswer = run("usage-import", ["backup.json"], dir, {}, "")
  assert.notEqual(noAnswer.status, 0)
  assert.deepEqual(readCounts(dir), { "🐈": 7 })

  const accepted = run("usage-import", ["backup.json"], dir, {}, "y\n")
  assert.equal(accepted.status, 0, accepted.stderr)
  assert.deepEqual(readCounts(dir), { "😀": 3 })
})

test("usage-import: 使用回数のファイルがなくても読み込める", (t) => {
  const dir = sandbox(t)
  fs.writeFileSync(path.join(dir, "backup.json"), cases.backup({ counts: { "🫩": 2 } }))
  const result = run("usage-import", ["--yes", "backup.json"], dir)
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(readCounts(dir), { "🫩": 2 })
})

test("usage-import: 表示言語が日本語でなければ英語で伝える", (t) => {
  const dir = sandbox(t)
  fs.writeFileSync(path.join(dir, "backup.json"), "not json")
  const result = run("usage-import", ["--yes", "backup.json"], dir, { LANG: "en_US.UTF-8" })
  assert.notEqual(result.status, 0)
  assert.equal(result.stderr.trim(), "This is not an EmojiBako usage backup.")
})

test("usage-export: 書き出したファイルを読み込むと、同じ内容に戻る", (t) => {
  const dir = sandbox(t)
  const counts = { "😀": 3, "👨‍👩‍👧": 1 }
  writeUsage(dir, JSON.stringify({ counts: counts }))

  const exported = run("usage-export", [], dir)
  assert.equal(exported.status, 0, exported.stderr)
  const files = fs.readdirSync(dir).filter((name) => /^EmojiBako-usage-.+-\d{4}-\d{2}-\d{2}\.json$/.test(name))
  assert.equal(files.length, 1)
  assert.ok(exported.stdout.includes(path.join(dir, files[0])))

  const backup = JSON.parse(fs.readFileSync(path.join(dir, files[0]), "utf8"))
  assert.equal(backup.format, "io.tmstack.EmojiBako.usageBackup")
  assert.equal(backup.formatVersion, 1)
  assert.match(backup.exportedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
  assert.equal(backup.computerName, os.hostname())
  assert.deepEqual(backup.counts, counts)

  writeUsage(dir, '{"counts": {}}')
  const imported = run("usage-import", ["--yes", files[0]], dir)
  assert.equal(imported.status, 0, imported.stderr)
  assert.deepEqual(readCounts(dir), counts)
})

test("usage-export: 使用回数が空でも、ファイルがなくても書き出せる", (t) => {
  const dir = sandbox(t)
  const result = run("usage-export", [], dir)
  assert.equal(result.status, 0, result.stderr)
  const file = fs.readdirSync(dir).find((name) => name.startsWith("EmojiBako-usage-"))
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")).counts, {})
})

test("usage-export: 使用回数のファイルが不正なら書き出さない", (t) => {
  const dir = sandbox(t)
  writeUsage(dir, '{"counts": {"😀": "3"}}')
  const result = run("usage-export", [], dir)
  assert.notEqual(result.status, 0)
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith("EmojiBako-usage-")).length, 0)
})

// bin/insert: wl-paste、wl-copy、wtype を、呼ばれ方を記録するだけの偽物に差し替える
function insertSandbox(t, options) {
  const dir = sandbox(t)
  const stubs = path.join(dir, "stubs")
  fs.mkdirSync(stubs)
  const log = path.join(dir, "calls.log")
  const stub = function(name, body) {
    fs.writeFileSync(path.join(stubs, name), "#!/bin/bash\n" + body, { mode: 0o755 })
  }
  stub("wl-paste", [
    'if [[ " $* " == *" --list-types "* ]]; then',
    '  [[ -n $STUB_TYPES ]] || { echo "Nothing is copied" >&2; exit 1; }',
    '  printf "%s\\n" "$STUB_TYPES"',
    "else",
    '  echo "wl-paste $*" >>"$STUB_LOG"',
    '  printf "%s" "$STUB_CONTENT"',
    "fi",
  ].join("\n"))
  stub("wl-copy", [
    'echo "wl-copy $* <$(cat)>" >>"$STUB_LOG"',
    'if [[ " $* " == *" --foreground "* ]]; then',
    // 利用者が待ち時間のうちに別の内容をコピーすると、wl-copy --foreground は自分で終了する
    '  [[ -n $STUB_USER_COPIES ]] && exit 0',
    "  exec sleep 30",
    "fi",
  ].join("\n"))
  stub("wtype", 'echo "wtype $*" >>"$STUB_LOG"')
  fs.mkdirSync(path.join(dir, "config", "emojibako"), { recursive: true })
  fs.writeFileSync(path.join(dir, "config", "emojibako", "config.json"), JSON.stringify({ clipboardRestoreDelay: options.delay === undefined ? 0.3 : options.delay }))
  const result = run("insert", options.args || ["🐈"], dir, {
    PATH: stubs + ":" + process.env.PATH,
    XDG_RUNTIME_DIR: dir,
    STUB_LOG: log,
    STUB_TYPES: options.types || "",
    STUB_CONTENT: options.content || "",
    STUB_USER_COPIES: options.userCopies ? "1" : "",
  })
  const calls = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : []
  const leftovers = fs.readdirSync(dir).filter((name) => name.startsWith("emojibako-clipboard."))
  return { result, calls, leftovers }
}

test("insert: 絵文字を置いて Shift+Insert を送り、元の文字列を書き戻す", (t) => {
  const { result, calls, leftovers } = insertSandbox(t, { types: "text/html\ntext/plain;charset=utf-8\ntext/plain", content: "before" })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(calls, [
    "wl-paste --no-newline --type text/plain;charset=utf-8",
    "wl-copy --type text/plain --sensitive --foreground <🐈>",
    "wtype -M shift -k Insert -m shift",
    "wl-copy --type text/plain;charset=utf-8 <before>",
  ])
  assert.deepEqual(leftovers, [])
})

test("insert: 文字列がなければ画像を、それもなければ一覧の先頭の形式を退避する", (t) => {
  const image = insertSandbox(t, { types: "image/jpeg\nimage/png", content: "PNG" })
  assert.equal(image.calls[0], "wl-paste --no-newline --type image/png")
  assert.equal(image.calls[3], "wl-copy --type image/png <PNG>")

  const other = insertSandbox(t, { types: "application/x-custom\nimage/jpeg", content: "DATA" })
  assert.equal(other.calls[0], "wl-paste --no-newline --type application/x-custom")
  assert.equal(other.calls[3], "wl-copy --type application/x-custom <DATA>")
})

test("insert: クリップボードが空だった場合は、書き戻さない", (t) => {
  const { result, calls } = insertSandbox(t, { types: "" })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(calls, [
    "wl-copy --type text/plain --sensitive --foreground <🐈>",
    "wtype -M shift -k Insert -m shift",
  ])
})

test("insert: 待ち時間のうちに利用者が別の内容をコピーした場合は、書き戻さない", (t) => {
  const { result, calls, leftovers } = insertSandbox(t, { types: "text/plain", content: "before", userCopies: true })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(calls, [
    "wl-paste --no-newline --type text/plain",
    "wl-copy --type text/plain --sensitive --foreground <🐈>",
    "wtype -M shift -k Insert -m shift",
  ])
  assert.deepEqual(leftovers, [])
})

test("insert: パスワード管理ソフトが置いた内容は、履歴に残さない印を付けて書き戻す", (t) => {
  const { calls } = insertSandbox(t, { types: "text/plain\nx-kde-passwordManagerHint", content: "secret" })
  assert.equal(calls[3], "wl-copy --type text/plain --sensitive <secret>")
})

test("insert: 絵文字が渡されなければ何もしない", (t) => {
  const { result, calls } = insertSandbox(t, { args: [], types: "text/plain", content: "before" })
  assert.equal(result.status, 0)
  assert.deepEqual(calls, [])
})
