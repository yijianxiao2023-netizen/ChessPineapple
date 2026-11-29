import { Chess } from '../lib/chess.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function scoreFor(line, turn) {
  const s = turn === 'w' ? 1 : -1;
  if (line.mate !== null && line.mate !== undefined) {
    const m = line.mate * s;
    return m > 0 ? 10000 - m * 10 : -10000 - m * 10;
  }
  return line.cp * s;
}

export function moveDifficulty(fen, uci, { seenDepth = 1, isBest = false, gap = 0 } = {}) {
  let ch;
  try {
    ch = new Chess(fen);
  } catch (e) {
    return 5;
  }
  let m;
  try {
    m = ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch (e) {
    return 5;
  }
  if (!m) return 5;
  const me = m.color, them = me === 'w' ? 'b' : 'w';
  let d = 2;
  d += Math.max(0, Math.min(4, (seenDepth - 3) * 0.45));
  const capture = !!m.captured;
  const check = m.san.includes('+') || m.san.includes('#');
  if (m.san.includes('#')) d -= 1;
  if (capture) d -= 0.75;
  else if (check) d -= 0.25;
  else d += 1;
  if (m.promotion) d -= 0.5;
  const moved = m.promotion || m.piece;
  let attackers = [];
  try {
    attackers = ch.attackers(m.to, them) || [];
  } catch (e) {}
  if (attackers.length && moved !== 'k') {
    let defended = false;
    try {
      defended = ch.isAttacked(m.to, me);
    } catch (e) {}
    const cheapest = Math.min(...attackers.map((sq) => VAL[(ch.get(sq) || { type: 'q' }).type]));
    const gain = capture ? VAL[m.captured] : 0;
    const risk = defended ? Math.max(0, VAL[moved] - cheapest) : VAL[moved];
    if (risk - gain >= 2) d += 2.5;
    else if (risk - gain >= 1) d += 1.25;
  }
  if (moved !== 'p' && !capture) {
    const fromRank = +m.from[1], toRank = +m.to[1];
    if ((me === 'w' && toRank < fromRank) || (me === 'b' && toRank > fromRank)) d += 1;
  }
  if (isBest && gap >= 150 && !capture && !check) d += 0.75;
  return Math.max(1, Math.min(10, Math.round(d * 2) / 2));
}

function findChance(difficulty, elo) {
  const skill = 1 + ((Math.max(400, Math.min(2800, elo)) - 400) / 2400) * 9;
  return 1 / (1 + Math.exp(1.3 * (difficulty - skill - 0.5)));
}

function temperature(elo) {
  const e = Math.max(400, Math.min(2800, elo));
  return 220 * Math.pow(0.5, (e - 400) / 450) + 8;
}

export function eloChoices(fen, result, elo) {
  const turn = fen.split(' ')[1];
  const lines = result.lines.filter((l) => l && l.moves && l.moves[0]);
  if (!lines.length) return [];
  const scores = lines.map((l) => scoreFor(l, turn));
  const best = Math.max(...scores);
  const sorted = scores.slice().sort((a, b) => b - a);
  const gap = sorted.length > 1 ? sorted[0] - sorted[1] : 0;
  const T = temperature(elo);
  const out = lines.map((l, i) => {
    const uci = l.moves[0];
    const isBest = scores[i] === best;
    const difficulty = moveDifficulty(fen, uci, { seenDepth: (result.firstSeen || {})[uci] || 1, isBest, gap });
    const loss = Math.min(1500, best - scores[i]);
    const w = Math.exp(-loss / T) * (0.08 + 0.92 * findChance(difficulty, elo));
    return { line: l, uci, difficulty, loss, w };
  });
  const total = out.reduce((a, o) => a + o.w, 0) || 1;
  out.forEach((o) => (o.p = o.w / total));
  return out.sort((a, b) => b.p - a.p);
}

export function engineDifficulties(fen, result) {
  const turn = fen.split(' ')[1];
  const lines = result.lines.filter((l) => l && l.moves && l.moves[0]);
  const scores = lines.map((l) => scoreFor(l, turn));
  const gap = scores.length > 1 ? scores[0] - scores[1] : 0;
  return lines.map((l, i) => moveDifficulty(fen, l.moves[0], { seenDepth: (result.firstSeen || {})[l.moves[0]] || 1, isBest: i === 0, gap }));
}
