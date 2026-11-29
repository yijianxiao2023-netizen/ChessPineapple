const EDGE_T = 36;
const GAP = 10;

function edgeMaps(data, W, H) {
  const dv = new Float32Array(W * H);
  const dh = new Float32Array(W * H);
  const diff = (a, b) => Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = (y * W + x) * 4;
      dv[y * W + x] = diff(p - 4, p + 4);
      dh[y * W + x] = diff(p - W * 4, p + W * 4);
    }
  }
  const R = 3, n = 2 * R + 1, T = EDGE_T * n;
  const v = new Uint8Array(W * H);
  const h = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = 0; y < Math.min(H, n); y++) acc += dv[y * W + x];
    for (let y = R; y < H - R; y++) {
      if (acc > T) v[y * W + x] = 1;
      if (y + R + 1 < H) acc += dv[(y + R + 1) * W + x] - dv[(y - R) * W + x];
    }
  }
  for (let y = 0; y < H; y++) {
    let acc = 0;
    const row = y * W;
    for (let x = 0; x < Math.min(W, n); x++) acc += dh[row + x];
    for (let x = R; x < W - R; x++) {
      if (acc > T) h[row + x] = 1;
      if (x + R + 1 < W) acc += dh[row + x + R + 1] - dh[row + x - R];
    }
  }
  return { v, h };
}

function runs(map, W, H, vertical, minLen) {
  const out = [];
  const A = vertical ? W : H;
  const L = vertical ? H : W;
  for (let a = 0; a < A; a++) {
    let start = -1, last = -1;
    for (let t = 0; t <= L; t++) {
      const on = t < L && (vertical ? map[t * W + a] : map[a * W + t]);
      if (on) {
        if (start < 0) start = t;
        last = t;
      } else if (start >= 0 && (t - last > GAP || t === L)) {
        if (last - start + 1 >= minLen) out.push({ a, s: start, e: last });
        start = -1;
      }
    }
  }
  return out;
}

function lines(rs) {
  const byA = new Map();
  for (const r of rs) {
    if (!byA.has(r.a)) byA.set(r.a, []);
    byA.get(r.a).push(r);
  }
  const seen = new Set();
  const cands = [];
  for (const r of rs.slice().sort((p, q) => q.e - q.s - (p.e - p.s))) {
    const key = `${r.s >> 2},${r.e >> 2}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cands.push({ s: r.s, e: r.e });
    if (cands.length >= 600) break;
  }
  const groups = [];
  for (const c of cands) {
    const len = c.e - c.s;
    const as = [];
    for (const [a, list] of byA) {
      let cov = 0;
      for (const r of list) cov += Math.max(0, Math.min(r.e, c.e) - Math.max(r.s, c.s));
      if (cov >= len * 0.93) as.push(a);
    }
    if (as.length < 3) continue;
    as.sort((x, y) => x - y);
    const merged = [];
    let cur = [as[0]];
    for (let i = 1; i < as.length; i++) {
      if (as[i] - cur[cur.length - 1] <= 2) cur.push(as[i]);
      else {
        merged.push(cur);
        cur = [as[i]];
      }
    }
    merged.push(cur);
    const pos = merged.filter((m) => m.length <= 6).map((m) => m.reduce((x, y) => x + y, 0) / m.length);
    if (pos.length >= 3) groups.push({ s: c.s, e: c.e, pos });
  }
  return groups;
}

function align(pos, start, size) {
  const s = size / 8;
  const res = [];
  for (const p of pos) {
    const k = Math.round((p - start) / s);
    if (k < 1 || k > 7) continue;
    const d = p - (start + k * s);
    if (Math.abs(d) < s * 0.3) res.push(d);
  }
  if (res.length < 3) return start;
  res.sort((a, b) => a - b);
  return start + res[res.length >> 1];
}

function gridHits(pos, start, size) {
  const s = size / 8;
  const tol = Math.max(2.5, s * 0.08);
  let hits = 0;
  for (let k = 1; k < 8; k++) {
    const t = start + k * s;
    if (pos.some((p) => Math.abs(p - t) <= tol)) hits++;
  }
  return hits;
}

function spacing(g) {
  const len = g.e - g.s + 1;
  const guess = len / 8;
  const ds = [];
  for (let i = 1; i < g.pos.length; i++) {
    const d = g.pos[i] - g.pos[i - 1];
    for (let m = 1; m <= 3; m++) {
      const q = d / m;
      if (q > guess * 0.8 && q < guess * 1.2) {
        ds.push(q);
        break;
      }
    }
  }
  if (ds.length < 3) return null;
  ds.sort((a, b) => a - b);
  return ds[ds.length >> 1];
}

function fitScore(pos, x0, s) {
  const tol = Math.max(2.5, s * 0.08);
  const has = (t) => pos.some((p) => Math.abs(p - t) <= tol);
  let sc = 0;
  for (let k = 1; k < 8; k++) if (has(x0 + k * s)) sc += 1;
  if (has(x0)) sc += 0.5;
  if (has(x0 + 8 * s)) sc += 0.5;
  if (has(x0 - s)) sc -= 1;
  if (has(x0 + 9 * s)) sc -= 1;
  return sc;
}

function fitStart(pos, s, near) {
  let best = null;
  for (const p of pos) {
    for (let k = 0; k <= 8; k++) {
      const x0 = p - k * s;
      if (Math.abs(x0 - near) > s * 2.5) continue;
      const sc = fitScore(pos, x0, s) - Math.abs(x0 - near) / (s * 10);
      if (!best || sc > best.sc) best = { x0, sc };
    }
  }
  if (!best) return null;
  const x0 = align(pos, best.x0, 8 * s);
  return { x0, hits: gridHits(pos, x0, 8 * s) };
}

export function findBoards(imageData) {
  const { data, width: W, height: H } = imageData;
  const minLen = Math.max(60, Math.min(W, H) * 0.1);
  const { v, h } = edgeMaps(data, W, H);
  const vl = lines(runs(v, W, H, true, minLen));
  const hl = lines(runs(h, W, H, false, minLen));
  for (const g of vl) g.sp = spacing(g);
  for (const g of hl) g.sp = spacing(g);
  const found = [];
  for (const a of vl) {
    if (!a.sp) continue;
    for (const b of hl) {
      if (!b.sp || Math.abs(a.sp - b.sp) > a.sp * 0.05) continue;
      const s = (a.sp + b.sp) / 2;
      if (Math.abs(b.e - b.s - 8 * s) > s * 1.2 || Math.abs(a.e - a.s - 8 * s) > s * 1.2) continue;
      const fx = fitStart(a.pos, s, b.s);
      const fy = fitStart(b.pos, s, a.s);
      if (!fx || !fy || fx.hits < 3 || fy.hits < 3 || fx.hits + fy.hits < 8) continue;
      found.push({ x: fx.x0, y: fy.x0, w: 8 * s, h: 8 * s, score: fx.hits + fy.hits });
    }
  }
  for (const a of vl) {
    if (!a.sp) continue;
    const s = a.sp;
    if (found.some((f) => Math.abs(f.y - a.s) < s && Math.abs(f.w - 8 * s) < s)) continue;
    const near = a.pos[0] - s;
    let best = null;
    for (const p of a.pos) {
      for (let k = 1; k < 8; k++) {
        const x0 = p - k * s;
        if (x0 < -2 || x0 + 8 * s > W + 2) continue;
        const hits = gridHits(a.pos, x0, 8 * s);
        if (!best || hits > best.hits) best = { x0, hits };
      }
    }
    void near;
    if (best && best.hits >= 6) found.push({ x: align(a.pos, best.x0, 8 * s), y: a.s, w: 8 * s, h: 8 * s, score: best.hits });
  }
  const out = [];
  found.sort((p, q) => q.score - p.score || q.w - p.w);
  for (const f of found) {
    if (out.some((o) => overlap(o, f) > 0.5)) continue;
    out.push(refine(data, W, H, f));
  }
  return out;
}

function overlap(a, b) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (x * y) / Math.min(a.w * a.h, b.w * b.h);
}

function cellColor(data, W, H, x, y, s) {
  const pts = [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88], [0.5, 0.08], [0.08, 0.5]];
  const cols = [];
  for (const [u, v] of pts) {
    const px = Math.round(x + u * s), py = Math.round(y + v * s);
    if (px < 0 || py < 0 || px >= W || py >= H) return null;
    const p = (py * W + px) * 4;
    cols.push([data[p], data[p + 1], data[p + 2]]);
  }
  return [0, 1, 2].map((i) => cols.map((c) => c[i]).sort((a, b) => a - b)[cols.length >> 1]);
}

function checker(data, W, H, x0, y0, s) {
  const g = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const col = cellColor(data, W, H, x0 + c * s, y0 + r * s, s);
      if (!col) return -1;
      g.push(col);
    }
  }
  const d = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  let alt = [], same = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (c < 7) alt.push(d(g[r * 8 + c], g[r * 8 + c + 1]));
      if (r < 7) alt.push(d(g[r * 8 + c], g[(r + 1) * 8 + c]));
      if (r < 7 && c < 7) same.push(d(g[r * 8 + c], g[(r + 1) * 8 + c + 1]));
    }
  }
  alt.sort((a, b) => a - b);
  same.sort((a, b) => a - b);
  const q = (arr, t) => arr[Math.floor(arr.length * t)];
  return q(alt, 0.15) - q(same, 0.85);
}

function refine(data, W, H, f) {
  {
    const s = (f.w + f.h) / 16;
    let best = null;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const sc = checker(data, W, H, f.x + i * s, f.y + j * s, s) - (i || j ? 4 : 0);
        if (sc > -1 && (!best || sc > best.sc)) best = { sc, i, j };
      }
    }
    if (best) f = { ...f, x: f.x + best.i * s, y: f.y + best.j * s };
  }
  const energy = (x0, y0, sz) => {
    let e = 0;
    const s = sz / 8;
    for (let k = 1; k < 8; k++) {
      const gx = Math.round(x0 + k * s), gy = Math.round(y0 + k * s);
      for (let t = 0; t < 8; t++) {
        const yy = Math.round(y0 + (t + 0.5) * s), xx = Math.round(x0 + (t + 0.5) * s);
        if (gx > 0 && gx < W - 1 && yy >= 0 && yy < H) {
          const p = (yy * W + gx) * 4;
          e += Math.abs(data[p - 4] - data[p + 4]) + Math.abs(data[p - 3] - data[p + 5]) + Math.abs(data[p - 2] - data[p + 6]);
        }
        if (gy > 0 && gy < H - 1 && xx >= 0 && xx < W) {
          const p = (gy * W + xx) * 4;
          e += Math.abs(data[p - W * 4] - data[p + W * 4]) + Math.abs(data[p - W * 4 + 1] - data[p + W * 4 + 1]) + Math.abs(data[p - W * 4 + 2] - data[p + W * 4 + 2]);
        }
      }
    }
    return e;
  };
  const sz0 = (f.w + f.h) / 2;
  let best = { x: f.x, y: f.y, s: sz0, e: energy(f.x, f.y, sz0) };
  const d = Math.max(2, Math.round(sz0 * 0.015));
  for (let ds = -d; ds <= d; ds++) {
    for (let dx = -d; dx <= d; dx++) {
      for (let dy = -d; dy <= d; dy++) {
        const e = energy(f.x + dx, f.y + dy, sz0 + ds);
        if (e > best.e) best = { x: f.x + dx, y: f.y + dy, s: sz0 + ds, e };
      }
    }
  }
  return { x: best.x, y: best.y, w: best.s, h: best.s, score: f.score };
}
