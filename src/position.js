import { Chess } from '../lib/chess.js';
import { CLASSES } from './classifier.js';

export function labelsFromProbs(probs) {
  return probs.map((p) => {
    let best = 0;
    for (let i = 1; i < p.length; i++) if (p[i] > p[best]) best = i;
    return { label: CLASSES[best], conf: p[best] };
  });
}

export function toGrid(labels, flipped) {
  const g = [];
  for (let r = 0; r < 8; r++) {
    const row = [];
    for (let f = 0; f < 8; f++) {
      const i = flipped ? (7 - r) * 8 + (7 - f) : r * 8 + f;
      row.push(labels[i]);
    }
    g.push(row);
  }
  return g;
}

export function orientation(labels) {
  const find = (c) => labels.findIndex((l) => l === c);
  const wk = find('K'), bk = find('k');
  if (wk >= 0 && bk >= 0) {
    const wr = Math.floor(wk / 8), br = Math.floor(bk / 8);
    if (wr < 4 && br >= 4) return { flipped: true, sure: true };
    if (wr >= 4 && br < 4) return { flipped: false, sure: true };
  }
  let wsum = 0, wn = 0, bsum = 0, bn = 0;
  labels.forEach((l, i) => {
    const r = Math.floor(i / 8);
    if (l === 'P') { wsum += r; wn++; }
    if (l === 'p') { bsum += r; bn++; }
  });
  if (wn && bn) {
    const d = wsum / wn - bsum / bn;
    return { flipped: d < 0, sure: Math.abs(d) >= 2 };
  }
  let wAll = 0, bAll = 0, wc = 0, bc = 0;
  labels.forEach((l, i) => {
    if (l === '.') return;
    const r = Math.floor(i / 8);
    if (l === l.toUpperCase()) { wAll += r; wc++; } else { bAll += r; bc++; }
  });
  if (wc && bc) return { flipped: wAll / wc < bAll / bc - 1, sure: false };
  return { flipped: false, sure: false };
}

export function guessFlipped(labels) {
  return orientation(labels).flipped;
}

export function castling(grid) {
  const at = (r, f) => grid[r][f];
  let c = '';
  if (at(7, 4) === 'K') {
    if (at(7, 7) === 'R') c += 'K';
    if (at(7, 0) === 'R') c += 'Q';
  }
  if (at(0, 4) === 'k') {
    if (at(0, 7) === 'r') c += 'k';
    if (at(0, 0) === 'r') c += 'q';
  }
  return c || '-';
}

export function placement(grid) {
  return grid
    .map((row) => {
      let s = '', n = 0;
      for (const c of row) {
        if (c === '.') n++;
        else {
          if (n) s += n;
          n = 0;
          s += c;
        }
      }
      return s + (n ? n : '');
    })
    .join('/');
}

export function buildFen(grid, turn, castle) {
  const place = placement(grid);
  const cs = castle === undefined ? castling(grid) : castle;
  return `${place} ${turn} ${cs} - 0 1`;
}

export function problems(grid, turn) {
  const flat = grid.flat();
  const count = (c) => flat.filter((x) => x === c).length;
  const issues = [];
  if (count('K') !== 1) issues.push(`${count('K')} white kings`);
  if (count('k') !== 1) issues.push(`${count('k')} black kings`);
  if (grid[0].some((c) => c === 'P' || c === 'p') || grid[7].some((c) => c === 'P' || c === 'p')) issues.push('pawn on first/last rank');
  if (count('P') > 8 || count('p') > 8) issues.push('too many pawns');
  if (issues.length) return issues;
  const fen = buildFen(grid, turn);
  try {
    const ch = new Chess(fen);
    const other = new Chess(buildFen(grid, turn === 'w' ? 'b' : 'w'));
    if (other.inCheck()) issues.push(`${turn === 'w' ? 'Black' : 'White'} is in check but it's ${turn === 'w' ? 'White' : 'Black'}'s move`);
    void ch;
  } catch (e) {
    issues.push(String(e.message || e).replace(/^Invalid FEN: /, ''));
  }
  return issues;
}

export function uciToSan(fen, uciMoves) {
  try {
    const ch = new Chess(fen);
    const out = [];
    for (const u of uciMoves) {
      const m = ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      if (!m) break;
      out.push(m);
    }
    return out;
  } catch (e) {
    return [];
  }
}

export function isGameOver(fen) {
  try {
    const ch = new Chess(fen);
    if (ch.isCheckmate()) return 'Checkmate';
    if (ch.isStalemate()) return 'Stalemate';
    if (ch.isInsufficientMaterial()) return 'Draw (insufficient material)';
  } catch (e) {}
  return null;
}
