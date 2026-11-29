import { assetUrl } from './assets.js';

export async function cloudEval(fen, multiPv = 3, signal) {
  const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
  try {
    const res = await fetch(url, { signal: signal || AbortSignal.timeout(3000), credentials: 'omit' });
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
    this.busy = false;
    this.gen = 0;
  }

  start() {
    if (this.ready) return this.ready;
    const multi = self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
    const file = multi ? 'engine/stockfish-19-lite.js' : 'engine/stockfish-19-lite-single.js';
    this.threads = multi ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    const worker = new Worker(assetUrl(file));
    this.worker = worker;
    worker.onmessage = (e) => this.worker === worker && this.listener && this.listener(String(e.data));
    worker.onerror = () => {
      if (this.worker === worker) this.restart();
    };
    this.ready = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('engine did not start')), 20000);
      this.listener = (line) => {
        if (line === 'uciok') {
          this.send(`setoption name Threads value ${this.threads}`);
          this.send('setoption name Hash value 32');
          this.send('isready');
        } else if (line === 'readyok') {
          clearTimeout(t);
          this.listener = null;
          resolve();
        }
      };
      this.send('uci');
    });
    this.ready.catch(() => this.restart());
    return this.ready;
  }

  restart() {
    try {
      if (this.worker) this.worker.terminate();
    } catch (e) {}
    this.worker = null;
    this.ready = null;
    this.listener = null;
    this.busy = false;
  }

  send(cmd) {
    if (this.worker) this.worker.postMessage(cmd);
  }

  async stop() {
    if (!this.worker || !this.busy) return;
    const ok = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), 2500);
      this.listener = (line) => {
        if (line.startsWith('bestmove')) {
          clearTimeout(t);
          resolve(true);
        }
      };
      this.send('stop');
    });
    this.busy = false;
    this.listener = null;
    if (!ok) this.restart();
  }

  async analyse(fen, { movetime = 1500, multiPv = 3, onUpdate } = {}) {
    const my = ++this.gen;
    const empty = { source: 'Stockfish 19', depth: 0, lines: [] };
    try {
      await this.start();
    } catch (e) {
      if (my !== this.gen) return empty;
      await this.start();
    }
    await this.stop();
    if (my !== this.gen) return empty;
    if (!this.worker) await this.start();
    if (my !== this.gen) return empty;
    this.send('ucinewgame');
    this.send(`setoption name MultiPV value ${multiPv}`);
    this.send(`position fen ${fen}`);
    const turn = fen.split(' ')[1];
    const lines = [];
    const firstSeen = {};
    let depth = 0;
    this.busy = true;
    return new Promise((resolve) => {
      const watchdog = setTimeout(() => {
        if (my !== this.gen) return;
        this.restart();
        resolve({ source: 'Stockfish 19', depth, lines: lines.filter(Boolean), firstSeen });
      }, movetime + 5000);
      this.listener = (line) => {
        if (line.startsWith('info') && line.includes(' pv ')) {
          const m = line.match(/ depth (\d+).* multipv (\d+).* score (cp|mate) (-?\d+).* pv (.+)$/);
          if (!m) return;
          const d = +m[1], k = +m[2] - 1;
          let v = +m[4];
          if (turn === 'b') v = -v;
          lines[k] = { moves: m[5].trim().split(' '), cp: m[3] === 'cp' ? v : null, mate: m[3] === 'mate' ? v : null, depth: d };
          if (k === 0) depth = d;
          const mv = lines[k].moves[0];
          if (firstSeen[mv] === undefined) firstSeen[mv] = d;
          if (onUpdate) onUpdate({ source: 'Stockfish 19', depth, lines: lines.filter(Boolean), firstSeen });
        } else if (line.startsWith('bestmove')) {
          clearTimeout(watchdog);
          this.busy = false;
          this.listener = null;
          resolve({ source: 'Stockfish 19', depth, lines: lines.filter(Boolean), firstSeen, bestmove: line.split(' ')[1] });
        }
      };
      this.send(`go movetime ${movetime}`);
    });
  }
}
