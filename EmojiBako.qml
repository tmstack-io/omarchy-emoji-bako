import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "EmojiSearch.js" as EmojiSearch
import "UsageStore.js" as UsageStore

// EmojiBako のピッカー。上から、検索欄、カテゴリのタブ、絵文字のグリッド、選択中の絵文字の名前。
Item {
  id: root

  // 読み込み時に omarchy-shell が入れる
  property var shell: null
  property var manifest: null

  property bool opened: false
  property string filterText: ""
  // 検索の入力は「確定済みの文字列＋変換中の文字列」。確定を待たずに絞り込む
  readonly property string query: filterText + filterInput.preeditText
  readonly property bool searching: query.trim().length > 0
  property int selectedIndex: 0
  property string selectedCategory: "smileys"
  property var displayedEmojis: []
  readonly property var selectedEmoji: displayedEmojis[selectedIndex] || null

  // 絵文字データ。categoryEmojis はカテゴリの id から絵文字の並びを、emojisByChar は絵文字から1件を引く
  property var searchIndex: []
  property var categoryEmojis: ({})
  property var emojisByChar: ({})
  property bool dataLoaded: false

  property var usageCounts: ({})
  property bool usageLoaded: false
  // 開いたあと、データと使用回数がそろって最初のカテゴリを選んだか
  property bool viewReady: false

  readonly property string usagePath: (Quickshell.env("XDG_STATE_HOME") || (Quickshell.env("HOME") + "/.local/state")) + "/emojibako/usage.json"
  property string insertCommand: localPath("bin/insert")

  // 表示言語が日本語なら日本語名を、それ以外なら英語名を出す
  readonly property bool japanese: Qt.locale().name.indexOf("ja") === 0
  readonly property var strings: japanese ? ({
    search: "絵文字を検索",
    noMatches: "該当する絵文字がありません",
    noFrequentlyUsed: "よく使う絵文字はまだありません",
  }) : ({
    search: "Search emojis",
    noMatches: "No matching emojis",
    noFrequentlyUsed: "No frequently used emojis yet",
  })
  // 先頭の「よく使う絵文字」はデータにはなく、使用回数から作る
  readonly property var categories: [
    { id: "frequentlyUsed", icon: "⭐", en: "Frequently Used", ja: "よく使う絵文字" },
    { id: "smileys", icon: "😀", en: "Smileys", ja: "顔と感情" },
    { id: "people", icon: "🧑", en: "People", ja: "人と体" },
    { id: "animals", icon: "🐇", en: "Animals & Nature", ja: "動物と自然" },
    { id: "food", icon: "🍴", en: "Food & Drink", ja: "食べ物と飲み物" },
    { id: "travel", icon: "🚗", en: "Travel", ja: "旅行と場所" },
    { id: "activities", icon: "⚽", en: "Activities", ja: "アクティビティ" },
    { id: "objects", icon: "💻", en: "Objects", ja: "もの" },
    { id: "symbols", icon: "❤️", en: "Symbols", ja: "記号" },
    { id: "flags", icon: "🏳️", en: "Flags", ja: "旗" },
  ]

  // 標準ピッカーと同じテーマの値を使う
  property color background: Commons.Color.menu.background
  property color foreground: Commons.Color.menu.text
  property color border: Commons.Color.menu.border
  property var borderSpec: Border.surfaceSpec("menu", "border", border, Math.max(1, Style.space(2)))
  property color scrim: Commons.Color.menu.scrim
  property color selectedBackground: Commons.Color.menu.selectedBackground
  readonly property int cornerRadius: Style.cornerRadius
  property string fontFamily: Style.font.menuFamily
  property int contentMargin: Style.spacing.panelPadding
  property int headerHeight: Math.max(Style.space(34), Style.font.title + Style.spacing.controlPaddingY * 2)
  property int tabHeight: Math.max(Style.space(32), Style.font.heading + Style.spacing.controlPaddingY * 2)
  property int footerHeight: Style.font.body + Style.spacing.sm * 2
  property int contentSpacing: Style.spacing.md
  property int cardWidth: Math.min(Style.space(400), panel.width - Style.gapsOut * 2)
  property int cardHeight: Math.min(Style.space(500), panel.height - Style.gapsOut * 2)

  property int cellWidth: Math.max(Style.space(44), Style.font.display + Style.spacing.md)
  property int cellHeight: Math.max(Style.space(44), Style.font.display + Style.spacing.md)
  readonly property int columns: Math.max(1, Math.floor(resultGrid.width / cellWidth))

  function localPath(relative) {
    return decodeURIComponent(Qt.resolvedUrl(relative).toString().replace(/^[a-z]+:\/\//, ""))
  }

  function open(payloadJson) {
    root.opened = true
    root.filterText = ""
    filterInput.clear()
    root.viewReady = false
    // 開くたびに読み直す。bin/usage-import が書き換えた内容も、ここで反映される
    root.usageLoaded = false
    usageFile.reload()
    Qt.callLater(function() { filterInput.forceActiveFocus() })
  }

  function close() {
    root.opened = false
  }

  function dismiss() {
    root.opened = false
    if (root.shell && typeof root.shell.hide === "function")
      root.shell.hide((root.manifest && root.manifest.id) || "io.tmstack.emojibako")
  }

  function toggle() {
    if (root.opened) root.dismiss()
    else root.open("{}")
  }

  onFilterTextChanged: if (filterInput.text !== filterText) filterInput.text = filterText
  // 確定と変換の取り消しは、変換中の文字列と確定済みの文字列を続けて変える。callLater で1回の絞り込みにまとめる
  onQueryChanged: Qt.callLater(root.applyQuery)

  function applyQuery() {
    // 閉じるときに変換中の文字列が消えると、片付けが始まった部品でここが呼ばれる
    if (!root.opened) return
    root.selectedIndex = 0
    root.rebuildDisplay()
  }

  function loadEmojis(raw) {
    var items = []
    var byCategory = {}
    var byChar = {}
    try {
      var categories = JSON.parse(raw).categories || []
      for (var i = 0; i < categories.length; i++) {
        var emojis = categories[i].emojis || []
        byCategory[categories[i].id] = emojis
        for (var j = 0; j < emojis.length; j++) byChar[emojis[j].char] = emojis[j]
        items = items.concat(emojis)
      }
    } catch (error) {
      console.warn("[emojibako] emoji-data.json could not be read:", error)
    }
    root.searchIndex = EmojiSearch.buildIndex(items)
    root.categoryEmojis = byCategory
    root.emojisByChar = byChar
    root.dataLoaded = true
    root.resetView()
  }

  function loadUsage(raw) {
    var counts = {}
    if (raw !== null) {
      var usage = UsageStore.parseUsage(raw)
      // 形式が不正なら使用回数なしで始める。次に絵文字を入力するまで、ファイルは書き換えない
      if (usage.error) console.warn("[emojibako] usage.json is ignored:", usage.error)
      counts = usage.counts
    }
    root.usageCounts = counts
    root.usageLoaded = true
    if (root.viewReady) root.rebuildDisplay()
    else root.resetView()
  }

  function isKnownEmoji(emoji) {
    return root.emojisByChar[emoji] !== undefined
  }

  function frequentlyUsedEmojis() {
    return UsageStore.frequentlyUsed(root.usageCounts, root.isKnownEmoji).map(function(emoji) {
      return root.emojisByChar[emoji]
    })
  }

  // 開いたとき: カテゴリは「よく使う絵文字」、使用回数が1件もなければ「顔と感情」。選択は先頭
  function resetView() {
    if (!root.opened || !root.dataLoaded || !root.usageLoaded) return
    root.selectedCategory = root.frequentlyUsedEmojis().length > 0 ? "frequentlyUsed" : "smileys"
    root.selectedIndex = 0
    root.viewReady = true
    root.rebuildDisplay()
  }

  function rebuildDisplay() {
    if (!root.opened || !root.viewReady) return
    pointerGate.reset()
    var out
    if (root.searching) out = EmojiSearch.search(root.query, root.searchIndex, root.usageCounts)
    else if (root.selectedCategory === "frequentlyUsed") out = root.frequentlyUsedEmojis()
    else out = root.categoryEmojis[root.selectedCategory] || []
    root.displayedEmojis = out

    if (root.selectedIndex >= out.length) root.selectedIndex = Math.max(0, out.length - 1)
    Qt.callLater(root.showSelection)
  }

  function showSelection() {
    if (root.opened && root.displayedEmojis.length > 0) resultGrid.positionViewAtIndex(root.selectedIndex, GridView.Contain)
  }

  function selectIndex(index) {
    pointerGate.reset()
    root.selectedIndex = index
    resultGrid.positionViewAtIndex(index, GridView.Contain)
  }

  // ← →: 1つ移す。端では止まる
  function moveBy(delta) {
    var next = root.selectedIndex + delta
    if (next < 0 || next >= root.displayedEmojis.length) return
    root.selectIndex(next)
  }

  // ↑ ↓: 1行移す。移る先がなければ動かない
  function moveRows(rows) {
    var next = root.selectedIndex + rows * root.columns
    if (next < 0 || next >= root.displayedEmojis.length) return
    root.selectIndex(next)
  }

  // Page Up、Page Down: 1画面分移す。移れる行まで進む
  function movePage(direction) {
    var visibleRows = Math.max(1, Math.floor(resultGrid.height / root.cellHeight))
    var next = root.selectedIndex
    for (var i = 0; i < visibleRows; i++) {
      var candidate = next + direction * root.columns
      if (candidate < 0 || candidate >= root.displayedEmojis.length) break
      next = candidate
    }
    if (next !== root.selectedIndex) root.selectIndex(next)
  }

  function selectCategory(id) {
    root.filterText = ""
    filterInput.clear()
    root.selectedCategory = id
    root.selectedIndex = 0
    root.rebuildDisplay()
  }

  // Tab、Shift + Tab: 次、前のカテゴリへ。端の次は反対側に戻る。入力があるあいだは何もしない
  function cycleCategory(delta) {
    if (root.searching) return
    var count = root.categories.length
    for (var i = 0; i < count; i++) {
      if (root.categories[i].id === root.selectedCategory) {
        root.selectCategory(root.categories[(i + delta + count) % count].id)
        return
      }
    }
  }

  function setFilter(nextFilter) {
    root.filterText = nextFilter
  }

  function activateIndex(index) {
    if (index < 0 || index >= root.displayedEmojis.length) return
    root.applySelected(root.displayedEmojis[index].char)
  }

  // 使用回数を1つ増やして保存し、ピッカーを閉じてから、絵文字を入力する
  function applySelected(emoji) {
    if (!emoji) return
    var command = root.insertCommand
    var counts = UsageStore.increment(root.usageCounts, emoji)
    usageFile.setText(UsageStore.serializeUsage(counts))
    root.usageCounts = counts
    root.dismiss()
    Quickshell.execDetached([command, emoji])
  }

  PointerMoveGate {
    id: pointerGate
    referenceItem: card
  }

  FileView {
    path: root.localPath("emoji-data.json")
    onLoaded: root.loadEmojis(text())
  }

  FileView {
    id: usageFile
    path: root.usagePath
    // 書いた直後にピッカーを閉じるので、書き終わるまで待つ
    blockWrites: true
    atomicWrites: true
    printErrors: false
    onLoaded: root.loadUsage(text())
    onLoadFailed: function(error) {
      if (error !== FileViewError.FileNotFound) console.warn("[emojibako] usage.json could not be read:", FileViewError.toString(error))
      root.loadUsage(null)
    }
  }

  OverlayWindow {
    id: panel
    shown: root.opened
    // 標準ピッカーと同じ名前にして、Omarchy が標準ピッカーに当てている Hyprland のルール
    // （開閉のアニメーションなし、Glassy のぼかし）を受ける
    WlrLayershell.namespace: "omarchy-emojis"

    Rectangle {
      anchors.fill: parent
      color: root.scrim
    }

    MouseArea {
      anchors.fill: parent
      onClicked: root.dismiss()
    }

    BorderSurface {
      id: card
      objectName: "emojiBakoCard"
      width: root.cardWidth
      height: root.cardHeight
      radius: root.cornerRadius
      anchors.centerIn: parent
      color: root.background
      borderSpec: root.borderSpec
      padding: root.contentMargin

      MouseArea { anchors.fill: parent; onClicked: {} }

      Item {
        id: keyCatcher
        anchors.fill: parent

        // フォーカスは filterInput にある。filterInput がすべてのキーを先にここへ回す。
        // IME で変換中のキーは IME が受け取るので、ここには届かない
        Keys.onPressed: function(event) {
          if (event.key === Qt.Key_Escape) {
            if (root.filterText) root.setFilter("")
            else root.dismiss()
            event.accepted = true
          } else if (Util.editsFilter(event, root.filterText)) {
            root.setFilter(Util.editedFilter(event, root.filterText))
            event.accepted = true
          } else if (event.key === Qt.Key_Backtab || (event.key === Qt.Key_Tab && (event.modifiers & Qt.ShiftModifier))) {
            root.cycleCategory(-1)
            event.accepted = true
          } else if (event.key === Qt.Key_Tab) {
            root.cycleCategory(1)
            event.accepted = true
          } else if (Util.readingKey(event) === Qt.Key_Left) {
            root.moveBy(-1)
            event.accepted = true
          } else if (Util.readingKey(event) === Qt.Key_Right) {
            root.moveBy(1)
            event.accepted = true
          } else if (event.key === Qt.Key_Up) {
            root.moveRows(-1)
            event.accepted = true
          } else if (event.key === Qt.Key_Down) {
            root.moveRows(1)
            event.accepted = true
          } else if (event.key === Qt.Key_PageUp) {
            root.movePage(-1)
            event.accepted = true
          } else if (event.key === Qt.Key_PageDown) {
            root.movePage(1)
            event.accepted = true
          } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
            root.activateIndex(root.selectedIndex)
            event.accepted = true
          }
        }
      }

      Column {
        anchors.fill: parent
        anchors.topMargin: card.contentTopInset
        anchors.rightMargin: card.contentRightInset
        anchors.bottomMargin: card.contentBottomInset
        anchors.leftMargin: card.contentLeftInset
        spacing: root.contentSpacing

        Item {
          width: parent.width
          height: root.headerHeight

          FilterInput {
            id: filterInput
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            keyHandler: keyCatcher
            color: root.foreground
            font.family: root.fontFamily
            font.pixelSize: Style.font.heading
            onTextChanged: if (text !== root.filterText) root.setFilter(text)
          }

          Text {
            textFormat: Text.PlainText
            anchors.fill: filterInput
            verticalAlignment: Text.AlignVCenter
            visible: !root.query
            text: root.strings.search
            color: root.foreground
            opacity: 0.58
            font.family: root.fontFamily
            font.pixelSize: Style.font.heading
            elide: Text.ElideRight
          }
        }

        Row {
          id: tabRow
          objectName: "emojiBakoTabs"
          width: parent.width
          height: root.tabHeight
          // 文字を打っているあいだは全カテゴリを横断するので、どのタブも選ばれていない見た目にする
          opacity: root.searching ? 0.4 : 1

          Repeater {
            model: root.categories

            Rectangle {
              required property var modelData

              readonly property bool current: !root.searching && modelData.id === root.selectedCategory

              width: tabRow.width / root.categories.length
              height: tabRow.height
              radius: root.cornerRadius
              color: current ? root.selectedBackground : "transparent"

              Text {
                textFormat: Text.PlainText
                text: parent.modelData.icon
                font.family: root.fontFamily
                font.pixelSize: Style.font.heading
                anchors.centerIn: parent
              }

              MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: root.selectCategory(parent.modelData.id)
              }
            }
          }
        }

        Item {
          width: parent.width
          height: parent.height - root.headerHeight - root.tabHeight - root.footerHeight - root.contentSpacing * 3

          GridView {
            id: resultGrid
            objectName: "emojiBakoGrid"
            anchors.fill: parent
            model: root.displayedEmojis
            clip: true
            cellWidth: root.cellWidth
            cellHeight: root.cellHeight
            boundsBehavior: Flickable.StopAtBounds

            WheelHandler {
              acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
              target: null
              onWheel: function(event) {
                var delta = event.pixelDelta.y * Style.touchpadScrollFactor || event.angleDelta.y / 120 * root.cellHeight * 3
                if (delta === 0) return
                pointerGate.reset()
                var bottom = resultGrid.originY + Math.max(0, resultGrid.contentHeight - resultGrid.height)
                resultGrid.contentY = Math.max(resultGrid.originY, Math.min(bottom, resultGrid.contentY - delta))
                event.accepted = true
              }
            }

            delegate: Rectangle {
              required property int index
              required property var modelData

              width: root.cellWidth
              height: root.cellHeight
              radius: root.cornerRadius
              color: index === root.selectedIndex ? root.selectedBackground : "transparent"

              Text {
                textFormat: Text.PlainText
                text: parent.modelData.char
                font.family: root.fontFamily
                font.pixelSize: Style.font.display
                anchors.centerIn: parent
                horizontalAlignment: Text.AlignHCenter
                verticalAlignment: Text.AlignVCenter
              }

              MouseArea {
                id: mouseArea
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onPositionChanged: function(mouse) {
                  if (!pointerGate.moved(mouseArea, mouse)) return
                  root.selectedIndex = index
                }
                onClicked: {
                  root.selectedIndex = index
                  root.activateIndex(index)
                }
              }
            }
          }

          Text {
            textFormat: Text.PlainText
            anchors.centerIn: parent
            width: parent.width - 2 * root.contentMargin
            visible: root.viewReady && root.displayedEmojis.length === 0
            text: root.searching ? root.strings.noMatches : root.strings.noFrequentlyUsed
            color: root.foreground
            opacity: 0.7
            font.family: root.fontFamily
            font.pixelSize: Style.font.title
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.Wrap
          }
        }

        Item {
          width: parent.width
          height: root.footerHeight

          // 選択中の絵文字の名前
          Text {
            textFormat: Text.PlainText
            anchors.left: parent.left
            anchors.right: categoryName.left
            anchors.rightMargin: Style.spacing.md
            anchors.verticalCenter: parent.verticalCenter
            text: root.selectedEmoji ? (root.japanese ? root.selectedEmoji.japaneseName : root.selectedEmoji.englishName) : ""
            color: root.foreground
            font.family: root.fontFamily
            font.pixelSize: Style.font.body
            elide: Text.ElideRight
          }

          Text {
            id: categoryName
            textFormat: Text.PlainText
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            text: {
              if (root.searching) return ""
              for (var i = 0; i < root.categories.length; i++) {
                if (root.categories[i].id === root.selectedCategory) return root.japanese ? root.categories[i].ja : root.categories[i].en
              }
              return ""
            }
            color: root.foreground
            opacity: 0.58
            font.family: root.fontFamily
            font.pixelSize: Style.font.body
          }
        }
      }
    }
  }
}
