# 実機での確認記録

[DESIGN.md](DESIGN.md) の2章「実機で確かめること」（U1〜U9）と手順0の結果を、ここに書き足していく。
設計書は実機で動かさずに書かれているので、実機と食い違った点もここに残す。

## 環境（2026-12-22）

| 項目 | 値 |
|---|---|
| Omarchy | 4.6.1-1（`OMARCHY_PATH=/usr/share/omarchy`） |
| Quickshell | 0.3.2（revision 2b4501a、パッケージ `quickshell 0.3.2.r7.g2b4501a-15`） |
| Qt（QMLのエンジン） | `qt6-declarative 6.12.1-1` |
| node | v26.15.1 |
| jq | 1.8.2 |
| 絵文字データの取得元 | `tmstack-io/emoji-bako` の `main`（取得時のHEADは `d088328`） |

## U1〜U9 の状況

| # | 状況 | 分かったこと |
|---|---|---|
| U1 | 確認済み（前例） | この PC で動いている外部プラグイン `owner.dock` が `import qs.Ui` と `import qs.Commons` を使っている |
| U2 | 確認済み | 複製したピッカーの検索欄を `FilterInput` に置き換えると、Mozc で「ねこ」と打って「猫」に変換し、確定できた。`OverlayWindow` のキーボードフォーカスは既定（`WlrKeyboardFocus.Exclusive`）のままでよい |
| U3 | 確認済み | 下の「IMEの入力」。`preeditText` に確定前の文字列が入り、1打鍵ごとに `onPreeditTextChanged` が呼ばれる |
| U4 | 確認済み | 下の「QMLのエンジンでの検索」。`normalize("NFKC")` は使える |
| U5 | 確認済み | 変換中の `Enter`、`Space`、矢印、`Esc` は IME が受け取り、ピッカーの `keyHandler` には1つも届かなかった（下の「IMEの入力」）。`preeditText` が空でないあいだキー操作を無視する処理は要らない |
| U6 | 確認済み（残らない） | 文字列をコピーしてから標準ピッカーで絵文字を入力すると、`wl-paste` は `Nothing is copied` を返した。直前の内容も絵文字も残らず、クリップボードは空になる。設計書7章の「クリップボードを元に戻す」は作る（手順5） |
| U7 | 確認済み | ターミナル、Chrome、Slack（Electron）、T3 Code（Electron）のどれにも、標準ピッカーから入力できた。入力できないアプリは見つかっていない |
| U8 | 確認済み | `keepLoaded` を付けなくても待たされない（利用者の体感）。開くたびに読み込み直しているが、合わせて20〜65msで終わる（下の「読み込みにかかる時間」）。`keepLoaded: true` は付けない |
| U9 | 確認済み | `Super + .` は空いている。既定の `config/hypr/bindings.lua` が、標準ピッカー用の例として `o.bind("SUPER + PERIOD", nil, { panel = "omarchy.emojis" })` をコメントで載せている。`Super + Ctrl + .` は Transcode に割り当て済み |

### QMLのエンジンでの検索（U4、U8）

`EmojiSearch.js` と `emoji-data.json` を、`omarchy-shell` の外で Qt のQMLランタイム（`/usr/lib/qt6/bin/qml`、offscreen）に読ませて動かした。

- `normalize`: `ﾈｺ` → `ねこ`、`ＣＡＴ` → `cat`、`ﾋﾞｰﾙ` → `びーる`、`タワー` → `たわー`
- 「ねこ」「ネコ」「ﾈｺ」「猫」「cat」のどれでも🐈が出る。「えがお」で😀が出る
- 1,898件で、JSONの解釈が4ms、索引の作成が21ms、検索1回が5〜8ms

### 手順0: 標準ピッカーの現状

- 標準ピッカー（`omarchy.emojis`）では、Mozc をオンにしても日本語を打てない。
- U6: `wl-copy` で文字列を置いてから標準ピッカーで絵文字を入力し、`wl-paste` を実行すると `Nothing is copied` になった。`bin/omarchy-menu-emoji-insert` が0.2秒後に `wl-copy --foreground` を止めるので、絵文字も元の内容も残らない。
- U7: 上の表のとおり。

### IMEの入力（U2、U3、U5）

複製（`owner.emojis`）の検索欄を `FilterInput` に置き換え、`keyHandler` に届いたキーと `preeditText` を `console.log` で出して確かめた。

- 「ねこ」と打って変換したときの `preeditText` は、`ｎ` → `ね` → `ねｋ` → `ねこ` → `猫` → （確定で）空。確定すると、`preeditText` が空になった直後に `text` が変わる。
- 打っている途中のローマ字は全角で入る（`ｎ`、`ねｋ`）。`normalize` が NFKC で半角にするので、「ねｋ」は「ねk」として検索される。
- 候補を選んでいるあいだは、選んでいる候補が `preeditText` に入る（`ネコ`、`根子`、`🐈️` など）。
- 変換中に押した `Space`、`Enter`、`↑`、`↓`、`Esc` は、`keyHandler` に1つも届かなかった。変換中の `Esc` は変換の取り消しになり、ピッカーは閉じない。変換中の `Enter` で絵文字は入力されない。
- 確定と変換の取り消しは `preeditText` と `text` を続けて変えるので、絞り込みは `Qt.callLater` で1回にまとめた。

### 手順2: 複製したピッカーでの検索

複製に `emoji-data.json` と `EmojiSearch.js` を置き、入力を「`text`＋`preeditText`」として `EmojiSearch.search` に渡した。

- 確定前の「ねこ」で絞り込まれ、🐈が出る。
- 確定した「ネコ」「ﾈｺ」「猫」と、直接入力の「cat」のどれでも🐈が出る。「えがお」で😀が出る。

### 読み込みにかかる時間（U8）

`keepLoaded` がないオーバーレイは、開くたびに作り直される（`shell.qml` の `Loader` は、開いているあいだだけ `active`）。複製したピッカーを6回開いたときの値。

| 区間 | 時間 |
|---|---|
| 部品ができてから `FileView` が読み終えるまで | 1〜41ms |
| JSONの解釈 | 3〜4ms |
| 索引の作成 | 13〜20ms |

## 設計書と実機の食い違い

1. **Omarchyの文書は手元にない。** `docs/omarchy-shell.md`、`manual/46-shell-plugins.md`、`docs/input-methods.md` は `/usr/share/omarchy` に入っていない（パッケージは `docs/` と `manual/` を含まない）。読むなら GitHub の `basecamp/omarchy`。手元で代わりになるのは `/usr/share/omarchy/default/agents/skills/omarchy-make-plugin/SKILL.md` と、標準プラグインのソース（`shell/plugins/`）。設計書12章のそのほかのファイルは、すべて手元にある。
2. **`Menu.qml` の `FilterInput` は1629行目**（設計書は「1640行付近」）。
3. **レイヤーの名前空間を `emojibako` にすると、標準ピッカー向けのHyprlandのルールが当たらない。** `default/hypr/apps/omarchy-shell.lua` の12行目（`no_anim`）と `default/hypr/toggles/window-glassy.lua` の12行目は、`omarchy-emojis` などの名前を並べて指定している。開閉のアニメーションと透過の見た目が標準ピッカーと変わるかを手順3で見て、変わるなら利用者の設定にルールを足す手順をREADMEに書くか、名前空間を決め直す。 → 手順3で、名前空間を標準ピッカーと同じ `omarchy-emojis` に決めた（設計書7章）。開閉の見た目は標準ピッカーと同じになった。
4. **プラグインのフォルダ自体はシンボリックリンクで置ける。** `~/.config/omarchy/plugins/superwhisper-panel` がリンクで、`superwhisper.panel` として読み込まれている。`omarchy plugin validate` が拒むのは、フォルダの中にあるリンクだけ（`.git` は除く）。手順3の開発用の配置は、次の形で試す。

   ```sh
   ln -s ~/Development/repos/extensions/omarchy-emoji-bako ~/.config/omarchy/plugins/io.tmstack.emojibako
   ```

5. **`omarchy plugin validate ./` は、入口のファイルがあることも調べる。** `EmojiBako.qml` を置くまでは `entry point file not found: 'EmojiBako.qml'` で失敗する（2026-12-22 時点の状態）。
6. **読み込み済みのプラグインは、保存しても `reloadPlugins` でも新しいコードにならない。** 設計書2章の「プラグインのファイルを保存すると、自動で読み直される」は、そのシェルでまだ一度も読み込んでいないファイルにしか当たらない。`shell.qml` の `finishPluginReload` は `Qt.clearComponentCache` があれば呼ぶ作りだが、この関数は QML にない（`typeof` が `undefined`）ので、一度読み込んだ QML と、そこから import した JavaScript はエンジンに残る。新しいコードを読ませるには `omarchy-restart-shell` を実行する。どちらのコードが動いているかは、ピッカーを開いた状態で `omarchy-shell shell call <id> <新しく足した関数> ''` を呼ぶと分かる（`unknown` なら古いコード）。
7. **`omarchy plugin clone` の `--edit` は `$EDITOR` を開くだけ。** エージェントが実行するときは付けない。複製の id は `owner.emojis` で、標準の `omarchy.emojis` は `disabled` になる。
8. **複製の `EmojiSearch.js` は標準の検索で、このリポジトリのものと同じ名前。** 手順2では上書きした。使わなくなった `emojis.json` は複製から消した。
9. **エージェントの端末には `WAYLAND_DISPLAY` がない。** `wl-copy` と `wl-paste` は `WAYLAND_DISPLAY=wayland-1` を付けて実行する（ソケットの名前は `ls $XDG_RUNTIME_DIR` で確かめる）。`omarchy-shell` は自分でソケットを探すので、そのままで動く。
10. **閉じるときに、遅らせた絞り込みが壊れかけの部品で動くことがある。** 6回開いたうち1回、`TypeError: Property 'rebuildDisplay' … is not a function (exception occurred during delayed function evaluation)` がログに出た。入力が変わった直後に閉じると、`Qt.callLater` で予約した絞り込みが、部品が片付けられたあとに実行される（きっかけは、変換中の文字を残したまま閉じたことだと見ているが、再現はさせていない）。絞り込みの先頭で `if (!root.opened) return` として避ける。手順3で入口を書くときも同じ形にする。
11. **`FileView` の変更監視（`watchChanges`）は、ファイルを置き換える書き方では通知が来ない。** 一時ファイルに書いて `mv` で置き換えると、`onFileChanged` が呼ばれなかった（最初はファイルがなかった場合で確かめた）。使用回数は、ピッカーを開くたびに `reload()` で読み直すことにした。
12. **`FileView.setText` は、フォルダがなければ作る。** `blockWrites: true` を付けると、書き終わるまで戻らない。書いた直後にピッカーを閉じても（部品が片付けられても）、ファイルは書かれている。
13. **`keepLoaded` がないと、絵文字を入力したあとの部品は捨てられる。** 使用回数を部品の中だけで増やしても次に開いたときには残らないので、毎回ファイルに書き、開くたびに読む。

## 手順3〜5の結果（2026-12-22）

リポジトリを `omarchy-emoji-bako` に改名し、`~/.config/omarchy/plugins/io.tmstack.emojibako` からリンクで参照させて、`Super + .` に割り当てた。`omarchy plugin validate ./` は通る。

### 別のquickshellでの確認（`test/look.sh`）

`EmojiBako.qml` を、動いているシェルとは別の quickshell で読み込み、関数を順に呼んで状態を見た。オーバーレイは出さず、カードだけを小さなウィンドウに移して絵を撮る。QML を直すたびにシェルを再起動しなくて済む。キーイベントと IME は通らないので、それらは下の実機での確認による。

- 開いたとき: 使用回数がなければ「顔と感情」（168件、8列）、あれば「よく使う絵文字」。選択は先頭
- ← → は端で止まる。↑ ↓ は移る先がなければ動かない。Page Down は8行分（1画面）進む
- Tab は「よく使う絵文字」から「旗」までを回る。入力があるあいだは動かない
- 「ねこ」で13件（先頭は🐈）、「ねこ　かお」で10件、「zzzz」で「該当する絵文字がありません」
- 絵文字を入力すると `usage.json` に書かれ、次に開くと「よく使う絵文字」の先頭に出る
- 形式が不正な `usage.json` は、警告をログに出して使用回数なしで始まる。次に入力したときに書き換わる
- 外から `usage.json` を置き換えると、次に開いたときに反映される

### 実機での確認（利用者）

| 項目 | 結果 |
|---|---|
| `Super + .` で開閉できる。表示は設計書7章のとおり | 確認済み |
| ← →（端で止まる）、↑ ↓、Page Up、Page Down | 確認済み |
| Tab、Shift + Tab。入力があるあいだは効かない | 確認済み |
| Backspace、Ctrl + Backspace、Ctrl + U、Esc（入力を消す、次に閉じる） | 確認済み |
| 確定前の「ねこ」で🐈に絞られる。変換中の Enter では入力されない。日本語名が出る | 確認済み |
| マウス（タブのクリック、絵文字のクリック、カードの外のクリック） | 確認済み |
| 絵文字を3回入力すると、開き直したときに「よく使う絵文字」の先頭に出る | 確認済み |
| クリップボードの書き戻し。文字列をコピーしてから絵文字を入力し、2秒後に貼り付けると元の文字列が出る | 確認済み（`wl-paste` でも元の文字列。一時ファイルは残らない） |
| `omarchy-restart-shell` のあとも使用回数が残っている | 確認済み |
| 使用回数を書き出し、同じファイルを読み込むと同じ内容に戻る | 確認済み（実データで実行） |

`wl-copy --foreground` が、ほかのプログラムのコピーで自分から終了することも実機で確かめた（設計書7章の6の判定の根拠）。待ち時間のうちに別の内容をコピーした場合に書き戻さないことは、`test/bin.test.js` で偽物の `wl-copy` を使って確かめてある。実機では確かめていない。

### 確かめていないこと

- macOS版で書き出したバックアップを読み込む、書き出したファイルを macOS版で読み込む。形式と検証の規則はテストで合わせてあるが、Mac との受け渡しは試していない。
- 文字列以外（画像など）をコピーした状態からの書き戻し。
- 表示言語が日本語でないときの表示（英語名、英語の文）。

## 試作の後始末

試作の複製（`owner.emojis`）は `omarchy plugin remove owner.emojis --yes` で消し、標準ピッカー（`Super + Ctrl + E`）に戻した。`omarchy plugin remove` は、消したフォルダを `~/.config/omarchy/plugins/.owner.emojis.bak.<日時>` に残す。
