// 設計書8章のテストケース（macOS版のUsageBackupTests.swiftと同じ内容）。
// UsageStore.js（usage.test.js）と bin/usage-import（bin.test.js）の両方が、同じ結果になることを確かめる。

const FORMAT = "io.tmstack.EmojiBako.usageBackup"

/** 表にない項目に正しい値を入れた、バックアップのJSON文字列を作る。undefined を渡した項目は入れない */
function backup(fields) {
  const base = { format: FORMAT, formatVersion: 1, exportedAt: "2027-01-15T08:00:00Z", computerName: "MacA", counts: {} }
  const merged = Object.assign(base, fields)
  for (const key of Object.keys(merged)) {
    if (merged[key] === undefined) delete merged[key]
  }
  return JSON.stringify(merged)
}

/** counts だけを生のJSONで差し替える（3.0 や 9223372036854775807 を、そのままの表記で渡すため） */
function backupWithRawCounts(rawCounts) {
  return backup({ counts: "__COUNTS__" }).replace('"__COUNTS__"', rawCounts)
}

const valid = [
  { name: "counts が空", text: backup({}), counts: {} },
  { name: "絵文字が2種類", text: backup({ counts: { "😀": 3, "👨‍👩‍👧": 1 } }), counts: { "😀": 3, "👨‍👩‍👧": 1 } },
  { name: "回数が 3.0", text: backupWithRawCounts('{"😀": 3.0}'), counts: { "😀": 3 } },
  { name: "回数が10億", text: backup({ counts: { "😀": 1000000000 } }), counts: { "😀": 1000000000 } },
]

const invalid = [
  { name: "JSONではない", text: "not json", reason: "notBackup" },
  { name: "counts だけ", text: '{"counts": {"😀": 1}}', reason: "notBackup" },
  { name: "format が違う", text: backup({ format: "something.else" }), reason: "notBackup" },
  { name: "formatVersion がない", text: backup({ formatVersion: undefined }), reason: "corrupted" },
  { name: "formatVersion が文字列", text: backup({ formatVersion: "1" }), reason: "corrupted" },
  { name: "formatVersion が 2", text: backup({ formatVersion: 2 }), reason: "unsupportedVersion" },
  { name: "computerName がない", text: backup({ computerName: undefined }), reason: "corrupted" },
  { name: "exportedAt が日時ではない", text: backup({ exportedAt: "yesterday" }), reason: "corrupted" },
  { name: "counts がない", text: backup({ counts: undefined }), reason: "corrupted" },
  { name: "回数が 1.5", text: backup({ counts: { "😀": 1.5 } }), reason: "corrupted" },
  { name: "回数が文字列", text: backup({ counts: { "😀": "3" } }), reason: "corrupted" },
  { name: "回数が真偽値", text: backup({ counts: { "😀": true } }), reason: "corrupted" },
  { name: "counts が配列", text: backup({ counts: [1] }), reason: "corrupted" },
  { name: "回数が 0", text: backup({ counts: { "😀": 1, "🎉": 0 } }), reason: "invalidCount", emoji: "🎉" },
  { name: "回数が負", text: backup({ counts: { "😀": -1 } }), reason: "invalidCount", emoji: "😀" },
  { name: "回数が10億を超える", text: backup({ counts: { "😀": 1000000001 } }), reason: "invalidCount", emoji: "😀" },
  { name: "回数が Int64 の最大", text: backupWithRawCounts('{"😀": 9223372036854775807}'), reason: "invalidCount", emoji: "😀" },
  // 文字コード順で最初の1つ。❤（U+2764）は 😀（U+1F600）より前
  { name: "不正な回数が2つ", text: backup({ counts: { "😀": 0, "❤️": 0 } }), reason: "invalidCount", emoji: "❤️" },
]

const messages = {
  notBackup: "EmojiBakoの使用回数のバックアップではありません。",
  corrupted: "バックアップの内容が壊れています。",
  unsupportedVersion: "このバージョンのEmojiBakoでは読み込めない形式です。新しいバージョンのEmojiBakoで書き出したバックアップかもしれません。",
  invalidCount: function(emoji) { return "バックアップに不正な使用回数があります（" + emoji + "）。" },
}

function message(testCase) {
  return testCase.reason === "invalidCount" ? messages.invalidCount(testCase.emoji) : messages[testCase.reason]
}

module.exports = { FORMAT, backup, valid, invalid, message }
