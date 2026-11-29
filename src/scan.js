import { findBoards } from './detect.js';
import { classifyBoard, loadModel, TILE } from './classifier.js';
import { labelsFromProbs, toGrid, orientation } from './position.js';

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function analysisData(img, region) {
  const rx = region ? region.x : 0, ry = region ? region.y : 0;
  const rw = region ? region.w : img.width, rh = region ? region.h : img.height;
  const a = Math.min(1, 1400 / Math.max(rw, rh));
  const c = makeCanvas(Math.max(1, Math.round(rw * a)), Math.max(1, Math.round(rh * a)));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, rx, ry, rw, rh, 0, 0, c.width, c.height);
  return { data: ctx.getImageData(0, 0, c.width, c.height), a, rx, ry };
}

function cropBoard(img, b) {
  const c = makeCanvas(TILE * 8, TILE * 8);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height);
  return c;
}

function iou(a, b) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const i = x * y;
  return i / (a.w * a.h + b.w * b.h - i);
}

function pickBoard(found, hints, img) {
  const area = (b) => b.w * b.h;
  const cx = img.width / 2, cy = img.height / 2;
  const centerDist = (b) => Math.hypot(b.x + b.w / 2 - cx, b.y + b.h / 2 - cy) / Math.hypot(cx, cy);
  if (found.length) {
    found.sort((p, q) => q.score * area(q) * (1.2 - centerDist(q)) - p.score * area(p) * (1.2 - centerDist(p)));
    const b = found[0];
    const dom = hints.find((d) => d.hint && iou(d, b) > 0.7);
    return { ...b, hint: dom ? dom.hint : null, via: 'grid' };
  }
  const hinted = hints.filter((d) => d.hint).sort((p, q) => area(q) - area(p));
  if (hinted.length) return { ...hinted[0], via: 'page' };
  return null;
}

export async function scanImage(img, { region = null, hints = [], fallbackToRegion = true } = {}) {
  await loadModel();
  const ad = analysisData(img, region);
  let found = findBoards(ad.data).map((b) => ({ x: b.x / ad.a + ad.rx, y: b.y / ad.a + ad.ry, w: b.w / ad.a, h: b.h / ad.a, score: b.score }));
  if (region) found = found.filter((b) => b.w * b.h > 0.15 * region.w * region.h);
  let board = pickBoard(found, region ? [] : hints, img);
  if (!board && region && fallbackToRegion) {
    const s = Math.min(region.w, region.h);
    board = { x: region.x + (region.w - s) / 2, y: region.y + (region.h - s) / 2, w: s, h: s, via: 'selection' };
  }
  if (!board) return null;
  const probs = await classifyBoard(cropBoard(img, board));
  const res = labelsFromProbs(probs);
  const labels = res.map((r) => r.label);
  const guess = orientation(labels);
  const flipped = board.hint ? board.hint === 'black' : guess.flipped;
  const flipSure = !!board.hint || guess.sure;
  return {
    board,
    flipped,
    flipSure,
    grid: toGrid(labels, flipped),
    conf: toGrid(res.map((r) => r.conf), flipped),
    shaky: res.filter((r) => r.conf < 0.6).length,
    avgConf: res.reduce((a, r) => a + r.conf, 0) / 64,
  };
}
