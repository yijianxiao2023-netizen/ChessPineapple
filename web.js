import { scanImage } from './src/scan.js';
import { loadModel } from './src/classifier.js';
import { initUI, showResult, status } from './src/ui.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const ctx = view.getContext('2d');
let current = null;
let stream = null;
let scanToken = 0;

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

async function run(region = null) {
  if (!current) return;
  const token = ++scanToken;
  status('Scanning…');
  $('boardbox').hidden = true;
  try {
    const res = await scanImage(current, { region });
    if (token !== scanToken) return;
    if (!res) {
      status('No chessboard found. Drag a box around the board on the picture to help.', true);
      return;
    }
    $('selbox').hidden = true;
    placeBox($('boardbox'), res.board);
    $('empty').hidden = true;
    showResult(res);
  } catch (e) {
    console.error(e);
    status(`Scan failed: ${e.message || e}`, true);
  }
}

async function loadBlob(blob) {
  try {
    const img = await createImageBitmap(blob);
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

async function grabFrame() {
  const v = $('video');
  if (!stream || !v.videoWidth) return;
  const bmp = await createImageBitmap(v);
  showImage(bmp);
  run();
}

$('capture').addEventListener('click', async () => {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    status('Screen sharing isn\'t supported in this browser. Paste or upload a screenshot instead.', true);
    return;
  }
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false });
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
  $('capture').hidden = true;
  stream.getVideoTracks()[0].addEventListener('ended', stopShare);
  status('Sharing. Click <b>Scan again</b> whenever the position changes.');
  grabFrame();
});

function stopShare() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  $('video').srcObject = null;
  $('grab').hidden = true;
  $('stop').hidden = true;
  $('capture').hidden = false;
}

$('grab').addEventListener('click', grabFrame);
$('stop').addEventListener('click', stopShare);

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
  const minSide = 40 * (view.width / view.clientWidth);
  if (r.w < minSide || r.h < minSide) {
    $('selbox').hidden = true;
    return;
  }
  run(r);
});

addEventListener('resize', () => {
  for (const id of ['boardbox', 'selbox']) {
    const el = $(id);
    if (!el.hidden) el.hidden = true;
  }
});

initUI();
loadModel().catch(() => status('Couldn\'t load the piece recognizer. Check your connection and reload.', true));
