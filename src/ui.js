import { buildFen, problems, uciToSan, isGameOver } from './position.js';
import { cloudEval, Engine } from './engine.js';
import { assetUrl } from './assets.js';
import { eloChoices, engineDifficulties } from './elo.js';
import { Chess } from '../lib/chess.js';

const $ = (id) => document.getElementById(id);
const PIECE_FILE = { P: 'wP', N: 'wN', B: 'wB', R: 'wR', Q: 'wQ', K: 'wK', p: 'bP', n: 'bN', b: 'bB', r: 'bR', q: 'bQ', k: 'bK' };
const isExt = typeof chrome !== 'undefined' && !!(chrome.runtime && chrome.runtime.id);

export const engine = new Engine();

export const state = {
  grid: null,
  conf: null,
  flipped: false,
  turn: 'w',
  userFlipped: false,
  editing: false,
  selPiece: 'P',
  token: 0,
};

export const settings = { movetime: 1500, cloud: true, overlay: true, turn: 'w', elo: 0, oppelo: -1 };

const hooks = { onBest: null, onClear: null };

export function status(msg, err = false) {
  const s = $('status');
  s.innerHTML = msg;
  s.classList.toggle('err', err);
}

async function loadSettings() {
  let s = {};
  try {
    if (isExt && chrome.storage) s = await chrome.storage.local.get(['movetime', 'cloud', 'overlay', 'turn', 'elo', 'oppelo']);
    else s = JSON.parse(localStorage.getItem('chesspineapple-settings') || '{}');
  } catch (e) {}
  Object.assign(settings, Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)));
  if (settings.turn !== 'w' && settings.turn !== 'b') settings.turn = 'w';
  state.turn = settings.turn;
  $('turn-w').classList.toggle('on', state.turn === 'w');
  $('turn-b').classList.toggle('on', state.turn === 'b');
  $('movetime').value = String(settings.movetime);
  $('elo').value = String(+settings.elo || 0);
  $('oppelo').value = String(settings.oppelo === undefined ? -1 : +settings.oppelo);
  $('cloud').checked = settings.cloud;
  if ($('overlay')) $('overlay').checked = settings.overlay;
}

function saveSettings() {
  settings.turn = state.turn;
  settings.movetime = +$('movetime').value;
  settings.elo = +$('elo').value || 0;
  settings.oppelo = +$('oppelo').value;
  settings.cloud = $('cloud').checked;
  if ($('overlay')) settings.overlay = $('overlay').checked;
  try {
    if (isExt && chrome.storage) chrome.storage.local.set(settings);
    else localStorage.setItem('chesspineapple-settings', JSON.stringify(settings));
  } catch (e) {}
}

export function sqToScreen(sq) {
  const f = sq.charCodeAt(0) - 97;
  const r = 8 - +sq[1];
  return state.flipped ? { R: 7 - r, C: 7 - f } : { R: r, C: f };
}

function drawBoard(lines) {
  const svg = $('board');
  const S = 100;
  const light = '#f0d9b5', dark = '#b58863';
  let h = '';
  for (let R = 0; R < 8; R++) {
    for (let C = 0; C < 8; C++) {
      const r = state.flipped ? 7 - R : R, f = state.flipped ? 7 - C : C;
      h += `<rect x="${C * S}" y="${R * S}" width="${S}" height="${S}" fill="${(R + C) % 2 ? dark : light}" data-r="${r}" data-f="${f}"/>`;
      if (C === 0) h += `<text pointer-events="none" x="4" y="${R * S + 20}" font-size="18" font-weight="700" fill="${(R + C) % 2 ? light : dark}">${8 - r}</text>`;
      if (R === 7) h += `<text pointer-events="none" x="${C * S + S - 16}" y="${8 * S - 6}" font-size="18" font-weight="700" fill="${(R + C) % 2 ? light : dark}">${'abcdefgh'[f]}</text>`;
    }
  }
  for (let R = 0; R < 8; R++) {
    for (let C = 0; C < 8; C++) {
      const r = state.flipped ? 7 - R : R, f = state.flipped ? 7 - C : C;
      const p = state.grid[r][f];
      if (p !== '.') h += `<image href="${assetUrl(`pieces/${PIECE_FILE[p]}.svg`)}" x="${C * S + 4}" y="${R * S + 4}" width="${S - 8}" height="${S - 8}" pointer-events="none"/>`;
      if (state.conf && state.conf[r][f] < 0.6) h += `<rect x="${C * S + 3}" y="${R * S + 3}" width="${S - 6}" height="${S - 6}" fill="none" stroke="#e53935" stroke-width="5" stroke-dasharray="10 6" pointer-events="none"/>`;
    }
  }
  const cols = ['#15781b', '#3a7bd5', '#8e44ad'];
  h += '<defs>' + cols.map((c, i) => `<marker id="ah${i}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join('') + '</defs>';
  const ls = (lines || []).slice(0, 3);
  for (let i = ls.length - 1; i >= 0; i--) {
    const u = ls[i].moves[0];
    if (!u) continue;
    const a = sqToScreen(u.slice(0, 2)), b = sqToScreen(u.slice(2, 4));
    const x1 = a.C * S + S / 2, y1 = a.R * S + S / 2;
    let x2 = b.C * S + S / 2, y2 = b.R * S + S / 2;
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const back = i === 0 ? 22 : 16;
    x2 -= ((x2 - x1) / len) * back;
    y2 -= ((y2 - y1) / len) * back;
    h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${cols[i]}" stroke-width="${i === 0 ? 16 : 10}" stroke-linecap="round" opacity="${i === 0 ? 0.85 : 0.55}" marker-end="url(#ah${i})" pointer-events="none"/>`;
  }
  svg.innerHTML = h;
  svg.classList.toggle('editing', state.editing);
}

function fmtEval(l) {
  if (l.mate !== null && l.mate !== undefined) return (l.mate > 0 ? '#' : '#-') + Math.abs(l.mate);
  const v = l.cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}

function setEvalBar(l) {
  let pct = 50, txt = '';
  if (l && l.mate !== null && l.mate !== undefined) {
    pct = l.mate > 0 ? 100 : 0;
    txt = 'M' + Math.abs(l.mate);
  } else if (l) {
    pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * l.cp)) - 1);
    txt = Math.abs(l.cp / 100).toFixed(1);
  }
  $('evalfill').style.height = pct + '%';
  $('evaltext').textContent = txt;
  $('evalbar').classList.toggle('black-better', pct < 50);
}

function badge(text, cls) {
  const b = document.createElement('span');
  b.className = 'badge ' + (cls || '');
  b.textContent = text;
  return b;
}

function diffClass(d) {
  return d >= 7.5 ? 'hard' : d >= 4.5 ? 'mid' : 'easy';
}

function showLines(fen, result, given) {
  const ol = $('lines');
  ol.innerHTML = '';
  if (!result || !result.lines.length) return;
  const elo = +settings.elo || 0;
  let rows = given;
  if (!rows && elo) {
    rows = eloChoices(fen, result, elo).slice(0, 3).map((c) => ({ line: c.line, uci: c.uci, difficulty: c.difficulty, p: c.p }));
  } else if (!rows) {
    const diffs = engineDifficulties(fen, result);
    rows = result.lines.slice(0, 3).map((l, i) => ({ line: l, uci: l.moves[0], difficulty: diffs[i] }));
  }
  rows.forEach((row, i) => {
    const l = row.line;
    const sans = uciToSan(fen, (row.pred || l.moves).slice(0, 10)).map((m) => m.san);
    if (i === 0) {
      $('bestmove').textContent = sans[0] || l.moves[0];
      $('bestlabel').textContent = elo ? `Likely move at ${elo}` : 'Best move';
      const fd = $('bestdiff');
      fd.textContent = `Difficulty to find: ${row.difficulty}/10`;
      fd.className = 'bestdiff ' + diffClass(row.difficulty);
    }
    const li = document.createElement('li');
    const ev = document.createElement('span');
    ev.className = 'ev';
    ev.textContent = fmtEval(l);
    const pv = document.createElement('span');
    pv.className = 'pv';
    let text = '';
    sans.forEach((s, k) => {
      const ply = k + (state.turn === 'b' ? 1 : 0);
      if (ply % 2 === 0) text += `${1 + ply / 2}. `;
      else if (k === 0) text += '1… ';
      text += k === 0 ? `<b>${s}</b> ` : `${s} `;
    });
    if (row.pred) text += row.done ? '' : '<span class="thinking">…</span>';
    pv.innerHTML = text;
    pv.title = row.pred ? `Likely continuation if both sides play like ${elo}` : 'Engine line (best play for both sides)';
    const meta = document.createElement('span');
    meta.className = 'meta';
    if (row.p !== undefined) meta.append(badge(`${Math.round(row.p * 100)}%`, 'pct'));
    meta.append(badge(`${row.difficulty}/10`, diffClass(row.difficulty)));
    li.append(ev, pv, meta);
    ol.append(li);
  });
  const opp = oppElo();
  const who = (e) => (e ? e : 'engine');
  $('source').textContent = `${result.source} · depth ${result.depth}` + (elo || opp ? ` · lines: you ${who(elo)} vs opponent ${who(opp)}` : '');
  setEvalBar(result.lines[0]);
  drawBoard(rows.map((r) => r.line));
  return rows;
}

function oppElo() {
  const o = settings.oppelo === undefined ? -1 : +settings.oppelo;
  return o < 0 ? +settings.elo || 0 : o;
}

async function predictLines(fen, result, rows, myElo, token) {
  const plies = 7;
  const opp = oppElo();
  for (const row of rows) {
    row.pred = [row.uci];
    row.done = false;
  }
  showLines(fen, result, rows);
  for (const row of rows) {
    let ch;
    try {
      ch = new Chess(fen);
      ch.move({ from: row.uci.slice(0, 2), to: row.uci.slice(2, 4), promotion: row.uci[4] });
    } catch (e) {
      row.done = true;
      continue;
    }
    for (let k = 1; k < plies; k++) {
      if (ch.isGameOver()) break;
      const f = ch.fen();
      const elo = k % 2 === 1 ? opp : myElo;
      const res = await engine.analyse(f, { movetime: 350, multiPv: elo ? (elo < 1200 ? 8 : 6) : 1 });
      if (token !== state.token) return;
      const pick = elo ? eloChoices(f, res, elo)[0] : res.lines[0] && { uci: res.lines[0].moves[0] };
      if (!pick) break;
      try {
        ch.move({ from: pick.uci.slice(0, 2), to: pick.uci.slice(2, 4), promotion: pick.uci[4] });
      } catch (e) {
        break;
      }
      row.pred.push(pick.uci);
      showLines(fen, result, rows);
    }
    row.done = true;
    showLines(fen, result, rows);
  }
}

let analyseTimer = null;

export function refresh() {
  const fen = buildFen(state.grid, state.turn);
  $('fen').textContent = fen;
  $('lichess').href = `https://lichess.org/analysis/standard/${fen.replace(/ /g, '_')}`;
  $('turn-w').classList.toggle('on', state.turn === 'w');
  $('turn-b').classList.toggle('on', state.turn === 'b');
  drawBoard(null);
  setEvalBar(null);
  $('lines').innerHTML = '';
  $('source').textContent = '';
  state.token++;
  const issues = problems(state.grid, state.turn);
  const warn = $('warn');
  if (issues.length) {
    warn.hidden = false;
    warn.innerHTML = `This position can't be analyzed: ${issues.join(', ')}. Click <b>Edit</b> to fix the squares${issues.some((s) => /check/.test(s)) ? ' or switch the side to move' : ''}.`;
    $('bestmove').textContent = '–';
    if (hooks.onClear) hooks.onClear();
    return;
  }
  warn.hidden = true;
  const over = isGameOver(fen);
  if (over) {
    $('bestmove').textContent = over;
    if (hooks.onClear) hooks.onClear();
    return;
  }
  $('bestmove').textContent = '…';
  $('bestdiff').textContent = '';
  clearTimeout(analyseTimer);
  analyseTimer = setTimeout(() => analyse(fen), state.editing ? 400 : 0);
}

async function analyse(fen) {
  const token = ++state.token;
  const elo = +settings.elo || 0;
  let shown = null;
  const show = (r) => {
    if (token !== state.token) return;
    shown = r;
    showLines(fen, r);
  };
  if (elo) {
    $('bestlabel').textContent = `Likely move at ${elo}`;
    $('bestmove').textContent = '…';
    $('bestdiff').textContent = '';
    const final = await engine.analyse(fen, { movetime: settings.movetime, multiPv: elo < 1200 ? 8 : 6 });
    if (token !== state.token || !final.lines.length) return;
    shown = final;
    const rows = showLines(fen, final);
    if (rows[0] && hooks.onBest) hooks.onBest(rows[0].line.moves[0]);
    await predictLines(fen, final, rows, elo, token);
    return;
  }
  const cloud = settings.cloud ? cloudEval(fen, 3) : Promise.resolve(null);
  const local = engine.analyse(fen, {
    movetime: settings.movetime,
    multiPv: 3,
    onUpdate: (r) => {
      if (!shown || shown.source !== 'Lichess cloud' || r.depth > shown.depth) show(r);
    },
  });
  const c = await cloud;
  if (c && token === state.token && (!shown || c.depth >= shown.depth)) show(c);
  const final = await local;
  if (token !== state.token) return;
  if ((!shown || shown.source !== 'Lichess cloud' || final.depth > shown.depth) && final.lines.length) show(final);
  if (shown && shown.lines[0] && hooks.onBest) hooks.onBest(shown.lines[0].moves[0]);
  if (oppElo() && shown && shown.lines.length) {
    const rows = showLines(fen, shown);
    await predictLines(fen, shown, rows, 0, token);
  }
}

export function showResult(res, opts = {}) {
  state.flipped = res.flipped;
  if (!opts.keepUserFlip) state.userFlipped = false;
  state.grid = res.grid;
  state.conf = res.conf;
  state.turn = settings.turn;
  void opts;
  state.editing = false;
  $('edit').classList.remove('on');
  $('palette').hidden = true;
  $('result').hidden = false;
  if (res.avgConf < 0.55) status('Found something board-like, but the pieces are hard to read. Check the position, or select just the board.', true);
  else if (res.shaky) status(`Board found. ${res.shaky} square${res.shaky > 1 ? 's look' : ' looks'} uncertain (outlined in red), so check them.`);
  else status('Board found.');
  refresh();
}

function buildPalette() {
  const pal = $('palette');
  pal.innerHTML = '';
  for (const p of ['K', 'Q', 'R', 'B', 'N', 'P', '.', 'k', 'q', 'r', 'b', 'n', 'p']) {
    const b = document.createElement('button');
    b.dataset.p = p;
    if (p === '.') {
      b.className = 'clear';
      b.textContent = 'Empty';
      b.style.gridRow = 'span 2';
      b.style.aspectRatio = 'auto';
    } else b.innerHTML = `<img src="${assetUrl(`pieces/${PIECE_FILE[p]}.svg`)}" alt="${p}">`;
    b.addEventListener('click', () => {
      state.selPiece = p;
      pal.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.p === p));
    });
    pal.append(b);
  }
  pal.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.p === state.selPiece));
}

export function initUI(opts = {}) {
  Object.assign(hooks, opts);
  loadSettings();
  buildPalette();
  const setTurn = (t) => {
    state.turn = t;
    saveSettings();
    if (state.grid) refresh();
  };
  $('turn-w').addEventListener('click', () => setTurn('w'));
  $('turn-b').addEventListener('click', () => setTurn('b'));
  $('flip').addEventListener('click', () => {
    state.flipped = !state.flipped;
    state.userFlipped = true;
    state.grid = state.grid.slice().reverse().map((row) => row.slice().reverse());
    if (state.conf) state.conf = state.conf.slice().reverse().map((row) => row.slice().reverse());
    refresh();
  });
  $('edit').addEventListener('click', () => {
    state.editing = !state.editing;
    $('edit').classList.toggle('on', state.editing);
    $('palette').hidden = !state.editing;
    drawBoard(null);
  });
  $('board').addEventListener('click', (e) => {
    if (!state.editing) return;
    const t = e.target.closest('rect[data-r]');
    if (!t) return;
    const r = +t.dataset.r, f = +t.dataset.f;
    state.grid[r][f] = state.grid[r][f] === state.selPiece ? '.' : state.selPiece;
    if (state.conf) state.conf[r][f] = 1;
    refresh();
  });
  $('copyfen').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('fen').textContent);
      $('copyfen').textContent = 'Copied!';
    } catch (e) {
      $('copyfen').textContent = 'Copy failed';
    }
    setTimeout(() => ($('copyfen').textContent = 'Copy FEN'), 1200);
  });
  ['movetime', 'cloud', 'overlay', 'elo', 'oppelo'].forEach((id) => $(id) && $(id).addEventListener('change', () => {
    saveSettings();
    if (id === 'overlay' && !settings.overlay && hooks.onClear) hooks.onClear();
    if (state.grid) refresh();
  }));
  const threads = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1));
  $('engineinfo').textContent = self.crossOriginIsolated
    ? `Engine: Stockfish 19 lite, multi-threaded (${threads} threads).`
    : 'Engine: Stockfish 19 lite, single-threaded.';
  engine.start().catch(() => {});
}
