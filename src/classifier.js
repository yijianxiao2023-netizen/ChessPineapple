import { assetUrl } from './assets.js';

export const CLASSES = ['.', 'P', 'N', 'B', 'R', 'Q', 'K', 'p', 'n', 'b', 'r', 'q', 'k'];
export const TILE = 32;

let modelPromise = null;

export function loadModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const meta = await (await fetch(assetUrl('model/meta.json'))).json();
      const buf = await (await fetch(assetUrl('model/weights.bin'))).arrayBuffer();
      const all = new Float32Array(buf);
      const layers = meta.layers.map((l) => {
        const out = { ...l };
        if (l.w) out.W = all.subarray(l.w[0], l.w[0] + l.w[1]);
        if (l.b) out.B = all.subarray(l.b[0], l.b[0] + l.b[1]);
        return out;
      });
      return { meta, layers };
    })();
  }
  return modelPromise;
}

function conv3(inp, C, H, W, Wt, B, O) {
  const out = new Float32Array(O * H * W);
  const HW = H * W;
  for (let o = 0; o < O; o++) {
    const ob = o * HW;
    out.fill(B[o], ob, ob + HW);
    for (let c = 0; c < C; c++) {
      const ib = c * HW;
      const wb = (o * C + c) * 9;
      for (let ky = 0; ky < 3; ky++) {
        for (let kx = 0; kx < 3; kx++) {
          const w = Wt[wb + ky * 3 + kx];
          if (w === 0) continue;
          const dy = ky - 1, dx = kx - 1;
          const y0 = Math.max(0, -dy), y1 = Math.min(H, H - dy);
          const x0 = Math.max(0, -dx), x1 = Math.min(W, W - dx);
          for (let y = y0; y < y1; y++) {
            const orow = ob + y * W;
            const irow = ib + (y + dy) * W + dx;
            for (let x = x0; x < x1; x++) out[orow + x] += w * inp[irow + x];
          }
        }
      }
    }
  }
  for (let i = 0; i < out.length; i++) if (out[i] < 0) out[i] = 0;
  return out;
}

function pool2(inp, C, H, W) {
  const h = H >> 1, w = W >> 1;
  const out = new Float32Array(C * h * w);
  for (let c = 0; c < C; c++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = c * H * W + 2 * y * W + 2 * x;
        out[c * h * w + y * w + x] = Math.max(inp[i], inp[i + 1], inp[i + W], inp[i + W + 1]);
      }
    }
  }
  return out;
}

function dense(inp, Wt, B, I, O, relu) {
  const out = new Float32Array(O);
  for (let o = 0; o < O; o++) {
    let s = B[o];
    const base = o * I;
    for (let i = 0; i < I; i++) s += Wt[base + i] * inp[i];
    out[o] = relu && s < 0 ? 0 : s;
  }
  return out;
}

function softmax(v) {
  let m = -Infinity;
  for (const x of v) m = Math.max(m, x);
  const e = Array.from(v, (x) => Math.exp(x - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}

export function classifyTile(model, rgba, stride, ox, oy) {
  let C = 3, H = TILE, W = TILE;
  let x = new Float32Array(3 * H * W);
  for (let y = 0; y < H; y++) {
    for (let xx = 0; xx < W; xx++) {
      const p = ((oy + y) * stride + ox + xx) * 4;
      x[y * W + xx] = rgba[p] / 255 - 0.5;
      x[H * W + y * W + xx] = rgba[p + 1] / 255 - 0.5;
      x[2 * H * W + y * W + xx] = rgba[p + 2] / 255 - 0.5;
    }
  }
  for (const l of model.layers) {
    if (l.type === 'conv') {
      x = conv3(x, C, H, W, l.W, l.B, l.out);
      C = l.out;
    } else if (l.type === 'pool') {
      x = pool2(x, C, H, W);
      H >>= 1;
      W >>= 1;
    } else if (l.type === 'dense') {
      x = dense(x, l.W, l.B, l.in, l.out, !!l.relu);
    }
  }
  return softmax(x);
}

export async function classifyBoard(canvas) {
  const model = await loadModel();
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, TILE * 8, TILE * 8);
  const probs = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) probs.push(classifyTile(model, data, TILE * 8, f * TILE, r * TILE));
  }
  return probs;
}
