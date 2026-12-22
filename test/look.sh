#!/bin/bash

# EmojiBako.qml を、動いている omarchy-shell とは別の quickshell で読み込み、
# 決まった操作を順に行って、状態をログに出し、カードの絵を撮る。
#
# omarchy-shell は、一度読み込んだ QML を再起動するまで読み直さない（docs/VERIFICATION.md）。
# QML を直したあと、シェルを再起動する前に、読み込めることと動きを確かめるために使う。
#
# - オーバーレイ（OverlayWindow）は表示しない。カードだけを、フォーカスを取らない小さなウィンドウに
#   移して撮る。ウィンドウは10秒ほど画面に出る
# - 使用回数は一時フォルダに向け、絵文字の入力は /usr/bin/true に差し替える。
#   利用者の使用回数とクリップボードには触れない
# - キーイベントと IME は通らない。キー操作と日本語入力は、実機で確かめる
#
# 使い方: test/look.sh [絵を置くフォルダ] [最初に置く usage.json]

set -uo pipefail

plugin=$(realpath "$(dirname "${BASH_SOURCE[0]}")/..")
outdir=$(realpath -m "${1:-$(mktemp -d --suffix=-emojibako-look)}")
mkdir -p "$outdir"
: "${OMARCHY_PATH:?OMARCHY_PATH is not set}"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/config" "$work/state"
if [[ -n ${2:-} ]]; then
  mkdir -p "$work/state/emojibako"
  cp "$2" "$work/state/emojibako/usage.json"
fi
for item in "$OMARCHY_PATH"/shell/*; do
  [[ $(basename "$item") == "shell.qml" ]] || ln -s "$item" "$work/config/$(basename "$item")"
done
url="file://$plugin/EmojiBako.qml"
cat > "$work/external.sh" <<'EXT'
printf '%s' '{"counts":{"🎉":9,"🐈":2}}' > "$1.tmp" && mv "$1.tmp" "$1"
EXT
cat > "$work/config/shell.qml" <<QML
import QtQuick
import Quickshell
import qs.Commons
import qs.Commons as Commons

ShellRoot {
  id: harness
  property var picker: null
  property var card: null
  property int step: 0

  function log(label, value) { console.log("H " + label + " " + JSON.stringify(value)) }
  function chars(n) { return harness.picker.displayedEmojis.slice(0, n).map(function(e) { return e.char }).join("") }
  function state() {
    var p = harness.picker
    return { category: p.selectedCategory, count: p.displayedEmojis.length, index: p.selectedIndex,
             first: chars(10), name: p.selectedEmoji ? p.selectedEmoji.japaneseName : null, searching: p.searching, columns: p.columns }
  }
  function shot(name, next) {
    harness.card.grabToImage(function(result) { result.saveToFile("$outdir/" + name + ".png"); next() })
  }

  FloatingWindow {
    id: win
    implicitWidth: Style.space(400) + 24
    implicitHeight: Style.space(500) + 24
    color: Commons.Color.menu.background
    Item { id: host; anchors.fill: parent }
  }

  property var steps: [
    function() {
      var component = Qt.createComponent("$url")
      if (component.status !== Component.Ready) { log("ERROR", component.errorString()); Qt.quit(); return }
      harness.picker = component.createObject(harness, { insertCommand: "/usr/bin/true" })
      if (!harness.picker) { log("ERROR", "createObject failed: " + component.errorString()); Qt.quit(); return }
      var resources = harness.picker.resources
      for (var i = 0; i < resources.length; i++) {
        if ("shown" in resources[i]) {
          resources[i].shown = false   // オーバーレイは出さない
          var children = resources[i].contentItem.children
          for (var j = 0; j < children.length; j++) if (children[j].objectName === "emojiBakoCard") harness.card = children[j]
        }
      }
      if (!harness.card) { log("ERROR", "card not found"); Qt.quit(); return }
      harness.picker.cardWidth = Style.space(400)
      harness.picker.cardHeight = Style.space(500)
      harness.card.parent = host
      log("paths", { usage: harness.picker.usagePath, insert: harness.picker.insertCommand, japanese: harness.picker.japanese })
    },
    function() {
      log("loaded", { data: harness.picker.dataLoaded, usage: harness.picker.usageLoaded, counts: harness.picker.usageCounts })
      harness.picker.open("{}")
    },
    function() { log("open", state()); shot("1-open", function() {}) },
    function() { harness.picker.moveBy(-1); var a = state().index; harness.picker.moveRows(-1); var b = state().index
                 harness.picker.moveBy(1); harness.picker.moveBy(1); harness.picker.moveRows(1); log("move", { left: a, up: b, after: state() }) },
    function() { harness.picker.movePage(1); var a = state().index; harness.picker.movePage(-1); log("page", { down: a, up: state().index }) },
    function() { harness.picker.cycleCategory(-1); var a = state(); harness.picker.cycleCategory(1); harness.picker.cycleCategory(1); harness.picker.cycleCategory(1)
                 log("tab", { back: a, forward3: state() }); shot("2-people", function() {}) },
    function() { harness.picker.selectIndex(harness.picker.displayedEmojis.length - 1); harness.picker.moveBy(1); harness.picker.moveRows(1); log("end", state()) },
    function() { harness.picker.filterText = "ねこ" },
    function() { log("search", state()); harness.picker.cycleCategory(1); log("tabWhileSearching", state()); shot("3-search", function() {}) },
    function() { harness.picker.filterText = "ねこ　かお" },
    function() { log("and", state()); harness.picker.filterText = "zzzz" },
    function() { log("none", state()); shot("4-none", function() {}) },
    function() { harness.picker.filterText = "ねこ" },
    function() { harness.picker.moveBy(1); var picked = harness.picker.selectedEmoji.char; harness.picker.activateIndex(harness.picker.selectedIndex)
                 log("picked", { emoji: picked, opened: harness.picker.opened }) },
    function() { harness.picker.open("{}") },
    function() { log("reopen", { state: state(), counts: harness.picker.usageCounts, filter: harness.picker.filterText }); shot("5-frequent", function() {}) },
    function() { harness.picker.activateIndex(0); },
    function() { harness.picker.open("{}") },
    function() { log("reopen2", { state: state(), counts: harness.picker.usageCounts })
                 Quickshell.execDetached(["bash", "$work/external.sh", harness.picker.usagePath]) },
    function() {},
    function() { harness.picker.open("{}") },
    function() { log("external", { state: state(), counts: harness.picker.usageCounts }); shot("6-imported", function() {}) },
    function() { log("DONE", true); Qt.quit() },
  ]

  Timer {
    interval: 450; repeat: true; running: true
    onTriggered: { if (harness.step < harness.steps.length) harness.steps[harness.step++]() }
  }
}
QML
command="export HOME=${HOME@Q} OMARCHY_PATH=${OMARCHY_PATH@Q} XDG_STATE_HOME=${work@Q}/state QT_QPA_PLATFORMTHEME= QT_STYLE_OVERRIDE=; exec timeout 40 quickshell -p ${work@Q}/config --no-color >${work@Q}/log 2>&1"
hyprctl dispatch "hl.dsp.exec_cmd($(jq -Rn --arg c "bash -c ${command@Q}" '$c'), { float = true, no_initial_focus = true })" >/dev/null
for _ in {1..80}; do grep -qE "H DONE|H ERROR" "$work/log" 2>/dev/null && break; sleep 0.5; done
sleep 0.5
pgrep -f -- "quickshell -p $work/config" | xargs -r kill 2>/dev/null
# 別プロセスで動かすことから来る警告は除く
grep -E "^ *DEBUG qml: H |WARN|ERROR" "$work/log" \
  | grep -v "outside of the config folder\|IpcHandler\|dbus\|not placed in the graphics scene\|not previously tracked" \
  | sed -E 's/^ *DEBUG qml: //'
echo "--- usage.json"
cat "$work/state/emojibako/usage.json" 2>&1
echo "--- pictures: $outdir"
ls "$outdir"
grep -q "H DONE" "$work/log"
