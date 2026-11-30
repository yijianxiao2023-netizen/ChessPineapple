import { scanImage } from './src/scan.js';
import { loadModel } from './src/classifier.js';
import { placement } from './src/position.js';
import { initUI, showResult, status, state } from './src/ui.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const ctx = view.getContext('2d');
let current = null;
let stream = null;
let scanToken = 0;
let scanning = false;
let lastBoard = null;
let lastRegion = null;

function showImage(img) {
  current = img;
  view.width = img.width;
  view.height = img.height;
  ctx.drawImage(img, 0, 0);
  $('dropzone').hidden = true;
  $('imgwrap').hidden = false;
  $('selhint').hidden = false;
  $('boardbox').hidden = true;
  $('selbox').hidden = true;
}

function placeBox(el, r) {
  const k = view.clientWidth / view.width;
  Object.assign(el.style, { left: r.x * k + 'px', top: r.y * k + 'px', width: r.w * k + 'px', height: r.h * k + 'px' });
  el.hidden = false;
}

function rotate(grid) {
  return grid.slice().reverse().map((row) => row.slice().reverse());
}

async function run(region = null, { auto = false } = {}) {
  if (!current) return;
  const token = ++scanToken;
  scanning = true;
  if (!auto) status('Scanning…');
  try {
    let res = null;
    if (auto && !region && lastBoard) {
      const m = lastBoard.w * 0.08;
      const near = { x: Math.max(0, lastBoard.x - m), y: Math.max(0, lastBoard.y - m), w: 0, h: 0 };
      near.w = Math.min(current.width, lastBoard.x + lastBoard.w + m) - near.x;
      near.h = Math.min(current.height, lastBoard.y + lastBoard.h + m) - near.y;
      res = await scanImage(current, { region: near, fallbackToRegion: false });
      if (res && Math.abs(res.board.w - lastBoard.w) > lastBoard.w * 0.05) res = null;
    }
    if (!res) res = await scanImage(current, { region });
    if (token !== scanToken) return;
    if (!res) {
      if (!auto) {
        $('boardbox').hidden = true;
        status('No chessboard found. Drag a box around the board on the picture to help.', true);
      }
      lastBoard = null;
      return;
    }
    $('selbox').hidden = true;
    placeBox($('boardbox'), res.board);
    lastBoard = res.board;
    $('empty').hidden = true;
    if (auto && state.grid) {
      const keep = state.userFlipped || !res.flipSure;
      if (keep && res.flipped !== state.flipped) {
        res.grid = rotate(res.grid);
        res.conf = rotate(res.conf);
        res.flipped = state.flipped;
      }
      if (placement(res.grid) === placement(state.grid) && res.flipped === state.flipped) return;
      showResult(res, { keepUserFlip: keep });
      if (!res.shaky) status('Position changed. Watching for the next move…');
    } else {
      showResult(res);
    }
  } catch (e) {
    console.error(e);
    if (!auto) status(`Scan failed: ${e.message || e}`, true);
  } finally {
    if (token === scanToken) scanning = false;
  }
}

async function loadBlob(blob) {
  try {
    const img = await createImageBitmap(blob);
    lastBoard = null;
    lastRegion = null;
    showImage(img);
    run();
  } catch (e) {
    status('That file isn\'t an image this browser can read.', true);
  }
}

document.addEventListener('paste', (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
  if (item) {
    e.preventDefault();
    loadBlob(item.getAsFile());
  }
});

$('file').addEventListener('change', () => {
  const f = $('file').files[0];
  if (f) loadBlob(f);
  $('file').value = '';
});

const stage = $('stage');
['dragenter', 'dragover'].forEach((t) => stage.addEventListener(t, (e) => {
  e.preventDefault();
  $('dropzone').classList.add('over');
}));
['dragleave', 'drop'].forEach((t) => stage.addEventListener(t, () => $('dropzone').classList.remove('over')));
stage.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
  if (f) loadBlob(f);
});

async function grabFrame(auto = false) {
  const v = $('video');
  if (!stream || !v.videoWidth) return;
  const bmp = await createImageBitmap(v);
  const box = !$('boardbox').hidden;
  showImage(bmp);
  if (auto && box && lastBoard) placeBox($('boardbox'), lastBoard);
  await run(lastRegion, { auto });
}

const watch = { timer: null, sig: null, changed: false, stableTicks: 0 };
const SIG = 96;
const sigCanvas = new OffscreenCanvas(SIG, SIG);
const sigCtx = sigCanvas.getContext('2d', { willReadFrequently: true });

function signature() {
  const v = $('video');
  if (!v.videoWidth) return null;
  const r = lastBoard || { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight };
  sigCtx.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, SIG, SIG);
  const d = sigCtx.getImageData(0, 0, SIG, SIG).data;
  const g = new Uint8Array(SIG * SIG);
  for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  return g;
}

function diff(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 16) n++;
  return n / a.length;
}

function tick() {
  if (!stream || !$('auto').checked || scanning || state.editing) return;
  const sig = signature();
  if (!sig) return;
  if (!watch.sig) {
    watch.sig = sig;
    return;
  }
  const d = diff(sig, watch.sig);
  watch.sig = sig;
  if (d > 0.003) {
    watch.changed = true;
    watch.stableTicks = 0;
  } else if (watch.changed && ++watch.stableTicks >= 1) {
    watch.changed = false;
    watch.stableTicks = 0;
    grabFrame(true).then(() => (watch.sig = signature()));
  } else if (!lastBoard && !watch.changed && ++watch.stableTicks >= 8) {
    watch.stableTicks = 0;
    grabFrame(true);
  }
}

const timerWorker = new Worker(URL.createObjectURL(new Blob(['let t;onmessage=e=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),e.data)}'], { type: 'text/javascript' })));
timerWorker.onmessage = tick;

function startWatching() {
  watch.sig = null;
  watch.changed = false;
  timerWorker.postMessage(200);
}

function stopWatching() {
  timerWorker.postMessage(0);
}

$('capture').addEventListener('click', async () => {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    status('Screen sharing isn\'t supported in this browser. Paste or upload a screenshot instead.', true);
    return;
  }
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 } }, audio: false });
  } catch (e) {
    status('Screen sharing was cancelled.');
    return;
  }
  const v = $('video');
  v.srcObject = stream;
  await v.play();
  await new Promise((r) => setTimeout(r, 300));
  $('grab').hidden = false;
  $('stop').hidden = false;
  $('autowrap').hidden = false;
  $('capture').hidden = true;
  stream.getVideoTracks()[0].addEventListener('ended', stopShare);
  lastBoard = null;
  lastRegion = null;
  status($('auto').checked ? 'Sharing. Watching for moves, and it rescans by itself when the board changes.' : 'Sharing. Click <b>Scan again</b> whenever the position changes.');
  await grabFrame();
  startWatching();
  livePreview();
});

let liveOn = false;
function livePreview() {
  const v = $('video');
  liveOn = true;
  const draw = () => {
    if (!liveOn || !stream) return;
    if (v.videoWidth) {
      if (view.width !== v.videoWidth || view.height !== v.videoHeight) {
        view.width = v.videoWidth;
        view.height = v.videoHeight;
      }
      ctx.drawImage(v, 0, 0);
    }
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(draw);
    else requestAnimationFrame(draw);
  };
  draw();
}

function stopShare() {
  liveOn = false;
  stopWatching();
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  $('video').srcObject = null;
  $('grab').hidden = true;
  $('stop').hidden = true;
  $('autowrap').hidden = true;
  $('capture').hidden = false;
  status('Stopped sharing.');
}

$('grab').addEventListener('click', () => grabFrame());
$('stop').addEventListener('click', stopShare);
$('auto').addEventListener('change', () => {
  try { localStorage.setItem('chesspineapple-auto', $('auto').checked ? '1' : '0'); } catch (e) {}
  if (stream) status($('auto').checked ? 'Watching for moves…' : 'Auto-scan off. Click <b>Scan again</b> when the position changes.');
});
try { if (localStorage.getItem('chesspineapple-auto') === '0') $('auto').checked = false; } catch (e) {}

let drag = null;
const wrap = $('imgwrap');
const toImg = (e) => {
  const r = view.getBoundingClientRect();
  const k = view.width / r.width;
  return { x: Math.max(0, Math.min(view.width, (e.clientX - r.left) * k)), y: Math.max(0, Math.min(view.height, (e.clientY - r.top) * k)) };
};
wrap.addEventListener('pointerdown', (e) => {
  if (!current) return;
  drag = toImg(e);
  wrap.setPointerCapture(e.pointerId);
});
wrap.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = toImg(e);
  placeBox($('selbox'), { x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) });
});
wrap.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const p = toImg(e);
  const r = { x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) };
  drag = null;
  lastRegion = null;
  const minSide = 40 * (view.width / view.clientWidth);
  if (r.w < minSide || r.h < minSide) {
    $('selbox').hidden = true;
    return;
  }
  if (stream) lastRegion = r;
  run(r);
});

addEventListener('resize', () => {
  if (lastBoard && !$('boardbox').hidden) placeBox($('boardbox'), lastBoard);
  $('selbox').hidden = true;
});

initUI();
loadModel().catch(() => status('Couldn\'t load the piece recognizer. Check your connection and reload.', true));
