<p align="center"><img src="icons/icon128.png" width="96" alt="ChessPineapple logo"></p>

<h1 align="center">ChessPineapple</h1>

<p align="center">Scan any chessboard on your screen and get the best move. Free, private, and it runs in your browser.</p>

---

ChessPineapple is a chess position scanner. It comes in two forms that share the same code:

- **🌐 Website:** **https://yijianxiao2023-netizen.github.io/ChessPineapple/** works in any modern browser with nothing to install. Paste a screenshot, drop or upload an image, or share your screen or a tab.
- **🧩 Chrome extension:** a side panel that scans the page you're on with one click and draws the best move right on the board.

Either way, it will:

1. **Find the board** in the picture.
2. **Read every square** with a small neural network that runs on your device.
3. **Get the best move** from the Lichess cloud database (instant for known positions) or from **Stockfish 19** running in your browser.
4. **Show the move** as an arrow, with the top 3 lines and an eval bar.

Nothing is uploaded to a ChessPineapple server, because there isn't one. Images are processed on your computer. The only thing that leaves your browser is the position's FEN, sent to Lichess's public cloud-eval API, and you can turn that off in Settings.

## Features

- **Website:** paste (<kbd>Ctrl</kbd>+<kbd>V</kbd>), drag and drop, upload, or **Share screen**. While sharing, **Auto-scan** watches the board and rescans by itself after each move, and it figures out whose turn it is from which side just moved. You can turn it off and use **Scan again** instead. Drag a box on the picture if it picks the wrong area; auto-scan keeps using that box.
- **Extension:** click the 🍍 icon or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>. **Select area** lets you drag around a board in a video or photo. The best move is drawn on the page.
- **Fast analysis:** Lichess cloud eval first, then multi-threaded Stockfish 19, with the top 3 lines and an eval bar.
- **Strength (Elo mode):** set **You (side to move)** to a rating from 600 to 2500 and the suggestions become the moves a player at that rating would most likely play, with a percentage for each. Weaker settings prefer simple, natural moves and sometimes miss the best one. Set **Opponent** to a different rating (or Engine) and the predicted line after each move plays your moves at your rating and your opponent's replies at theirs. It's built one move at a time, so it fills in over a few seconds.
- **Difficulty to find:** every suggested move gets a 1–10 score for how hard it is to spot. 1 is something obvious like grabbing a free piece. 10 is a quiet sacrifice or a deep idea. Captures and checks score lower. Quiet moves, retreats, sacrifices, and moves the engine only found at high depth score higher.
- **Fix mistakes:** uncertain squares are outlined in red. Use **Edit** to change any square, **Flip** if the board was upside down, and pick who's to move.
- **Open in Lichess** or **Copy FEN** to keep studying.
- **Fair play:** the extension refuses to scan live games on Chess.com and Lichess.

## Use the website

Just open **https://yijianxiao2023-netizen.github.io/ChessPineapple/**.

To host your own copy: fork the repo, then go to **Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / `(root)` → Save**. A minute later it's live at `https://<your-name>.github.io/ChessPineapple/`.

> The site uses [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) to enable cross-origin isolation on GitHub Pages so Stockfish can use several CPU threads. On the very first visit the page reloads once by itself; that's normal.

## Install as a Chrome extension (free)

You don't need to pay for the Chrome Web Store to use the extension yourself or share it:

1. Download this repo (**Code → Download ZIP**) and unzip it, or `git clone` it.
2. Go to `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder (the one with `manifest.json`).
4. Pin the 🍍 icon, open a page with a chessboard, and click it.

Works in Chrome 116+ and other Chromium browsers with side panels (Edge, Brave, Opera, Vivaldi). Edge also has its own add-on store, [Microsoft Edge Add-ons](https://partner.microsoft.com/dashboard/microsoftedge/), which is free to publish to.

## How it works

| Step | What happens | Code |
| --- | --- | --- |
| Capture | The extension screenshots the visible tab with `chrome.tabs.captureVisibleTab`. The website uses a pasted or uploaded image, or a frame from screen sharing (`getDisplayMedia`). | `panel.js`, `web.js` |
| Find the board | Edge detection looks for long straight lines where light and dark squares meet, then finds a set of evenly spaced lines in both directions (an 8×8 grid) and checks that the squares alternate in color. Boards that the page labels (Lichess, Chess.com) are also used as hints for orientation. | `src/detect.js` |
| Read the squares | The board is resized to 256×256 and cut into 64 tiles. A small CNN (3 conv layers, ~150k parameters, written in plain JavaScript, with no ML library) labels each tile as empty or one of 12 pieces. | `src/classifier.js`, `model/` |
| Build the position | Orientation is guessed from where the kings and pawns are, castling rights from king and rook squares, and the FEN is checked with chess.js. | `src/position.js` |
| Analyze | Lichess cloud eval is tried first. Stockfish 19 (lite NNUE, WebAssembly) runs in parallel. Both the side panel and the website are cross-origin isolated, so Stockfish can use several threads. | `src/engine.js` |
| UI | The board view, editing, and analysis display are shared by both versions. | `src/ui.js`, `src/scan.js` |

### The model

The square classifier is trained on synthetic boards: 40 open-source piece sets on random board colors, wood/marble textures, and book-style hatched squares, with highlights, move dots, arrows, coordinates, blur, JPEG artifacts, and imperfect cropping. See [`training/`](training/) to retrain it.

## Publishing to the Chrome Web Store (optional)

This is only needed if you want people to install the extension in one click from the store. Google charges a one-time $5 developer fee.

1. Make the zip: `./scripts/package.sh` (creates `dist/chesspineapple-<version>.zip` with only the files the extension needs).
2. Upload the zip at the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
3. Store listing tips:
   - **Single purpose:** "Recognize a chess position shown on screen and suggest the best move."
   - **Permission reasons:**
     - `<all_urls>` / `activeTab` / `scripting`: to screenshot the current tab, find the board on the page, and draw the move arrow.
     - `sidePanel`: the UI.
     - `storage`: to save settings.
     - `contextMenus`: the right-click "Scan chessboard" item.
   - **Privacy policy:** link to [`PRIVACY.md`](PRIVACY.md) on GitHub.
   - Screenshots: 1280×800 images of the side panel next to a board.

## Credits and licenses

ChessPineapple is licensed under the [Apache License 2.0](LICENSE). If you share or fork it, please keep the credit and this README.

Bundled third-party parts keep their own licenses:

- **Stockfish 19** ([stockfish.js](https://github.com/nmrugg/stockfish.js) by Nathan Rugg and the Stockfish team): GPL-3.0, see [`engine/COPYING-stockfish.txt`](engine/COPYING-stockfish.txt). It runs as a separate program in a Web Worker and talks to the extension over UCI. Its source is at https://github.com/official-stockfish/Stockfish and https://github.com/nmrugg/stockfish.js.
- **chess.js** by Jeff Hlywa: BSD-2-Clause, see [`lib/LICENSE-chess.js.txt`](lib/LICENSE-chess.js.txt).
- **Chessnut piece set** (side panel pieces) by Alexis Luengas: Apache-2.0.
- **Training data** was rendered from the piece sets and board themes in the [Lichess](https://github.com/lichess-org/lila) repository (see its `COPYING.md` for each set's author and license). No piece images other than Chessnut are shipped in the extension.
- **coi-serviceworker** by Guido Zuidhof: MIT.
- **Analysis** uses the public [Lichess cloud evaluation API](https://lichess.org/api#tag/Analysis).

ChessPineapple isn't affiliated with Chessvision.ai, Lichess, or Chess.com.
