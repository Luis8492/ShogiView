👉 [Support the project](https://buymeacoffee.com/luis8492)

# Shogi KIF Viewer

## Overview

**Shogi KIF Viewer** is an Obsidian plugin that renders Shogi data directly inside Markdown notes. It supports **KIF game records** and board-position formats such as **SFEN**, **BOD**, and **CSA**. It provides an interactive board, move navigation, variation browsing, and comments, allowing you to review and study games without leaving Obsidian.

---

## Features

### Core Functionality

* Render Shogi data embedded in Markdown code blocks (`kif`, `sfen`, `bod`, `csa`)
* Interactive Shogi board with real-time updates
* Display captured pieces and highlight move origin/destination
* Two board styles: plain characters, or a wooden board with shogi pieces
* Show comments, elapsed time, and metadata (event, opening, etc.)
* Edit comments next to the board, and link from them to notes or to moves in other records

### Navigation & Playback

* Move controls: **First / Back / Forward / Last**
* Control button labels can be configured via `controlButtonLabelMode` (`"text-with-icon"` or `"icon-only"`)
* Board wrapper width (board + captured pieces) can be configured via `boardWidthMode` (`"auto"` or `"manual"`) and `boardWrapperWidth` (manual width in px)
* Keyboard shortcuts (when focused):

  * ← / → : previous / next move
  * Home / End : first / last move
  * Space : start / stop autoplay
* Jump to any move number
* Autoplay from any selected position

### Position Search

* Find every game in the vault that reaches a position, including positions inside KIF records and their variations
* Match the whole board, or only the squares you choose
* Searches `kif`, `sfen`, `bod`, and `csa` code blocks and standalone `.kif` / `.kifu` files

### Evaluation

* Graph of the evaluation or the winning rate over the whole game, including variations, with mistakes and blunders marked
* Built-in engine that evaluates every move of a record, or a single position, without a connection to the internet (desktop only)
* Evaluations are saved in the note in the format of ShogiGUI, and records that ShogiGUI or ShogiBoard has analyzed show their graph right away

### Variation Tree

* SVG-based variation tree displayed below the board, with the move numbers above it
* Filled boxes are moves of sente, outlined boxes are moves of gote. The line on display is in the accent color of your theme
* Click nodes to jump to corresponding moves
* Scroll with mouse wheel

  * Vertical: wheel
  * Horizontal: Shift + wheel
* All variations are expanded (no folding of single variations)

---

## Usage

### Installation

1. Build the plugin.

2. Copy the generated files into your Obsidian vault:

   ```
   .obsidian/plugins/shogi-kif-viewer/
     ├─ main.js
     ├─ manifest.json
     └─ styles.css (optional)
   ```

   The folder name **must** match the `id` in `manifest.json` (`shogi-kif-viewer`).

3. Restart Obsidian.

4. Enable the plugin from **Settings → Community plugins**.

---

### Writing supported code blocks

#### KIF (move record)

Insert a KIF record using a fenced code block:

````markdown
```kif
# ----  ぴよ将棋 棋譜ファイル  ----
棋戦：ぴよ将棋
戦型：△ツノ銀雁木
開始日時：2025/09/20 17:38:04
終了日時：2025/09/20 17:54:54
手合割：平手
先手：プレイヤー
後手：プレイヤー
手数----指手---------消費時間--
   1 ２六歩(27)( 0:12/00:00:12)
   2 ３四歩(33)( 0:05/00:00:05)
   3 ２五歩(26)( 0:01/00:00:13)
```
````

Open the note in **Reading View** to display the board and variation tree.

#### SFEN (board position)

````markdown
```sfen
ln5nl/1rk2bg2/3p1gspp/pSP1p1p2/5P1PP/Pp1BP1S2/1P1PG1P2/K1G3+r2/LNs5L w NPp
```
````

#### BOD (board diagram)

````markdown
```bod
後手の持駒：歩
  ９ ８ ７ ６ ５ ４ ３ ２ １
+---------------------------+
|v香v桂 ・ ・ ・ ・ ・v桂v香|一
| ・v飛v玉 ・ ・v角v金 ・ ・|二
| ・ ・ ・v歩 ・v金v銀v歩v歩|三
|v歩 銀 歩 ・v歩 ・v歩 ・ ・|四
| ・ ・ ・ ・ ・ 歩 ・ 歩 歩|五
| 歩v歩 ・ 角 歩 ・ 銀 ・ ・|六
| ・ 歩 ・ 歩 金 ・ 歩 ・ ・|七
| 玉 ・ 金 ・ ・ ・v龍 ・ ・|八
| 香 桂v銀 ・ ・ ・ ・ ・ 香|九
+---------------------------+
先手の持駒：桂 歩
後手番
```
````

#### CSA (board position)

````markdown
```csa
P1-KY-KE *  *  *  *  * -KE-KY
P2 * -HI-OU *  * -KA-KI *  *
P3 *  *  * -FU * -KI-GI-FU-FU
P4-FU+GI+FU * -FU * -FU *  *
P5 *  *  *  *  * +FU * +FU+FU
P6+FU-FU * +KA+FU * +GI *  *
P7 * +FU * +FU+KI * +FU *  *
P8+OU * +KI *  *  * -RY *  *
P9+KY+KE-GI *  *  *  *  * +KY
P+00FU00KE
P-00FU
-
```
````

---

### Viewer Layout

* **Board & controls**: top
* **Evaluation**: below the board, if the record has evaluations
* **Variation tree**: below the board and the evaluation
* **Comments panel**: below the variation tree

Select the arrow next to the evaluation to hide the graph, or the one next to **Variations** to hide the variation tree. This applies to all records, and the plugin remembers it.

Click inside the viewer (or its controls) once to enable keyboard shortcuts.

### Editing comments

Select the comment below the board to edit it. Click outside the text or press Ctrl+Enter (Cmd+Enter on macOS) to save, or press Esc to cancel. The comment is written to the note as `*` lines below the move, or above the first move for the starting position. Remove all the text to delete the comment.

This works for `kif` code blocks in notes. If a note has several identical blocks and Obsidian does not tell which one a viewer belongs to, the comment is not saved and a message is shown.

### Evaluating records

Nothing is analyzed until you ask for it. Select **Evaluation 📈** above the board, then:

* **Start analysis** evaluates the positions that have no evaluation yet: the main line from the start, then the variations. The results appear while the analysis runs, and it goes on when you open another note. **Stop analysis** ends it and keeps the results so far.
* **Light**, **Standard** (default) and **Deep** set how thoroughly each position is searched: 1, 2 or 4 million nodes. To analyze a record again at another level, clear its evaluations first.
* **Save to note** writes the results into the code block. Until then they are only kept in memory, and are lost when Obsidian closes.
* **Clear evaluations…** removes all evaluations of the record from the note after asking you, including those from other apps. Your comments stay.

In the graph, up is good for sente. Select a point to go to that position. The dots mark moves that lowered the winning rate of the player by 15 points or more (**mistake**) or by 30 or more (**blunder**), and positions where variations start. The table below counts them for the line on display, together with **inaccuracies** (7.5 points or more) and the share of moves that the engine would have played too. The buttons above the graph switch between the winning rate and the evaluation, which is cut off at ±2000.

`sfen`, `bod` and `csa` code blocks have the same menu, and show the evaluation of the position as text. Records in standalone KIF files can be analyzed, but the results cannot be saved.

Each evaluation is one line below the move it belongs to, after its comment:

```
   2 ３四歩(33)
**解析 0 ○ 時間 00:03.1 深さ 20/24 ノード数 1984834 評価値 61 読み筋 ▲２六歩(27)
```

It holds the time, the depth, the number of nodes, the evaluation from the point of view of sente (`+詰 5` for a mate in 5 moves) and the best next move. `○` means that the move above was the best one. In `csa` blocks the line starts with `'**`, which makes it a comment. If a position has several such lines, for example for the second-best moves, the one with the greatest depth counts. These lines are not shown among the comments, and editing a comment does not change them.

The engine uses one processor core and needs a feature that Obsidian does not offer on mobile. Graphs are shown there too.

### Links in comments

Write `[[note]]`, `[[note#heading]]` or `[[note|text]]` in a comment to link to a note. Hold Ctrl (Cmd on macOS) to open it in a new tab.

To link to a move in a record, put the move after `#`:

| Link | Points at |
| --- | --- |
| `[[note#move42]]` | Move 42 of the main line |
| `[[note#var38/move42]]` | Move 42 in the variation that starts at move 38 |
| `[[note#var38-2/move42]]` | The same in the second variation that starts at move 38 |
| `[[note#var38/var40/move42]]` | Move 42 in a variation within that variation |
| `[[note#KIF2/move42]]` | Move 42 of the second `kif` block in the note |
| `[[note#move0]]` | The starting position |
| `[[game.kif#move42]]` | Move 42 of a standalone KIF file |
| `[[#move42]]` | Move 42 of the same record |

You do not have to write these by hand: go to the move and select **Copy link 🔗**, then paste the link into a comment. If you do type them, case and spaces do not matter, and the Japanese forms `42手`, `変化38手/42手` and `棋譜2/42手` work too.

* Links to moves work in comments only. Elsewhere in a note, they open the note without going to the move.
* Obsidian does not treat text in code blocks as links. Links in comments do not appear in backlinks or the graph, and they are not updated when you rename a note.

### Searching for a position

1. Start from a position in one of these ways:
   * Select **Search position 🔍** in a viewer to use the position it is showing, at any move or variation.
   * Run the command **Open position search** (or select its ribbon icon), then paste an SFEN or place pieces yourself.
2. Choose the squares that matter. A loaded position starts with the whole board selected; to search for a shape such as a castle, select **Deselect all** first.
   * Select a square to turn its condition on or off. Highlighted squares must match, and `×` means the square must be empty. Other squares can be anything.
   * Shift-click to apply the state of the last selected square to the whole rectangle between the two.
3. Change the position if needed:
   * Drag pieces between the board, the hands, and the column of unused pieces on the right. With touch, hold a piece briefly before moving it.
   * **Clear board** moves every piece to the column. **Reset board** sets up the starting position of an even game with no squares selected.
   * Instead of dragging, you can select a piece in hand or in the column, then select where to put it.
   * Right-click a piece to promote it or change its side. **Switch side** and **Promote** do the same for the last selected square.
4. Adjust the other conditions if needed:
   * **Pieces in hand**: ignore them (default), require at least the given counts, or require exactly those counts.
   * **Side to move**: either side (default), sente, or gote.
   * **Also match with sides swapped** (on by default): also find the same shape on the opposite side of the board.
5. Select a result to open the record at that move. Consecutive matches are grouped, for example **Moves 24–61**. Hold Ctrl (Cmd on macOS) to open it in a new tab.

The first search of a session reads the notes in the vault. After that, only changed files are read again. The index is kept in memory and nothing is written to your vault or sent anywhere.

### Standalone KIF files

`.kif` and `.kifu` files in the vault open in the same viewer, read-only. Both UTF-8 and Shift_JIS are supported.

### Settings

You can change viewer display settings from **Settings → Community plugins → Shogi KIF Viewer**:

1. In **Board style**, choose one of:
   * **Simple** (`simple`, default): pieces are plain characters in the colors of your theme, with the pieces in hand on the left and right of the board.
   * **Realistic** (`realistic`): a wooden board with shogi pieces, the same as in [ShogiBoard](https://github.com/Luis8492/ShogiBoard). Players and pieces in hand are on stands above and below the board, and pieces move when you step forward or use autoplay. They do not move if your system is set to reduce motion.

   The change also applies to boards that are already open. Position search always uses plain characters.
2. In **Control button labels**, choose one of:
   * **Text + icon** (`text-with-icon`)
     * `First ⏮` / `Back ◀` / `Forward ▶` / `Last ⏭`
     * `Autoplay ▶` (stopped) / `Pause ⏸` (playing)
   * **Icon only** (`icon-only`)
     * `⏮` / `◀` / `▶` / `⏭`
     * `▶` (stopped) / `⏸` (playing)
3. In **Board width mode**, choose one of:
   * **Auto** (`auto`): board-wrapper width is derived from the smaller value of the note reading area width and height. The realistic board is made to fit on the screen together with its stands.
   * **Manual** (`manual`): board-wrapper width is fixed to the value in **Board wrapper width (px)**.
4. In **Board wrapper width (px)**, set a width between `360` and `1400` when manual mode is selected. The value is applied when you press **Enter** or leave the field.

When board width changes, cell size is scaled and piece text (including captured pieces) scales with the same ratio, so promoted piece rendering remains visually consistent.

---

## KIF Support Details

* Supports common KIF headers (e.g. `棋戦`, `戦型`)
* Parses:

  * Same-square moves (`同`)
  * Drops (`打`)
  * Promotions (`成`) and non-promotions (`不成`)
  * Promoted pieces written as `龍` / `竜`, `成銀` / `全`, `成桂` / `圭`, `成香` / `杏`
  * Original coordinates `(27)`
  * Time notation `( 0:12/00:00:12)`
* Comment lines starting with `*` are attached to the preceding move. Before the first move, they are attached to the starting position; right after `変化：n手`, to the first move of the variation
* Variations defined by `変化：n手` are expanded into a move tree
* Handicap games (`手合割`, from `香落ち` to `十枚落ち`) start from the reduced board with gote (上手) to move
* A board diagram at the top of the record sets the starting position
* Initial position can be set with:

  * `初期表示手：15`
  * `start-move: 15`

## Position format support details (SFEN / BOD / CSA)

* `sfen` code block: parses board, side-to-move, and pieces in hand.
* `bod` code block: parses board diagram rows (`|...|`), `先手の持駒`, `後手の持駒`, and side-to-move (`先手番` / `後手番`).
* `csa` code block: parses `P1`-`P9` board rows, `P+` / `P-` hands (`00XX`), and side-to-move (`+` / `-`).
* These formats are position-first inputs. Move list playback is not included unless the source itself provides moves (e.g. KIF).

---

## Development

### Requirements

* Node.js 20.19 or later
* npm

### Setup

```bash
npm install
```

### Development Build (Watch Mode)

```bash
npm run dev
```

### Production Build

```bash
npm run build
```

Copy the generated artifacts into your Obsidian vault to test.

### Unit Tests

```bash
npm test
```

### Lint

```bash
npm run lint
```

---

## UI Preview (Standalone)

To preview the UI without Obsidian:

```bash
npm run ui:serve
```

Open the printed URL (typically `http://localhost:4173/scripts/preview/index.html`).
This preview uses a lightweight mock environment but renders the same UI as the plugin. Add `?board=realistic` to the URL to see the realistic board.

---

## UI Screenshot

### Quick Screenshot (Playwright)

```bash
npm run ui:screenshot
```

This command:

* Starts the preview server
* Opens the page in a headless browser
* Saves a screenshot to:

```
artifacts/ui-preview.png
```

(The file is ignored by Git.)

---

## Roadmap

* Language support improvements
* 

---

## License

The source code in this repository is under the BSD Zero Clause License (0BSD). See `LICENSE` for details.

`main.js`, the file that Obsidian installs, also contains the shogi engine [YaneuraOu](https://github.com/yaneurao/YaneuraOu) as built for browsers by [mizar](https://github.com/mizar/YaneuraOu.wasm) (npm package `@mizarjp/yaneuraou.k-p`). The engine is under the GNU General Public License v3.0, so `main.js` as a whole is distributed under that license. Its text is at the end of the file. The source code of the engine is in [the repository of that build](https://github.com/mizar/YaneuraOu.wasm/tree/c9c34f240f89b611ca34060466e61220b0d3180c).

The characters on the realistic pieces are outlines of [Shippori Mincho B1](https://github.com/fontdasu/ShipporiMincho), licensed under the SIL Open Font License 1.1.
