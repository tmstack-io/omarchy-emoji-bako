# EmojiBako for Omarchy 設計書

作成日: 2026-12-22

macOS版EmojiBako（<https://github.com/tmstack-io/emoji-bako>、公開リポジトリ）を、Omarchyのシェルプラグインとして作り直すための設計書。
この文書だけで作業を始められるように、macOS版の仕様のうち引き継ぐ部分をここに書き写している。

## 1. 目的と範囲

### 目的

Omarchyで、ホットキーで呼び出して日本語（ひらがな・カタカナ・漢字）でも英語でも検索できる絵文字ピッカーを使えるようにする。

Omarchy標準の絵文字ピッカー（`omarchy.emojis`、`Super + Ctrl + E`）には次の不足がある。

- 検索対象が英語キーワードだけ
- 検索欄がキーイベントを直接拾う実装で、IME（fcitx5）の文字を受け取れない
- カテゴリも、使用回数による並べ替えもない

### やること

1. 絵文字のグリッド表示、カテゴリの切り替え、キーボード操作
2. 日本語名・日本語キーワード・読み・英語名による検索（IMEで変換中の文字列でも絞り込む）
3. 選んだ絵文字を作業中のアプリに入力する
4. 使用回数を数え、よく使う絵文字を先頭のカテゴリに出す
5. 使用回数のバックアップ（macOS版と同じファイル形式の書き出しと読み込み）
6. 入力に使ったクリップボードを元に戻す

### やらないこと

| macOS版の機能 | やらない理由 |
|---|---|
| 使用回数のiCloud同期 | LinuxにiCloud KVSの公開APIがない。Macとの受け渡しはバックアップのファイルで行う |
| 更新確認 | `omarchy plugin update`が担う |
| ログイン時に起動、メニューバーのアイコン | `omarchy-shell`が常駐しているため不要 |
| ホットキーを記録する画面 | Hyprlandの設定に1行書く方式にする |
| アクセシビリティ権限の案内 | Waylandでは不要 |
| 設定画面 | 最初の版では持たない。設定値はファイルで持つ（8章） |
| 署名、公証、DMG | 配布はgitリポジトリ |

## 2. 前提

### 確認済みの事実

Omarchyの公式リポジトリ（`basecamp/omarchy`の`quattro`ブランチ、コミット`06c4b7a`、2026-12-22）を読んで確認した。最新リリースはv4.6.1。
実機では動かしていない。パスは`$OMARCHY_PATH`からの相対。

| 事実 | 根拠 |
|---|---|
| デスクトップは1つの常駐プロセス`omarchy-shell`（Quickshell）で、機能はプラグインとして載る | `docs/omarchy-shell.md` |
| 外部プラグインは、ルートに`manifest.json`を置いたgitリポジトリ。`omarchy plugin add <URL>`で`~/.config/omarchy/plugins/<id>/`に入る | `docs/omarchy-shell.md`、`manual/46-shell-plugins.md` |
| プラグインのidは`^[A-Za-z0-9][A-Za-z0-9._-]*$`。`omarchy.`で始まるidは使えない | `bin/omarchy-plugin-validate` |
| プラグインのフォルダの中にシンボリックリンクを置けない | `manual/46-shell-plugins.md` |
| 追加はファイルをコピーするだけで、インストール用のスクリプトは実行されない | `manual/46-shell-plugins.md` |
| `overlay`種別の入口はQMLの`Item`で、`open(payloadJson)`と`close()`を持つ。読み込み時に`omarchyPath`、`shell`、`manifest`が注入される | `docs/omarchy-shell.md` |
| 外部プラグインに渡る`shell`は機能を絞った代理オブジェクトで、`hide(id)`、`summon`、`toggle`を持つ | `shell/services/PluginShellApi.qml` |
| 標準の絵文字ピッカーは`Emojis.qml`（364行）、`EmojiSearch.js`（46行）、`emojis.json` | `shell/plugins/emojis/` |
| IMEの文字を受け取れる検索欄の部品`FilterInput`がある。Omarchyのメニューが使っている | `shell/Ui/FilterInput.qml`、`shell/plugins/menu/Menu.qml`の1640行付近 |
| 標準ピッカーの入力は、`wl-copy --sensitive`でクリップボードに置き、`wtype`で`Shift+Insert`を送る | `bin/omarchy-menu-emoji-insert` |
| `fcitx5`、`fcitx5-mozc`、`fcitx5-qt`、`wl-clipboard`、`wtype`、`quickshell`、`noto-fonts-emoji`、`noto-fonts-cjk-vf`は基本パッケージ | `install/omarchy-base.packages` |
| キーの割り当ては`o.bind("<キー>", "<説明>", { panel = "<プラグインのid>" })`。実行されるのは`omarchy-shell shell toggle <id>` | `default/hypr/helpers.lua`の117行付近、`config/hypr/bindings.lua` |
| プラグインのファイルを保存すると、自動で読み直される（実機では、一度読み込んだQMLは`omarchy-restart-shell`まで読み直されなかった。`VERIFICATION.md`の食い違い6） | `manual/46-shell-plugins.md` |

### 実機で確かめること

作業の最初に確かめる。結果によって設計を変える項目には、変え方を書いた。

| # | 確かめること | 確かめ方 | 想定と違った場合 |
|---|---|---|---|
| U1 | 外部プラグインから`import qs.Ui`と`import qs.Commons`ができる | 5章の手順1 | 必要な部品（`FilterInput`、`OverlayWindow`）を自分のリポジトリに書き写す |
| U2 | オーバーレイの中の`FilterInput`で、Mozcの変換ができる | 5章の手順1 | `OverlayWindow`のキーボードフォーカスの設定を見直す |
| U3 | `TextInput.preeditText`で変換中のひらがなが取れ、変わるたびに通知される | 5章の手順1 | 確定後の文字列だけで絞り込む（macOS版より劣るが使える） |
| U4 | QMLのJavaScriptで`String.prototype.normalize("NFKC")`が使える | 5章の手順2 | 全角英数字と半角カタカナの対応表を自前で持つ |
| U5 | 変換中の`Enter`・矢印・`Esc`がIMEに渡り、ピッカーの操作にならない | 5章の手順1 | `preeditText`が空でないあいだはキー操作を無視する処理を足す |
| U6 | 標準ピッカーで入力したあと、直前のクリップボードの内容が残るか | 標準ピッカーで入力してから`wl-paste`を実行する | 残るなら、7章の「クリップボードを元に戻す」は作らなくてよい |
| U7 | `wtype`の`Shift+Insert`が、普段使うアプリ（ターミナル、ブラウザ、Electron製アプリ）で貼り付けになる | 標準ピッカーで各アプリに入力する | 効かないアプリを既知の制限として記録する |
| U8 | `emoji-data.json`（765KB）の読み込みと索引の作成が、開くたびに待たされない速さで終わる | 5章の手順2 | マニフェストに`keepLoaded: true`を付け、読み込みを1回にする |
| U9 | `Super + .`が既定の割り当てと重ならない | `omarchy menu keybindings --print` | `o.rebind`を使うか、別のキーにする |

## 3. 方式

Omarchyのシェルプラグイン（種別`overlay`）として、macOS版とは別のgitリポジトリで作る。

- **プラグインのid**: `io.tmstack.emojibako`
- **表示名**: EmojiBako
- **言語**: QMLとJavaScript、bash（絵文字の入力）
- **依存**: Omarchyの基本パッケージに含まれるものだけ（`quickshell`、`wl-clipboard`、`wtype`、`jq`）。追加のパッケージは入れない

単体アプリ（GTK4やQt）にしない理由は、ウィンドウの配置、常駐と多重起動の制御、テーマへの追従、配布を自前で持つことになるため。
代わりに、Omarchy以外の環境では動かない。

### リポジトリの構成

```
omarchy-emoji-bako/
├── manifest.json
├── EmojiBako.qml          # 入口。ピッカーのUIとキー操作
├── EmojiSearch.js         # 検索（正規化、索引、並び順）
├── UsageStore.js          # 使用回数の集計、よく使う絵文字、バックアップの検証
├── emoji-data.json        # 絵文字データ（macOS版のリポジトリの生成物を写す）
├── bin/
│   ├── insert             # 絵文字の入力（クリップボード、Shift+Insert、書き戻し）
│   ├── usage-export       # 使用回数を書き出す
│   └── usage-import       # 使用回数を読み込む
├── test/
│   ├── search.test.js     # nodeで走らせる検索のテスト
│   ├── usage.test.js      # 使用回数とバックアップの検証のテスト
│   ├── bin.test.js        # bin/ のスクリプトを動かすテスト（クリップボードは偽物に差し替える）
│   ├── backup-cases.js    # usage.test.js と bin.test.js が共有する、バックアップのテストケース
│   └── look.sh            # EmojiBako.qml を別のquickshellで読み込み、動きと見た目を確かめる
├── README.md
├── LICENSE                # MIT
└── LICENSE-UNICODE.txt    # Unicode License v3（絵文字の名前とキーワードのため）
```

### manifest.json

```json
{
  "schemaVersion": 1,
  "id": "io.tmstack.emojibako",
  "name": "EmojiBako",
  "version": "0.1.0",
  "author": "tmstack",
  "description": "Emoji picker with Japanese search",
  "kinds": ["overlay"],
  "entryPoints": { "overlay": "EmojiBako.qml" }
}
```

`omarchy plugin validate ./`で検査できる。

## 4. 絵文字データ

macOS版の`EmojiBako/emoji-data.json`をそのまま使う。生成はmacOS側でしかできない（読みの生成にmacOSの`CFStringTokenizer`を使うため）ので、生成物を写して持つ。

```sh
curl -fLO https://raw.githubusercontent.com/tmstack-io/emoji-bako/main/EmojiBako/emoji-data.json
curl -fLO https://raw.githubusercontent.com/tmstack-io/emoji-bako/main/LICENSE-UNICODE.txt
```

- 絵文字1,898件、9カテゴリ。Emoji 15.1、CLDR 45。スキントーンのバリエーションは含まない
- UTF-8のJSON、765KB

```json
{
  "categories": [
    {
      "emojis": [
        {
          "char": "😀",
          "englishName": "grinning face",
          "japaneseKeywords": ["スマイル", "にっこり", "にっこり笑う", "笑う", "笑顔", "顔"],
          "japaneseName": "にっこり笑う",
          "readings": ["にっこりわらう", "わらう", "えがお", "かお"]
        }
      ],
      "icon": "face.smiling",
      "id": "smileys",
      "name": "Smileys"
    }
  ],
  "cldrVersion": "45",
  "emojiVersion": "15.1"
}
```

`readings`は、日本語名と日本語キーワードのうち漢字を含むものの読み（ひらがな）。

### カテゴリ

`icon`はmacOSのSF Symbolsの名前なので、Omarchyでは使えない。カテゴリのタブには、次の絵文字を出す。
先頭の「よく使う絵文字」はデータにはなく、使用回数から実行時に作る。

| id | 英語の表示名 | 日本語の表示名 | 件数 | タブに出す絵文字 |
|---|---|---|---|---|
| frequentlyUsed | Frequently Used | よく使う絵文字 | 最大50 | ⭐ |
| smileys | Smileys | 顔と感情 | 168 | 😀 |
| people | People | 人と体 | 385 | 🧑 |
| animals | Animals & Nature | 動物と自然 | 153 | 🐇 |
| food | Food & Drink | 食べ物と飲み物 | 135 | 🍴 |
| travel | Travel | 旅行と場所 | 218 | 🚗 |
| activities | Activities | アクティビティ | 85 | ⚽ |
| objects | Objects | もの | 262 | 💻 |
| symbols | Symbols | 記号 | 223 | ❤️ |
| flags | Flags | 旗 | 269 | 🏳️ |

## 5. 進め方

各手順に、終わったと判断する確かめ方を添える。手順1と2は、2章の「実機で確かめること」を潰すための試作で、ここが通れば残りに技術的な不確実性はない。

### 手順0: 現状の確認

1. `omarchy version`と`quickshell --version`を記録する
2. 標準ピッカー（`Super + Ctrl + E`）で、日本語を打てないことを確かめる
3. U6、U7、U9を確かめる

### 手順1: 標準ピッカーを複製して、IMEの入力を通す

```sh
omarchy plugin clone omarchy.emojis --edit
```

`~/.config/omarchy/plugins/<ユーザー名>.emojis/`に複製ができ、`Super + Ctrl + E`がこの複製を開くようになる。
複製した`Emojis.qml`の検索欄（`Text`と`keyCatcher`の組）を、`shell/plugins/menu/Menu.qml`の1640行付近にならって`FilterInput`に置き換える。

**確かめ方**: ピッカーを開いてMozcで「ねこ」と打ち、変換と確定ができる（U1、U2）。確定前のひらがなが`preeditText`に入り、`onPreeditTextChanged`が呼ばれることを`console.log`で見る（U3）。変換中の`Enter`で絵文字が入力されない（U5）。

### 手順2: 絵文字データと検索を差し替える

複製に`emoji-data.json`と6章の`EmojiSearch.js`を置き、検索を差し替える。

**確かめ方**: 「ねこ」「ネコ」「ﾈｺ」「猫」「cat」のどれでも🐈が出る（U4）。「えがお」で😀が出る。確定前の「ねこ」でも絞り込まれる。ピッカーを開いてから操作できるまでに待たされない（U8）。

### 手順3: 独立したプラグインにする

3章の構成で新しいリポジトリを作り、複製したものから移す。開発中は、リポジトリを`~/.config/omarchy/plugins/io.tmstack.emojibako`からリンクで参照させる（プラグインのフォルダ自体はリンクで置ける）。

```sh
omarchy-shell shell rescanPlugins
omarchy plugin enable io.tmstack.emojibako
```

`~/.config/hypr/bindings.lua`に割り当てを足す。

```lua
o.bind("SUPER + PERIOD", "EmojiBako", { panel = "io.tmstack.emojibako" })
```

手順1の複製は`omarchy plugin remove <ユーザー名>.emojis`で消す（標準ピッカーに戻る）。

**確かめ方**: `omarchy plugin validate ./`が通る。`Super + .`で開閉できる。

### 手順4: カテゴリ、使用回数、キー操作を作る

7章と8章のとおりに作る。

**確かめ方**: `node test/search.test.js`と`node test/usage.test.js`が通る。7章のキー操作の表を1行ずつ手で確かめる。絵文字を3回入力すると、よく使う絵文字の先頭に出る。`omarchy-restart-shell`のあとも使用回数が残っている。

### 手順5: クリップボードを元に戻す、使用回数のバックアップ

U6の結果で、クリップボードの書き戻しを作るかどうかを決める。

**確かめ方**: 文字列をコピーしてから絵文字を入力し、待ち時間のあとに`wl-paste`で元の文字列が出る。待ち時間のうちに別の文字列をコピーした場合は、その文字列が残る。macOS版で書き出したバックアップを読み込める。書き出したファイルをmacOS版で読み込める。

## 6. 検索

### 検索対象

各絵文字の次の文字列。

- 日本語名と日本語キーワード
- 読み
- 英語名とその各単語

### 一致の判定

- 入力と検索対象の両方を正規化してから比べる。全角と半角（NFKC）、英字の大文字と小文字、カタカナとひらがなの違いをなくす。長音記号「ー」はそのまま残す
- 空白（全角を含む）で区切った語のすべてが、いずれかの検索対象に含まれる絵文字だけを結果にする（AND検索）
- IMEで変換中の文字列（未確定のひらがな）も入力として扱い、確定を待たずに絞り込む。入力は「確定済みの文字列＋変換中の文字列」とする
- 結果は全カテゴリを横断して求める。該当がなければ「該当する絵文字がありません」と表示する
- 入力が変わったら、選択を先頭に戻す

### 並び順

1. 入力全体が名前（日本語名または英語名）と一致する
2. 入力のすべての語が、いずれかの語（日本語名、日本語キーワード、読み、英語名とその各単語）の先頭と一致する
3. 入力のすべての語が、いずれかの検索対象に含まれる

同じ順位の中では使用回数の多い順、それも同じなら絵文字データの並び順にする。

### 参考実装

macOS版の`EmojiSearch.swift`を書き直したもの。macOS版のテストケース（下の表）と実データで、node 24の上で通ることを確かめた。QMLのJavaScriptエンジンの上では確かめていない（U4）。
1,898件に対する1回の検索は、node上で1ms未満だった。索引は読み込み時に1回だけ作る。

```js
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
```

### テストケース

macOS版の`EmojiBakoTests/EmojiSearchTests.swift`と同じ内容を、`test/search.test.js`に書く。

| 入力 | 期待する結果 |
|---|---|
| `normalize("ﾈｺ")`、`normalize("ネコ")` | `"ねこ"` |
| `normalize("ＣＡＴ")` | `"cat"` |
| `normalize("Cat Face")` | `"cat face"` |
| `normalize("タワー")` | `"たわー"` |
| `normalize("ﾋﾞｰﾙ")` | `"びーる"` |
| 空白だけの入力 | 全件をデータの並び順で返す |
| 「ねこ」で、日本語名「ネコ」、キーワード「ねこじゃらし」、キーワード「こねこ」の3件（データ上は逆順） | 完全一致、前方一致、部分一致の順 |
| 「cat」で、英語名「bobcat」と「cat face」 | 「cat face」が先 |
| 同じ順位の3件で、3件目の使用回数が5 | 3件目、1件目、2件目の順 |
| 「ねこ　かお」（全角の空白）で、両方を持つもの、片方だけを持つもの2件 | 両方を持つものだけ |
| 「えが」で、読みに「えがお」を持つもの | 見つかる |
| 実データで「ねこ」「ネコ」「ﾈｺ」「猫」「cat」 | どれも🐈を含む |
| 実データで「えがお」 | 😀を含む |

## 7. ピッカー

### 表示

- 標準ピッカーと同じく、画面全体を覆うオーバーレイの中央にカードを出す。色、角の丸み、フォントは標準ピッカーと同じテーマの値（`Commons.Color.menu.*`、`Style.*`）を使う
- 上から、検索欄、カテゴリのタブ、絵文字のグリッド、選択中の絵文字の名前
- 選択中の絵文字の名前の右に、選んでいるカテゴリの表示名を出す（タブは絵文字だけなので、何のカテゴリかを文字で示す）。文字を打っているあいだは出さない
- 文字を打っているあいだは、カテゴリのタブを薄くして、どれも選ばれていない見た目にする
- 「よく使う絵文字」に1件もないときは「よく使う絵文字はまだありません」と表示する
- グリッドの列数とマスの大きさは、標準ピッカーと同じ計算にする
- 選択中の絵文字の名前は、表示言語が日本語なら日本語名、それ以外なら英語名を出す。表示言語は`Qt.locale().name`が`ja`で始まるかどうかで決める
- プラグインが出す文字列（「該当する絵文字がありません」、カテゴリの表示名など）は、日本語と英語の2つを自分で持つ
- レイヤーの名前空間は、標準ピッカーと同じ`omarchy-emojis`にする。Omarchyは、名前空間を並べて指定したHyprlandのルールで、標準ピッカーの開閉のアニメーションを止め（`default/hypr/apps/omarchy-shell.lua`）、Glassyのぼかしを当てている（`default/hypr/toggles/window-glassy.lua`）。別の名前にすると、利用者が自分の設定に同じルールを足さないかぎり、見た目が標準ピッカーとずれる。標準ピッカーと同時に表示されることはないので、同じ名前でも困らない

### macOS版と変える点

macOS版は、`⌘F`で検索モードを始めるまでカテゴリを表示する。Omarchy版は検索モードを設けず、次のようにする。

- 入力が空のあいだは、選んでいるカテゴリの絵文字を出す
- 文字を打つと、全カテゴリを横断した検索結果を出す

理由は、Omarchyのメニューと標準ピッカーが、開いてすぐ打てば絞り込める作りでそろっているため。

### 開いたとき

- 入力を空にする
- カテゴリは「よく使う絵文字」を選ぶ。使用回数が1件もなければ「顔と感情」を選ぶ
- 選択は先頭に置く

### キー操作

| キー | 動作 |
|---|---|
| ← → | 選択を1つ移す。端では止まる（macOS版と同じ。標準ピッカーは反対側に回る） |
| ↑ ↓ | 選択を1行移す。移る先がなければ動かない |
| Page Up、Page Down | 選択を1画面分移す。1画面分の行がなければ、移れる行まで進む |
| Tab | 次のカテゴリへ移る。最後の次は最初に戻る。入力があるあいだは何もしない |
| Shift + Tab | 前のカテゴリへ移る。入力があるあいだは何もしない |
| Enter（テンキーを含む） | 選択中の絵文字を入力する |
| Esc | 入力があれば消す。なければピッカーを閉じる |
| Backspace、Ctrl + Backspace、Ctrl + U | 入力を1文字、1語、全部消す（`FilterInput`と`Util.editsFilter`の動作） |
| 文字キー | 検索欄に入る |

- IMEで変換中の文字があるあいだは、すべてのキー入力をIMEに渡す（U5）
- マウスでは、絵文字のクリックで入力、カテゴリのタブのクリックで切り替え、カードの外のクリックで閉じる。文字を打っているあいだにタブをクリックすると、入力を消してそのカテゴリに切り替える

### 絵文字の入力

選んだら、使用回数を1つ増やして保存し、ピッカーを閉じてから`bin/insert <絵文字>`を切り離して実行する（`Quickshell.execDetached`）。

Omarchyの`bin/omarchy-menu-emoji-insert`は呼ばず、同じ方法を自分のスクリプトに持つ。
このスクリプトは内部用の印（`omarchy:hidden=true`）が付いていて、変更されることがあるため。

`bin/insert`の処理の流れ。

1. 現在のクリップボードを一時ファイルに退避する（下の「クリップボードを元に戻す」）
2. `wl-copy --type text/plain --sensitive --foreground`で絵文字を置く。`--sensitive`はクリップボードの履歴に残さないための印。このプロセスは裏で動かし続ける
3. 0.15秒待つ（フォーカスが元のアプリに戻るのを待つ）
4. `wtype -M shift -k Insert -m shift`を送る
5. 設定した時間（初期値は1秒）待つ
6. 2の`wl-copy`がまだ動いていれば止めて、退避した内容を書き戻す。すでに終わっていれば、何もしない

6の判定の根拠。`wl-copy --foreground`は、ほかのプログラムがクリップボードを取ると自分で終了する。待つあいだに利用者が別の内容をコピーした場合は終了しているので、書き戻さない。
macOS版が`changeCount`で行っている判定を、これで置き換える。

### クリップボードを元に戻す

U6で、標準ピッカーの入力のあとに直前の内容が残らないと分かった場合に作る。

- 退避するのは1つの形式だけ。`wl-paste --list-types`の結果から、`text/plain;charset=utf-8`、`text/plain`、`image/png`、一覧の先頭の順で最初に見つかったものを選ぶ
- 一時ファイルは`mktemp`で`$XDG_RUNTIME_DIR`（利用者だけが読める場所）に作り、終わるときに消す
- クリップボードの読み出しには2秒の上限を付ける（持ち主のプログラムが応答しないことがあるため）
- 退避した内容にパスワード管理ソフトの印（`x-kde-passwordManagerHint`）が付いていた場合は、`wl-copy --sensitive`で書き戻す。印を落とすと、Omarchyのクリップボードの履歴にパスワードが残る
- 書き戻しは`wl-copy --type <形式> < <一時ファイル>`
- クリップボードが空だった場合は、書き戻さない

macOS版との違い。macOS版は全項目・全形式を戻すが、`wl-copy`は1回に1つの形式しか提供できないので、1つの形式だけを戻す。
複数の形式を持つ内容（表計算ソフトのセルなど）は、文字列か画像だけになる。これは既知の制限としてREADMEに書く。

### 制約

- 貼り付け先のアプリが待ち時間のうちにクリップボードを読まなかった場合は、絵文字が入力されない。その場合は待ち時間を長くする（8章の設定）
- `Shift+Insert`を貼り付けとして扱わないアプリには入力できない（U7）

## 8. 使用回数

### 保存先

`${XDG_STATE_HOME:-$HOME/.local/state}/emojibako/usage.json`

```json
{
  "counts": { "😀": 3, "🐈": 1 }
}
```

- 読み書きはQuickshellの`FileView`で行う。書くのは`setText`。書いた直後にピッカーを閉じるので、`blockWrites: true`で書き終わるまで待つ。フォルダがなければ`FileView`が作る
- ピッカーを開くたびに読み直す
- ファイルがなければ、使用回数なしで始める
- 形式が不正な場合は、ログに記録して使用回数なしで始める。次に絵文字を入力するまで、ファイルは書き換えない
- 絵文字を入力するたびに書く

### よく使う絵文字

- 使用回数の多い順に最大50件。同じ回数なら絵文字の文字コード順
- 絵文字データにない絵文字（新しい版で使ったものを古い版で読んだ場合など）は、表示から外す。保存データからは消さない

### 設定

設定画面は持たない。`${XDG_CONFIG_HOME:-$HOME/.config}/emojibako/config.json`があれば読む。

```json
{
  "clipboardRestoreDelay": 1
}
```

- `clipboardRestoreDelay`: `Shift+Insert`を送ってからクリップボードを書き戻すまでの秒数。初期値は1
- ファイルがなければ初期値を使う。`bin/insert`が`jq`で読む

### 使用回数のバックアップ

macOS版と同じファイル形式にして、Macとの間で手動の受け渡しができるようにする。画面は作らず、コマンドにする。

```sh
~/.config/omarchy/plugins/io.tmstack.emojibako/bin/usage-export              # 書き出す
~/.config/omarchy/plugins/io.tmstack.emojibako/bin/usage-import <ファイル>   # 読み込む
```

ファイルの形式（UTF-8のJSON）。

| キー | 内容 |
|---|---|
| `format` | `io.tmstack.EmojiBako.usageBackup` |
| `formatVersion` | `1` |
| `exportedAt` | 書き出した日時（ISO 8601、UTC。例: `2026-10-20T03:04:05Z`） |
| `computerName` | 書き出したコンピュータの名前（Omarchyではホスト名） |
| `counts` | 使用回数（絵文字: 回数） |

書き出す。

- ファイル名は`EmojiBako-usage-<ホスト名>-<yyyy-MM-dd>.json`（日付はこのコンピュータの時間帯。ホスト名の`/`と`:`は`-`に置き換える）。カレントディレクトリに作り、パスを表示する
- 使用回数が空でも書き出せる

読み込む。

- 書き出したコンピュータの名前、書き出した日時、絵文字の種類の数を表示して確認を求める。確認されたら、使用回数をファイルの内容で置き換える（足し合わせない）。`--yes`を付けると、確認を求めずに読み込む
- スクリプトが出す文は、`LC_ALL`、`LC_MESSAGES`、`LANG`の順に見て、`ja`で始まれば日本語、それ以外は英語にする
- 使用回数が空のバックアップも読み込める
- 絵文字データにない絵文字の使用回数も、そのまま読み込む
- 読み込んだ内容は、次にピッカーを開いたときに反映される（ピッカーは開くたびに使用回数を読み直す）。IPCの呼び出し口は作らない。`FileView`の変更監視（`watchChanges`）は、ファイルを置き換える書き方（一時ファイルに書いて`mv`）では通知が来なかったので使わない
- 次のファイルは読み込まず、理由を表示して0以外で終了する。使用回数は変えない
  - `format`がない、または違う
  - `formatVersion`が`1`ではない
  - 項目が欠けている、回数が整数として表せない（`3.0`は3として読む）
  - 回数が0以下、または10億を超えている

検証は次の順に行い、最初に当てはまった理由を表示する（別のファイルや新しい形式を「壊れている」と誤って伝えないため）。

1. JSONとして読めない、`format`がない、`format`が違う → 「EmojiBakoの使用回数のバックアップではありません。」
2. `formatVersion`がない、整数でない → 「バックアップの内容が壊れています。」
3. `formatVersion`が`1`ではない → 「このバージョンのEmojiBakoでは読み込めない形式です。新しいバージョンのEmojiBakoで書き出したバックアップかもしれません。」
4. `exportedAt`・`computerName`・`counts`が欠けている、`exportedAt`がISO 8601の日時でない、`counts`がオブジェクトでない、回数が整数として表せない → 「バックアップの内容が壊れています。」
5. 回数が0以下か10億を超える絵文字がある → 「バックアップに不正な使用回数があります（<絵文字>）。」絵文字は、当てはまるもののうち文字コード順で最初の1つ

検証の規則は`UsageStore.js`に書き、`test/usage.test.js`でnodeから確かめる。スクリプトは`jq`で同じ規則を実装する。

テストケース（macOS版の`EmojiBakoTests/UsageBackupTests.swift`と同じ内容）。表にない項目は、正しい値（`format`、`formatVersion: 1`、`exportedAt: "2027-01-15T08:00:00Z"`、`computerName: "MacA"`）が入っているものとする。

| 入力 | 期待する結果 |
|---|---|
| `counts`が`{"😀": 3, "👨‍👩‍👧": 1}`のバックアップを書き出して読み込む | 同じ内容に戻る |
| 書き出したファイル | `format`が`io.tmstack.EmojiBako.usageBackup`、`formatVersion`が`1`、`exportedAt`が秒までのUTC（例: `2027-01-15T08:00:00Z`） |
| `counts`が`{}` | 読み込める（空） |
| `not json` | 理由1 |
| `{"counts": {"😀": 1}}`だけ | 理由1 |
| `format`が`something.else` | 理由1 |
| `formatVersion`がない | 理由2 |
| `formatVersion`が文字列の`"1"` | 理由2 |
| `formatVersion`が`2` | 理由3 |
| `computerName`がない | 理由4 |
| `exportedAt`が`"yesterday"` | 理由4 |
| `counts`がない | 理由4 |
| `counts`が`{"😀": 1.5}`、`{"😀": "3"}`、`{"😀": true}`、`[1]` | 理由4 |
| `counts`が`{"😀": 3.0}` | 読み込める（3として） |
| `counts`が`{"😀": 1, "🎉": 0}` | 理由5（🎉） |
| `counts`が`{"😀": -1}`、`{"😀": 1000000001}`、`{"😀": 9223372036854775807}` | 理由5（😀） |
| `counts`が`{"😀": 1000000000}` | 読み込める |
| コンピュータ名が`Tom's Mac/Studio:2`、日付が2026-10-20のファイル名 | `EmojiBako-usage-Tom's Mac-Studio-2-2026-10-20.json` |

JavaScriptの数値は2の53乗を超える整数を正確に表せない。`9223372036854775807`は近い値に丸められるが、10億を超えるので理由5になる。

## 9. 利用者向けの導入手順（READMEに書く内容）

```sh
omarchy plugin add https://github.com/tmstack-io/omarchy-emoji-bako.git --enable
```

`~/.config/hypr/bindings.lua`に1行足す。

```lua
o.bind("SUPER + PERIOD", "EmojiBako", { panel = "io.tmstack.emojibako" })
```

標準ピッカーのキー（`Super + Ctrl + E`）で開きたい場合は、代わりに次のようにする。

```lua
o.rebind("SUPER + CTRL + E", "EmojiBako", { panel = "io.tmstack.emojibako" })
```

## 10. 決めていない点

1. 位置。macOS版はマウスカーソルの位置に出すが、この設計では標準ピッカーに合わせて画面の中央にしている。カーソルの位置に出したい場合は、種別`panel`で作れるかを調べる
2. バーのウィジェット（クリックでピッカーを開く）を付けるか。付けるなら、マニフェストの`kinds`に`bar-widget`を足す
3. <https://plugins.omarchy.org>への掲載

## 11. リスク

- プラグインの仕組みはOmarchy 4.0で入ったもので、マニフェストは`schemaVersion: 1`。Omarchyの更新で、部品（`qs.Ui`、`qs.Commons`）の名前や動作が変わることがある。使う部品は`FilterInput`、`OverlayWindow`、`BorderSurface`、`PointerMoveGate`、`Style`、`Color`、`Util`に絞る。このほかに`Border`を使う。`BorderSurface`に渡す枠の指定（`Border.surfaceSpec`）を、標準ピッカーと同じテーマの値から作るため
- プラグインは`omarchy-shell`の中で、利用者の権限のまま動く。外部のコードを取り込まない（依存を足さない）方針を保つ

## 12. 参照

Omarchy側（`$OMARCHY_PATH`からの相対。手元にあるので、そのまま読める）。

| ファイル | 内容 |
|---|---|
| `shell/plugins/emojis/Emojis.qml` | 標準ピッカー。UIの土台にする |
| `shell/plugins/emojis/EmojiSearch.js` | 標準の検索。nodeから読み込めるようにする書き方の例 |
| `shell/plugins/menu/Menu.qml`の1640行付近 | `FilterInput`の使い方と`preeditText`の参照 |
| `shell/Ui/FilterInput.qml` | IMEの文字を受け取れる検索欄 |
| `shell/Ui/OverlayWindow.qml` | 画面全体のオーバーレイ |
| `bin/omarchy-menu-emoji-insert` | 絵文字の入力の方法 |
| `shell/plugins/clipboard/` | クリップボードの履歴。`--sensitive`の扱い |
| `docs/omarchy-shell.md` | マニフェスト、外部プラグインの導入、IPC |
| `manual/46-shell-plugins.md` | プラグインの利用者向けの説明 |
| `docs/input-methods.md` | fcitx5の構成 |
| `default/hypr/helpers.lua`の117行付近 | `panel = `の割り当てが実行するコマンド |

macOS版（<https://github.com/tmstack-io/emoji-bako>）。

| ファイル | 内容 |
|---|---|
| `SPECIFICATION.md` | 仕様の全体 |
| `GLOSSARY.md` | 用語。この設計書の用語もこれに合わせている |
| `EmojiBako/EmojiSearch.swift`、`EmojiBakoTests/EmojiSearchTests.swift` | 検索の実装とテスト |
| `EmojiBako/UsageBackup.swift`、`EmojiBakoTests/UsageBackupTests.swift` | バックアップの形式の検証とテスト |
| `EmojiBako/EmojiPaster.swift` | クリップボードの退避と書き戻しの流れ |
| `EmojiBako/emoji-data.json` | 絵文字データ |
