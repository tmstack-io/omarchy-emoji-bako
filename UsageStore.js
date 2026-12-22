// 使用回数（集計、よく使う絵文字、バックアップの検証）

var BACKUP_FORMAT = "io.tmstack.EmojiBako.usageBackup"
var BACKUP_FORMAT_VERSION = 1
var MAX_COUNT = 1000000000
var FREQUENTLY_USED_LIMIT = 50
// bin/usage-import が同じ式を jq で使う。変えるときは両方を直す
var ISO_8601_DATE_TIME = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\.[0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):?[0-5][0-9])$/

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** 整数として表せる数か。3.0 は 3 として読む */
function isInteger(value) {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value
}

function codePoints(s) {
  var out = []
  for (var i = 0; i < s.length; i++) {
    var code = s.charCodeAt(i)
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < s.length) {
      var low = s.charCodeAt(i + 1)
      if (low >= 0xDC00 && low <= 0xDFFF) {
        code = (code - 0xD800) * 0x400 + (low - 0xDC00) + 0x10000
        i++
      }
    }
    out.push(code)
  }
  return out
}

/** 文字コード順。UTF-16 の並びは U+E000 以降と補助面とで順序が入れ替わるので、コードポイントで比べる */
function compareByCodePoint(a, b) {
  var pa = codePoints(a)
  var pb = codePoints(b)
  for (var i = 0; i < pa.length && i < pb.length; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i]
  }
  return pa.length - pb.length
}

/** usage.json の内容を読む。形式が不正なら、使用回数なしと理由（ログ用）を返す */
function parseUsage(text) {
  var parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { counts: {}, error: "not valid JSON" }
  }
  if (!isPlainObject(parsed) || !isPlainObject(parsed.counts)) return { counts: {}, error: "\"counts\" is missing" }
  var counts = {}
  for (var char in parsed.counts) {
    var count = parsed.counts[char]
    if (!isInteger(count) || count <= 0 || count > MAX_COUNT) return { counts: {}, error: "invalid count for " + char }
    counts[char] = count
  }
  return { counts: counts, error: null }
}

function serializeUsage(counts) {
  return JSON.stringify({ counts: counts }, null, 2) + "\n"
}

/** 絵文字の使用回数を1つ増やした、新しい使用回数を返す */
function increment(counts, char) {
  var next = {}
  for (var key in counts) next[key] = counts[key]
  next[char] = Math.min((next[char] || 0) + 1, MAX_COUNT)
  return next
}

/** 使用回数の多い順（同じなら文字コード順）に、絵文字データにある絵文字を最大 limit 件返す */
function frequentlyUsed(counts, isKnown, limit) {
  var chars = []
  for (var char in counts) {
    if (counts[char] > 0 && isKnown(char)) chars.push(char)
  }
  chars.sort(function(a, b) {
    if (counts[a] !== counts[b]) return counts[b] - counts[a]
    return compareByCodePoint(a, b)
  })
  return chars.slice(0, limit === undefined ? FREQUENTLY_USED_LIMIT : limit)
}

/** 使用回数のバックアップを作る。exportedAt は秒までの UTC */
function makeBackup(counts, computerName, date) {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: date.toISOString().replace(/\.[0-9]+Z$/, "Z"),
    computerName: computerName,
    counts: counts,
  }
}

/** 書き出すファイルの名前。日付はこのコンピュータの時間帯 */
function backupFileName(computerName, date) {
  function pad(n) { return (n < 10 ? "0" : "") + n }
  var day = date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate())
  return "EmojiBako-usage-" + computerName.replace(/[\/:]/g, "-") + "-" + day + ".json"
}

/**
 * 使用回数のバックアップを検証する。
 * 読み込めるなら { ok: true, exportedAt, computerName, counts }、
 * 読み込めないなら { ok: false, reason, emoji } を返す。理由は最初に当てはまったもの。
 */
function validateBackup(text) {
  var parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { ok: false, reason: "notBackup" }
  }
  if (!isPlainObject(parsed) || parsed.format !== BACKUP_FORMAT) return { ok: false, reason: "notBackup" }
  if (!isInteger(parsed.formatVersion)) return { ok: false, reason: "corrupted" }
  if (parsed.formatVersion !== BACKUP_FORMAT_VERSION) return { ok: false, reason: "unsupportedVersion" }
  if (typeof parsed.exportedAt !== "string" || !ISO_8601_DATE_TIME.test(parsed.exportedAt)) return { ok: false, reason: "corrupted" }
  if (typeof parsed.computerName !== "string") return { ok: false, reason: "corrupted" }
  if (!isPlainObject(parsed.counts)) return { ok: false, reason: "corrupted" }

  var chars = Object.keys(parsed.counts)
  for (var i = 0; i < chars.length; i++) {
    if (!isInteger(parsed.counts[chars[i]])) return { ok: false, reason: "corrupted" }
  }
  var outOfRange = chars.filter(function(char) {
    return parsed.counts[char] <= 0 || parsed.counts[char] > MAX_COUNT
  }).sort(compareByCodePoint)
  if (outOfRange.length > 0) return { ok: false, reason: "invalidCount", emoji: outOfRange[0] }

  var counts = {}
  for (var j = 0; j < chars.length; j++) counts[chars[j]] = parsed.counts[chars[j]]
  return { ok: true, exportedAt: parsed.exportedAt, computerName: parsed.computerName, counts: counts }
}

/** 読み込めない理由を利用者に伝える文 */
function backupErrorMessage(result, japanese) {
  switch (result.reason) {
  case "notBackup":
    return japanese ? "EmojiBakoの使用回数のバックアップではありません。" : "This is not an EmojiBako usage backup."
  case "unsupportedVersion":
    return japanese
      ? "このバージョンのEmojiBakoでは読み込めない形式です。新しいバージョンのEmojiBakoで書き出したバックアップかもしれません。"
      : "This version of EmojiBako cannot read this format. The backup may come from a newer version of EmojiBako."
  case "invalidCount":
    return japanese
      ? "バックアップに不正な使用回数があります（" + result.emoji + "）。"
      : "The backup has an invalid usage count (" + result.emoji + ")."
  default:
    return japanese ? "バックアップの内容が壊れています。" : "The backup is corrupted."
  }
}

// nodeのテストから読み込めるようにする（EmojiSearch.jsと同じ書き方）
if (typeof module !== "undefined") {
  module.exports = {
    BACKUP_FORMAT: BACKUP_FORMAT,
    MAX_COUNT: MAX_COUNT,
    FREQUENTLY_USED_LIMIT: FREQUENTLY_USED_LIMIT,
    compareByCodePoint: compareByCodePoint,
    parseUsage: parseUsage,
    serializeUsage: serializeUsage,
    increment: increment,
    frequentlyUsed: frequentlyUsed,
    makeBackup: makeBackup,
    backupFileName: backupFileName,
    validateBackup: validateBackup,
    backupErrorMessage: backupErrorMessage,
  }
}
