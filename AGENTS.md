# EmojiBako for Omarchy で作業するときの決まり

macOS版 EmojiBako（<https://github.com/tmstack-io/emoji-bako>）を、Omarchy のシェルプラグイン（種別 `overlay`、id `io.tmstack.emojibako`）として作り直すリポジトリ。

- 仕様と進め方は [docs/DESIGN.md](docs/DESIGN.md)。手順0〜5の順に進める。
- 実機で確かめた結果と、設計書と実機の食い違いは [docs/VERIFICATION.md](docs/VERIFICATION.md)。U1〜U9 を確かめたら、ここに書き足す。
- 用語は macOS版の `GLOSSARY.md` に合わせる。

## 守ること

- **依存を足さない。** 使うのは Omarchy の基本パッケージに入っているもの（`quickshell`、`wl-clipboard`、`wtype`、`jq`）だけ。外部のコードも取り込まない。
- **Omarchy の部品は絞って使う。** `FilterInput`、`OverlayWindow`、`BorderSurface`、`PointerMoveGate`、`Style`、`Color`、`Util`、`Border` 以外を使うときは、理由を設計書（11章）に書く。
- **`bin/omarchy-menu-emoji-insert` を呼ばない。** 内部用のスクリプトなので、同じ方法を `bin/insert` に持つ。
- **`emoji-data.json` と `LICENSE-UNICODE.txt` を手で直さない。** macOS版の生成物の写し。更新は取得し直す（設計書4章）。
- **フォルダの中にシンボリックリンクを置かない。** `omarchy plugin validate` が拒む。
- **利用者のクリップボードを勝手に書き換えない。** `wl-copy` を使う確認は、利用者に断ってから行う。

## 変更したら

- `node --test test/` を通す。`EmojiSearch.js` と `UsageStore.js` は、QML と node の両方から読める形を保つ（末尾の `module.exports`）。
- バックアップの検証の規則は、`UsageStore.js` と `bin/usage-import`（jq）の両方にある。変えるときは両方を直す。`test/backup-cases.js` が両方を同じケースで確かめる。
- QML を直したら `test/look.sh` を実行する。omarchy-shell は、一度読み込んだ QML を再起動するまで読み直さない（保存しても反映されない）。実機で試す前に、利用者に断って `omarchy-restart-shell` を実行する。
- 入口の QML を置いたあとは、`omarchy plugin validate ./` も通す。
- 画面の確認が要る変更（IME の変換、キー操作、貼り付け）は、確認を1項目ずつ利用者に頼む。

## Omarchy 側を読む

- 標準プラグインのソースは `/usr/share/omarchy/shell/`（`plugins/emojis/`、`plugins/menu/Menu.qml`、`Ui/`、`Commons/`）。
- プラグインの作り方は `/usr/share/omarchy/default/agents/skills/omarchy-make-plugin/SKILL.md`。設計書が挙げる `docs/` と `manual/` は手元にない。

## この PC の設定を変えるとき

標準ピッカーの複製（`omarchy plugin clone`）、プラグインの有効化、`~/.config/hypr/bindings.lua` への追記は、この PC のカスタマイズに当たる。動作を確かめた後に `omalog add` で記録する（`~/Development/repos/lab/omarchy-customizations/AGENTS.md`）。このリポジトリの中の開発履歴は記録しない。
