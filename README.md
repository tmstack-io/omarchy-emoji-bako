# EmojiBako for Omarchy

日本語（ひらがな・カタカナ・漢字）でも英語でも検索できる絵文字ピッカー。
macOS版 [EmojiBako](https://github.com/tmstack-io/emoji-bako) を、[Omarchy](https://omarchy.org) のシェルプラグインとして作り直したもの。

- 日本語名、日本語キーワード、読み、英語名で検索する。IME で変換中の文字列でも絞り込む
- カテゴリを切り替えて探す。よく使う絵文字は、先頭のカテゴリに使用回数の多い順で並ぶ
- 選んだ絵文字を作業中のアプリに入力し、入力に使ったクリップボードを元に戻す

Omarchy 4.6.1 で確かめている。追加のパッケージは要らない（`quickshell`、`wl-clipboard`、`wtype`、`jq` は Omarchy の基本パッケージに入っている）。

## 導入

```sh
omarchy plugin add https://github.com/tmstack-io/omarchy-emoji-bako.git --enable
```

`~/.config/hypr/bindings.lua` に1行足す。

```lua
o.bind("SUPER + PERIOD", "EmojiBako", { panel = "io.tmstack.emojibako" })
```

標準ピッカーのキー（`Super + Ctrl + E`）で開きたい場合は、代わりに次のようにする。

```lua
o.rebind("SUPER + CTRL + E", "EmojiBako", { panel = "io.tmstack.emojibako" })
```

## 使い方

| キー | 動作 |
|---|---|
| 文字キー | 検索する。全カテゴリを横断して絞り込む |
| ← → ↑ ↓ | 選択を移す |
| Page Up、Page Down | 選択を1画面分移す |
| Tab、Shift + Tab | 次、前のカテゴリへ移る（入力があるあいだは何もしない） |
| Enter | 選択中の絵文字を入力する |
| Esc | 入力があれば消す。なければ閉じる |
| Backspace、Ctrl + Backspace、Ctrl + U | 入力を1文字、1語、全部消す |

マウスでは、絵文字のクリックで入力、カテゴリのタブのクリックで切り替え、カードの外のクリックで閉じる。

## 使用回数のバックアップ

使用回数は `~/.local/state/emojibako/usage.json` に保存する。
macOS版と同じ形式のファイルに書き出して、Mac との間で受け渡せる。

```sh
~/.config/omarchy/plugins/io.tmstack.emojibako/bin/usage-export              # カレントディレクトリに書き出す
~/.config/omarchy/plugins/io.tmstack.emojibako/bin/usage-import <ファイル>   # 読み込む
```

読み込むと、使用回数はファイルの内容に置き換わる（足し合わせない）。

## 設定

`~/.config/emojibako/config.json` があれば読む。なければ初期値を使う。

```json
{
  "clipboardRestoreDelay": 1
}
```

- `clipboardRestoreDelay`: 絵文字を貼り付けてから、クリップボードを元に戻すまでの秒数。絵文字が入力されないアプリがあるときは長くする

## 制限

- 絵文字の入力は、クリップボードに置いて `Shift + Insert` を送る方法による。`Shift + Insert` を貼り付けとして扱わないアプリには入力できない
- クリップボードは、1つの形式だけを元に戻す（文字列、なければ PNG 画像、それもなければ最初の形式）。複数の形式を持つ内容（表計算ソフトのセルなど）は、文字列か画像だけになる
- 元に戻すまでの待ち時間のうちに別の内容をコピーした場合は、その内容を残す
- スキントーンのバリエーションは含まない（絵文字 1,898件、Emoji 15.1）

## 開発

```sh
node --test test/            # 検索、使用回数、bin/ のスクリプトのテスト
omarchy plugin validate ./   # マニフェストの検査
test/look.sh                 # EmojiBako.qml を別の quickshell で読み込み、動きと見た目を確かめる
```

omarchy-shell は、一度読み込んだ QML を再起動するまで読み直さない。QML を直したら `test/look.sh` で確かめ、実機で試す前に `omarchy-restart-shell` を実行する。

- 設計: [docs/DESIGN.md](docs/DESIGN.md)
- 実機での確認記録: [docs/VERIFICATION.md](docs/VERIFICATION.md)

## ライセンス

- コード: [MIT](LICENSE)
- 絵文字の名前とキーワード（`emoji-data.json`）: [Unicode License v3](LICENSE-UNICODE.txt)
