# EmojiBako for Omarchy: 試作で不確実な点を潰す（設計書の手順0の残り〜手順2）

<!-- 生成: 2026-12-22 / 元: emoji-bako-omarchy の開発準備セッション / 実行手段: 新規セッション直実装 -->

## 目的とゴール

標準の絵文字ピッカーを複製して、IME（fcitx5 + Mozc）の入力と日本語検索が Omarchy のシェルプラグインの中で成り立つことを実機で確かめる。
設計書の「実機で確かめること」（U1〜U9）のうち、残っている U2、U3、U5、U6、U7 と、U8 の体感を確定させる。

完了条件:

- 複製したピッカーを開いて Mozc で「ねこ」と打ち、変換と確定ができる（U2）
- 確定前のひらがなが `preeditText` で取れ、変わるたびに通知される（U3）。変換中の `Enter` で絵文字が入力されない（U5）
- 複製したピッカーで「ねこ」「ネコ」「ﾈｺ」「猫」「cat」のどれでも🐈が出て、「えがお」で😀が出る。確定前の「ねこ」でも絞り込まれる
- ピッカーを開いてから操作できるまでに待たされない（U8）
- `docs/VERIFICATION.md` の U1〜U9 が、すべて「確認済み」か「想定と違った。採った対応は〜」になっている
- `node --test test/` が通る
- 標準ピッカーを複製したことが `omalog add` で記録されている

## 背景・経緯

- このリポジトリ（`~/development/repos/extensions/emoji-bako-omarchy`）は、macOS版 EmojiBako（<https://github.com/tmstack-io/emoji-bako>）を Omarchy のシェルプラグイン（種別 `overlay`、id `io.tmstack.emojibako`）として作り直すもの。
- 仕様と進め方は `docs/DESIGN.md`。macOS 側で、実機を動かさずに書かれた。手順0〜5で進める。
- 開発準備は済んでいる。リポジトリには、設計書、絵文字データ（`emoji-data.json`、1,898件）、設計書6章の検索（`EmojiSearch.js`）とそのテスト（`test/search.test.js`、11件）、`manifest.json`、`AGENTS.md` がある。入口の `EmojiBako.qml` はまだない。
- 画面操作なしで確かめられる分は確認済みで、`docs/VERIFICATION.md` に書いてある。U1（外部プラグインから `qs.Ui` と `qs.Commons` を import できる）、U4（QML のエンジンで `normalize("NFKC")` が使える）、U9（`Super + .` は空いている）が確認済み。U8 は計算の部分だけ確認済み（JSON の解釈と索引の作成で約25ms）。
- 環境は Omarchy 4.6.1-1、Quickshell 0.3.2、`qt6-declarative 6.12.1-1`。Omarchy のソースは `/usr/share/omarchy`。

## 決定事項と理由

| 決定 | 理由 |
|---|---|
| Omarchy のシェルプラグイン（種別 `overlay`）として作る | ウィンドウの配置、常駐と多重起動の制御、テーマへの追従、配布を自前で持たずに済む |
| 最初に標準ピッカーを複製して試作し、通ってから独立したプラグインにする | IME の入力（U2、U3、U5）が通らなければ設計を変えることになる。先に確かめる |
| 検索欄は Omarchy の部品 `FilterInput` に置き換える | 標準ピッカーの検索欄は `Text` とキーイベントの組で、IME の文字を受け取れない。`FilterInput` は `TextInput` なので受け取れる |
| 検索は `EmojiSearch.js`（設計書6章）を使う | macOS版の検索を書き直したもので、node と QML のエンジンの両方で動作を確かめてある |
| 絵文字データは macOS版の `emoji-data.json` をそのまま使う | 読みの生成に macOS の `CFStringTokenizer` を使うので、生成は macOS 側でしかできない |
| 依存を足さない（`quickshell`、`wl-clipboard`、`wtype`、`jq` だけ） | プラグインは `omarchy-shell` の中で利用者の権限のまま動くため |

### 却下した代替案

次の案は検討済み。再提案・再検討は不要。

- **単体アプリ（GTK4 や Qt）にする**: ウィンドウの配置、常駐、テーマへの追従、配布を自前で持つことになる。
- **標準の `bin/omarchy-menu-emoji-insert` を呼んで入力する**: 内部用の印（`omarchy:hidden=true`）が付いていて、変更されることがある。手順4で同じ方法を自分の `bin/insert` に持つ。試作のあいだは、複製が元から呼んでいるものをそのまま使ってよい。
- **使用回数の iCloud 同期、更新確認、設定画面、ホットキーを記録する画面**: 設計書1章の「やらないこと」のとおり。

## スコープ外

- 設計書の手順3以降。独立したプラグインへの移し替え（`EmojiBako.qml` をこのリポジトリに置く）、カテゴリ、使用回数、キー操作の作り込み、`bin/insert`、クリップボードの書き戻し、使用回数のバックアップ。
- `~/.config/hypr/bindings.lua` への `Super + .` の追加（手順3）。
- git のコミット、push、GitHub のリポジトリの作成。頼まれるまで行わない。
- 標準ピッカーや Omarchy 本体（`/usr/share/omarchy`）の変更。

## 実装方針・手順

最初に `AGENTS.md`、`docs/DESIGN.md`（2章、5章、6章）、`docs/VERIFICATION.md` を読む。
画面の確認は、1項目ずつ利用者に頼む。結果は、分かった時点で `docs/VERIFICATION.md` に書き足す。

### 1. 手順0の残り（標準ピッカーの現状）

1. 利用者に、標準ピッカー（`Super + Ctrl + E`）で日本語を打てないことを確かめてもらう。
2. U6: 利用者に断ってから、適当な文字列をコピーし、標準ピッカーで絵文字を入力してもらい、`wl-paste` で直前の内容が残っているかを見る。
3. U7: 普段使うアプリ（ターミナル、ブラウザ、Electron 製アプリ）に、標準ピッカーで入力してもらう。

検証: U6 と U7 の結果が `docs/VERIFICATION.md` に書いてある。入力できないアプリがあれば、既知の制限として名前を残す。

### 2. 手順1（複製して、IME の入力を通す）

1. `omarchy plugin clone omarchy.emojis --edit` を実行する。複製は `~/.config/omarchy/plugins/<ユーザー名>.emojis/` にできる（この PC では `owner.emojis` になる見込み。`omarchy plugin list` で確かめる）。設計書によると、`Super + Ctrl + E` がこの複製を開くようになる。
2. 複製した `Emojis.qml` の検索欄（`Text` と `keyCatcher` の組）を、`/usr/share/omarchy/shell/plugins/menu/Menu.qml` の1629行目の使い方にならって `FilterInput` に置き換える。
3. `preeditText` と `onPreeditTextChanged` を `console.log` で出し、利用者に「ねこ」と打ってもらう。

検証: 変換と確定ができる（U2）。確定前のひらがなが `preeditText` に入り、変わるたびに通知される（U3）。変換中の `Enter`、矢印、`Esc` が IME に渡り、ピッカーの操作にならない（U5）。
想定と違った場合の対応は、設計書2章の表の右の列にある。

### 3. 手順2（絵文字データと検索を差し替える）

1. 複製のフォルダに `emoji-data.json` と `EmojiSearch.js` をコピーする（リンクは置けない）。
2. 複製の検索を差し替える。入力は「確定済みの文字列＋変換中の文字列」とする。索引は読み込み時に1回だけ作る。

検証: 完了条件の検索の項目を、利用者に打ってもらって確かめる。開いてから操作できるまでに待たされる場合は、マニフェストに `keepLoaded: true` を付ける（U8）。

### 4. 記録

1. `docs/VERIFICATION.md` の表を更新する。
2. 標準ピッカーを複製したことを `omalog add` で記録する（「規律」を参照）。

## 対象ファイル

このリポジトリ（`~/development/repos/extensions/emoji-bako-omarchy`）。

| パス | 内容 |
|---|---|
| `AGENTS.md` | 作業の決まり |
| `docs/DESIGN.md` | 設計書。2章（U1〜U9）、5章（手順）、6章（検索） |
| `docs/VERIFICATION.md` | 実機での確認記録。ここに書き足す |
| `EmojiSearch.js` | `normalize`、`buildIndex`、`search`。末尾の `module.exports` で node からも読める |
| `emoji-data.json` | `categories[].emojis[]` に `char`、`englishName`、`japaneseName`、`japaneseKeywords`、`readings` |
| `test/search.test.js` | 検索のテスト |

Omarchy 側（読むだけ。変更しない）。

| パス | 内容 |
|---|---|
| `/usr/share/omarchy/shell/plugins/emojis/Emojis.qml` | 標準ピッカー（364行）。複製の元 |
| `/usr/share/omarchy/shell/plugins/emojis/EmojiSearch.js` | 標準の検索。データは `e`（絵文字）と `k`（キーワード）で、このリポジトリのデータとは形が違う |
| `/usr/share/omarchy/shell/Ui/FilterInput.qml` | IME の文字を受け取れる検索欄（26行）。`keyHandler` に渡した Item が先にキーを見る |
| `/usr/share/omarchy/shell/plugins/menu/Menu.qml` の1629行目 | `FilterInput` の使い方と `preeditText` の参照 |
| `/usr/share/omarchy/shell/Ui/OverlayWindow.qml` | 画面全体のオーバーレイ。キーボードフォーカスは `shownKeyboardFocus` |
| `/usr/share/omarchy/bin/omarchy-menu-emoji-insert` | 絵文字の入力の方法 |
| `/usr/share/omarchy/default/agents/skills/omarchy-make-plugin/SKILL.md` | プラグインの作り方 |

## 規律

- **検証ゲート**: `node --test test/` を通してから完了とする。このリポジトリに typecheck、lint、build はない。
- **完了報告**: 何を・なぜ・影響範囲・実施した検証・未対応/要確認事項を、日本語で報告する。
- **プロジェクト固有の罠**:
  - 設計書が挙げる `docs/omarchy-shell.md`、`manual/46-shell-plugins.md`、`docs/input-methods.md` は、`/usr/share/omarchy` に入っていない。標準プラグインのソースと上の `SKILL.md` を読む。
  - プラグインのフォルダの中にシンボリックリンクを置けない。ファイルはコピーする。
  - プラグインのファイルは、保存すると自動で読み直される。効かないときは `omarchy-shell shell reloadPlugins`。
  - シェルのログは `qs log` で見る（使い方は `qs log --help`）。
  - QML を `omarchy-shell` の外で動かして確かめるときは `QT_FORCE_STDERR_LOGGING=1 QT_QPA_PLATFORM=offscreen /usr/lib/qt6/bin/qml -a core <ファイル>`。この変数がないと `console.log` が端末に出ない。`XMLHttpRequest` でローカルのファイルを読むなら `QML_XHR_ALLOW_FILE_READ=1` も要る。
- **この PC のカスタマイズの記録**: この PC の設定・アプリ・常駐サービス・`/etc` を変えたときは、動作を確かめた後、確認を取らずに `omalog add` で記録し、返答の最後に「記録しました」と1行添える。書き方は `~/development/repos/lab/omarchy-customizations/AGENTS.md` に従う。このタスクでは、標準ピッカーの複製が当たる。戻し方は `omarchy plugin remove <複製のid>`（標準ピッカーに戻る）。

## 制約・規約

- 文字を打つ確認、貼り付けの確認は、利用者に頼む。エージェントがキー入力を送って代わりに確かめない。
- 利用者のクリップボードを勝手に書き換えない。`wl-copy` を使う確認は、断ってから行う。
- Omarchy の部品は `FilterInput`、`OverlayWindow`、`BorderSurface`、`PointerMoveGate`、`Style`、`Color`、`Util` に絞る。
- `emoji-data.json` と `LICENSE-UNICODE.txt` を手で直さない。
- 用語は macOS版の `GLOSSARY.md`（<https://github.com/tmstack-io/emoji-bako>）に合わせる。

## 検証方法

```sh
cd ~/development/repos/extensions/emoji-bako-omarchy
node --test test/        # 11件すべて通る
omarchy plugin list      # 複製の id と状態（enabled）を確かめる
```

`omarchy plugin validate ./` は、`EmojiBako.qml` を置く手順3まで `entry point file not found` で失敗する。今回は通さなくてよい。
画面の確認は「実装方針・手順」の各検証のとおり、利用者に頼む。

## 未決事項

- **レイヤーの名前空間**: 設計書は `emojibako` としているが、その名前だと標準ピッカー向けの Hyprland のルール（`/usr/share/omarchy/default/hypr/apps/omarchy-shell.lua` の12行目、`default/hypr/toggles/window-glassy.lua` の12行目）が当たらない。手順3で決める。試作では、複製が元から持つ `omarchy-emojis` のままにする。
- **クリップボードの書き戻しを作るか**: U6 の結果で決まる（手順5）。今回は結果を記録するだけ。
- **リポジトリの名前と公開先**: 未定。今回は触れない。

## 起動方法

新規セッションで次のように指示する。

```
このファイルを読んで実装してください: /home/owner/development/repos/extensions/emoji-bako-omarchy/docs/prompt/20261222-prototype-steps-0-2-prompt.md
```
