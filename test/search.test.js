// 設計書6章のテストケース（macOS版のEmojiSearchTests.swiftと同じ内容）
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { normalize, buildIndex, search } = require("../EmojiSearch.js")

function emoji(char, fields) {
  return Object.assign({ char: char, englishName: "", japaneseName: "", japaneseKeywords: [], readings: [] }, fields)
}

function chars(items) {
  return items.map(function(item) { return item.char })
}

test("normalize: 半角カタカナと全角カタカナをひらがなにする", () => {
  assert.equal(normalize("ﾈｺ"), "ねこ")
  assert.equal(normalize("ネコ"), "ねこ")
})

test("normalize: 全角英字を半角の小文字にする", () => {
  assert.equal(normalize("ＣＡＴ"), "cat")
  assert.equal(normalize("Cat Face"), "cat face")
})

test("normalize: 長音記号を残す", () => {
  assert.equal(normalize("タワー"), "たわー")
  assert.equal(normalize("ﾋﾞｰﾙ"), "びーる")
})

test("search: 空白だけの入力は全件をデータの並び順で返す", () => {
  const index = buildIndex([emoji("a", { englishName: "one" }), emoji("b", { englishName: "two" })])
  assert.deepEqual(chars(search(" 　 ", index)), ["a", "b"])
})

test("search: 完全一致、前方一致、部分一致の順に並べる", () => {
  const index = buildIndex([
    emoji("部分", { japaneseKeywords: ["こねこ"] }),
    emoji("前方", { japaneseKeywords: ["ねこじゃらし"] }),
    emoji("完全", { japaneseName: "ネコ" }),
  ])
  assert.deepEqual(chars(search("ねこ", index)), ["完全", "前方", "部分"])
})

test("search: 英語名の単語の先頭に一致するものを先にする", () => {
  const index = buildIndex([emoji("bobcat", { englishName: "bobcat" }), emoji("catface", { englishName: "cat face" })])
  assert.deepEqual(chars(search("cat", index)), ["catface", "bobcat"])
})

test("search: 同じ順位の中では使用回数の多い順にする", () => {
  const index = buildIndex([
    emoji("1", { japaneseKeywords: ["ねこ1"] }),
    emoji("2", { japaneseKeywords: ["ねこ2"] }),
    emoji("3", { japaneseKeywords: ["ねこ3"] }),
  ])
  assert.deepEqual(chars(search("ねこ", index, { "3": 5 })), ["3", "1", "2"])
})

test("search: 全角の空白で区切った語のすべてを含むものだけを返す", () => {
  const index = buildIndex([
    emoji("両方", { japaneseKeywords: ["ねこ", "かお"] }),
    emoji("ねこだけ", { japaneseKeywords: ["ねこ"] }),
    emoji("かおだけ", { japaneseKeywords: ["かお"] }),
  ])
  assert.deepEqual(chars(search("ねこ　かお", index)), ["両方"])
})

test("search: 読みの途中までの入力で見つかる", () => {
  const index = buildIndex([emoji("笑", { japaneseName: "笑顔", readings: ["えがお"] })])
  assert.deepEqual(chars(search("えが", index)), ["笑"])
})

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "emoji-data.json"), "utf8"))
const realIndex = buildIndex(data.categories.flatMap(function(category) { return category.emojis }))

test("実データ: 「ねこ」「ネコ」「ﾈｺ」「猫」「cat」のどれでも🐈が出る", () => {
  for (const query of ["ねこ", "ネコ", "ﾈｺ", "猫", "cat"]) {
    assert.ok(chars(search(query, realIndex)).includes("🐈"), query)
  }
})

test("実データ: 「えがお」で😀が出る", () => {
  assert.ok(chars(search("えがお", realIndex)).includes("😀"))
})
