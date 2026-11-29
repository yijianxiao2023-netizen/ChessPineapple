# ChessPineapple privacy policy

_Last updated: November 28, 2026_

ChessPineapple doesn't collect, store, sell, or share personal data. It has no accounts, no analytics, and no server of its own.

## What happens when you scan

- When you click **Scan page** (or use the shortcut or right-click menu), ChessPineapple takes a screenshot of the visible part of the current tab. The screenshot is processed **only on your computer**, inside the extension, to find the chessboard and read the pieces. It is never saved or uploaded.
- ChessPineapple reads the page's layout (the position and size of elements that look like chessboards) to help find the board. It doesn't read or send page text, form data, passwords, or browsing history.

## What leaves your browser

- **The chess position only.** To get an instant evaluation, the position (a FEN string such as `rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1`) is sent to the public Lichess cloud evaluation API at `lichess.org`. Lichess's own [privacy policy](https://lichess.org/privacy) applies to that request. You can turn this off under **Settings → Use Lichess cloud analysis**, and then all analysis runs locally with Stockfish.
- If you click **Open in Lichess**, a new tab opens on lichess.org with the position in the address.

## What is stored

- Your settings (think time, cloud analysis on/off, arrow on/off) are saved with `chrome.storage` on your device.

## Contact

Questions? Open an issue at https://github.com/yijianxiao2023-netizen/ChessPineapple/issues.
