import { assetUrl } from './assets.js';

export async function cloudEval(fen, multiPv = 3, signal) {
  const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
  try {
    const res = await fetch(url, { signal, credentials: 'omit' });
    if (!res.ok) return null;
    const j = await res.json();
    if (!j.pvs || !j.pvs.length) return null;
    return {
      source: 'Lichess cloud',
      depth: j.depth,
      lines: j.pvs.map((p) => ({
        moves: p.moves.split(' '),
        cp: p.cp !== undefined ? p.cp : null,
        mate: p.mate !== undefined ? p.mate : null,
      })),
    };
  } catch (e) {
    return null;
  }
}

export class Engine {
  constructor() {
    this.worker = null;
    this.ready = null;
    this.threads = 1;
    this.listener = null;
  }

  start() {
    if (this.ready) return this.ready;
    const multi = self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
    const file = multi ? 'engine/stockfish-19-lite.js' : 'engine/stockfish-19-lite-single.js';
    this.threads = multi ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    this.worker = new Worker(assetUrl(file));
    this.worker.onmessage = (e) => this.listener && this.listener(String(e.data));
    this.ready = new Promise((resolve) => {
      this.listener = (line) => {
        if (line === 'uciok') {
          this.send(`setoption name Threads value ${this.threads}`);
          this.send('setoption name Hash value 64');
          this.send('isready');
        } else if (line === 'readyok') {
          this.listener = null;
          resolve();
        }
      };
      this.send('uci');
    });
    return this.ready;
  }

  send(cmd) {
    this.worker.postMessage(cmd);
  }

  async stop() {
    if (!this.worker || !this.busy) return;
    await new Promise((resolve) => {
      const prev = this.listener;
      this.listener = (line) => {
        if (line.startsWith('bestmove')) {
          this.listener = prev;
          resolve();
        }
      };
      this.send('stop');
    });
    this.busy = false;
  }

  async analyse(fen, { movetime = 1500, multiPv = 3, onUpdate } = {}) {
    const my = (this.gen = (this.gen || 0) + 1);
    await this.start();
    await this.stop();
    if (my !== this.gen) return { source: 'Stockfish 19', depth: 0, lines: [] };
    this.send('ucinewgame');
    this.send(`setoption name MultiPV value ${multiPv}`);
    this.send(`position fen ${fen}`);
    const turn = fen.split(' ')[1];
    const lines = [];
    let depth = 0;
    this.busy = true;
    return new Promise((resolve) => {
      this.listener = (line) => {
        if (line.startsWith('info') && line.includes(' pv ')) {
          const m = line.match(/ depth (\d+).* multipv (\d+).* score (cp|mate) (-?\d+).* pv (.+)$/);
          if (!m) return;
          const d = +m[1], k = +m[2] - 1;
          let v = +m[4];
          if (turn === 'b') v = -v;
          lines[k] = { moves: m[5].trim().split(' '), cp: m[3] === 'cp' ? v : null, mate: m[3] === 'mate' ? v : null, depth: d };
          if (k === 0) depth = d;
          if (onUpdate) onUpdate({ source: 'Stockfish 19', depth, lines: lines.filter(Boolean) });
        } else if (line.startsWith('bestmove')) {
          this.busy = false;
          this.listener = null;
          resolve({ source: 'Stockfish 19', depth, lines: lines.filter(Boolean), bestmove: line.split(' ')[1] });
        }
      };
      this.send(`go movetime ${movetime}`);
    });
  }
}
