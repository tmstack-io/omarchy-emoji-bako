// 検索（正規化、索引、並び順）

/** 全角と半角（NFKC）、英字の大文字と小文字、カタカナとひらがなの違いをなくす。長音記号「ー」は残す */
function normalize(s) {
  var folded = String(s || "").normalize("NFKC").toLowerCase()
  var out = ""
  for (var i = 0; i < folded.length; i++) {
    var code = folded.charCodeAt(i)
    // ァ（U+30A1）〜ヶ（U+30F6）は、0x60を引くと対応するひらがなになる。「ー」（U+30FC）は範囲外なので残る
    out += (code >= 0x30A1 && code <= 0x30F6) ? String.fromCharCode(code - 0x60) : folded.charAt(i)
  }
  return out
}

/** 検索用に正規化した文字列を、絵文字ごとに持つ索引を作る。itemsは全カテゴリの絵文字をデータの並び順につないだもの */
function buildIndex(items) {
  return items.map(function(item, order) {
    var englishName = normalize(item.englishName)
    var words = [item.japaneseName].concat(item.japaneseKeywords, item.readings).map(normalize)
    words.push(englishName)
    words = words.concat(englishName.split(" ").filter(function(w) { return w.length > 0 }))
    return { item: item, order: order, names: [normalize(item.japaneseName), englishName], words: words }
  })
}

/** 一致の強さ。0: 名前と完全一致、1: すべての語が前方一致、2: すべての語が部分一致、-1: 一致しない */
function rank(entry, query, tokens) {
  if (entry.names.indexOf(query) >= 0) return 0
  var allPrefix = tokens.every(function(t) { return entry.words.some(function(w) { return w.indexOf(t) === 0 }) })
  if (allPrefix) return 1
  var targets = entry.names.concat(entry.words)
  var allContain = tokens.every(function(t) { return targets.some(function(w) { return w.indexOf(t) >= 0 }) })
  return allContain ? 2 : -1
}

/** 一致する絵文字を、一致の強さ→使用回数→データの並び順で返す。入力が空なら全件をデータの並び順で返す */
function search(query, index, usageCounts) {
  var normalizedQuery = normalize(query).trim()
  if (!normalizedQuery) return index.map(function(e) { return e.item })
  var tokens = normalizedQuery.split(/\s+/)
  var counts = usageCounts || {}
  var matches = []
  for (var i = 0; i < index.length; i++) {
    var r = rank(index[i], normalizedQuery, tokens)
    if (r >= 0) matches.push({ entry: index[i], rank: r, count: counts[index[i].item.char] || 0 })
  }
  matches.sort(function(a, b) {
    if (a.rank !== b.rank) return a.rank - b.rank
    if (a.count !== b.count) return b.count - a.count
    return a.entry.order - b.entry.order
  })
  return matches.map(function(m) { return m.entry.item })
}

// nodeのテストから読み込めるようにする（標準のEmojiSearch.jsと同じ書き方）
if (typeof module !== "undefined") module.exports = { normalize: normalize, buildIndex: buildIndex, search: search }
