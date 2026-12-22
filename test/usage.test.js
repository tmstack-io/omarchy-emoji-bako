// 設計書8章: 使用回数、よく使う絵文字、バックアップの検証
const test = require("node:test")
const assert = require("node:assert/strict")
const Usage = require("../UsageStore.js")
const cases = require("./backup-cases.js")

test("parseUsage: 使用回数を読む", () => {
  assert.deepEqual(Usage.parseUsage('{"counts": {"😀": 3, "🐈": 1}}'), { counts: { "😀": 3, "🐈": 1 }, error: null })
  assert.deepEqual(Usage.parseUsage('{"counts": {}}'), { counts: {}, error: null })
})

test("parseUsage: 形式が不正なら、使用回数なしと理由を返す", () => {
  for (const text of ["", "not json", "[]", "{}", '{"counts": []}', '{"counts": {"😀": 0}}', '{"counts": {"😀": "3"}}', '{"counts": {"😀": 1.5}}']) {
    const result = Usage.parseUsage(text)
    assert.deepEqual(result.counts, {}, text)
    assert.equal(typeof result.error, "string", text)
  }
})

test("serializeUsage: 書いたものを読むと同じ内容に戻る", () => {
  const counts = { "😀": 3, "👨‍👩‍👧": 1 }
  assert.deepEqual(Usage.parseUsage(Usage.serializeUsage(counts)).counts, counts)
})

test("increment: 1つ増やす。元の使用回数は変えない", () => {
  const counts = { "😀": 3 }
  assert.deepEqual(Usage.increment(counts, "😀"), { "😀": 4 })
  assert.deepEqual(Usage.increment(counts, "🐈"), { "😀": 3, "🐈": 1 })
  assert.deepEqual(counts, { "😀": 3 })
  assert.deepEqual(Usage.increment({ "😀": Usage.MAX_COUNT }, "😀"), { "😀": Usage.MAX_COUNT })
})

test("frequentlyUsed: 使用回数の多い順、同じなら文字コード順", () => {
  const counts = { "😀": 2, "🐈": 5, "❤️": 2, "🎉": 2 }
  const all = function() { return true }
  // ❤（U+2764）、🎉（U+1F389）、😀（U+1F600）の順
  assert.deepEqual(Usage.frequentlyUsed(counts, all), ["🐈", "❤️", "🎉", "😀"])
})

test("frequentlyUsed: 文字コード順は、UTF-16の並びではなくコードポイントで比べる", () => {
  // U+FF03（全角の＃）は U+1F600 より前。UTF-16では 0xFF03 が 0xD83D より後ろになる
  assert.ok(Usage.compareByCodePoint("＃", "😀") < 0)
  assert.ok(Usage.compareByCodePoint("😀", "😀") === 0)
  assert.ok(Usage.compareByCodePoint("🏳️", "🏳️‍🌈") < 0)
})

test("frequentlyUsed: 最大50件", () => {
  const counts = {}
  for (let i = 0; i < 60; i++) counts[String.fromCodePoint(0x1F600 + i)] = 60 - i
  const result = Usage.frequentlyUsed(counts, function() { return true })
  assert.equal(result.length, 50)
  assert.equal(result[0], "😀")
})

test("frequentlyUsed: 絵文字データにない絵文字は外す。使用回数は消さない", () => {
  const counts = { "😀": 1, "🫩": 9 }
  const known = function(char) { return char === "😀" }
  assert.deepEqual(Usage.frequentlyUsed(counts, known), ["😀"])
  assert.deepEqual(counts, { "😀": 1, "🫩": 9 })
})

test("makeBackup: 形式、版、秒までのUTCの日時を入れる", () => {
  const backup = Usage.makeBackup({ "😀": 3 }, "MacA", new Date(Date.UTC(2027, 0, 15, 8, 0, 0, 123)))
  assert.deepEqual(backup, {
    format: "io.tmstack.EmojiBako.usageBackup",
    formatVersion: 1,
    exportedAt: "2027-01-15T08:00:00Z",
    computerName: "MacA",
    counts: { "😀": 3 },
  })
})

test("makeBackup: 書き出して読み込むと同じ内容に戻る", () => {
  const counts = { "😀": 3, "👨‍👩‍👧": 1 }
  const text = JSON.stringify(Usage.makeBackup(counts, "MacA", new Date(Date.UTC(2027, 0, 15, 8, 0, 0))))
  assert.deepEqual(Usage.validateBackup(text), { ok: true, exportedAt: "2027-01-15T08:00:00Z", computerName: "MacA", counts: counts })
})

test("backupFileName: コンピュータ名の / と : を - に置き換える", () => {
  assert.equal(Usage.backupFileName("Tom's Mac/Studio:2", new Date(2026, 9, 20)), "EmojiBako-usage-Tom's Mac-Studio-2-2026-10-20.json")
})

for (const testCase of cases.valid) {
  test("validateBackup: 読み込める（" + testCase.name + "）", () => {
    const result = Usage.validateBackup(testCase.text)
    assert.equal(result.ok, true)
    assert.deepEqual(result.counts, testCase.counts)
    assert.equal(result.computerName, "MacA")
    assert.equal(result.exportedAt, "2027-01-15T08:00:00Z")
  })
}

for (const testCase of cases.invalid) {
  test("validateBackup: 読み込まない（" + testCase.name + "）", () => {
    const result = Usage.validateBackup(testCase.text)
    assert.equal(result.ok, false)
    assert.equal(result.reason, testCase.reason)
    assert.equal(result.emoji, testCase.emoji)
    assert.equal(Usage.backupErrorMessage(result, true), cases.message(testCase))
  })
}

test("validateBackup: 絵文字データにない絵文字の使用回数も、そのまま読み込む", () => {
  const result = Usage.validateBackup(cases.backup({ counts: { "🫩": 2 } }))
  assert.deepEqual(result.counts, { "🫩": 2 })
})

test("validateBackup: 時間帯の付いた日時も読み込む", () => {
  assert.equal(Usage.validateBackup(cases.backup({ exportedAt: "2027-01-15T17:00:00+09:00" })).ok, true)
  assert.equal(Usage.validateBackup(cases.backup({ exportedAt: "2027-13-15T08:00:00Z" })).ok, false)
})
