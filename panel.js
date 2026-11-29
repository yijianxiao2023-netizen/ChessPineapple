import { scanImage } from './src/scan.js';
import { loadModel } from './src/classifier.js';
import { initUI, showResult, status, settings, sqToScreen } from './src/ui.js';

const $ = (id) => document.getElementById(id);
const page = { tabId: null, rectCss: null, scanToken: 0 };

function probePage() {
  const host = location.hostname.replace(/^www\./, '');
  const path = location.pathname;
  let blocked = null;
  if (/(^|\.)chess\.com$/.test(host) && /^\/(play|game\/live|game\/daily|live|daily)(\/|$)/.test(path)) {
    blocked = 'Chess.com game';
  }
  if (/(^|\.)lichess\.org$/.test(host)) {
    const round = document.querySelector('.round__app, main.round');
    if (round && !document.querySelector('.result-wrap, .round__app .status')) blocked = 'Lichess game in progress';
  }
  const cands = [];
  const hintFor = (el) => {
    const wrap = el.closest('.cg-wrap') || (el.querySelector && el.querySelector('.cg-wrap'));
    if (wrap) return wrap.classList.contains('orientation-black') ? 'black' : 'white';
    const cc = el.closest('wc-chess-board, chess-board');
    if (cc) return cc.classList.contains('flipped') ? 'black' : 'white';
    return null;
  };
  const sel = 'cg-board, cg-container, wc-chess-board, chess-board, [class*="chessboard"], [class*="board"], img, canvas, svg';
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width < 100 || r.height < 100) continue;
    if (Math.abs(r.width / r.height - 1) > 0.08) continue;
    if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
    cands.push({ x: r.left, y: r.top, w: r.width, h: r.height, hint: hintFor(el) });
    if (cands.length >= 40) break;
  }
  return { blocked, cands, iw: innerWidth, ih: innerHeight };
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

function canScanUrl(url) {
  return !!url && /^(https?|file):/.test(url) && !/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/.test(url);
}

async function capture(tab) {
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
  const blob = await (await fetch(dataUrl)).blob();
  return createImageBitmap(blob);
}

async function scan(region = null) {
  const token = ++page.scanToken;
  clearOverlay();
  const tab = await activeTab();
  if (!tab || !canScanUrl(tab.url)) {
    status('Chrome doesn\'t let extensions read this page. Open a normal web page and try again.', true);
    return;
  }
  page.tabId = tab.id;
  status('Scanning…');
  $('scan').disabled = true;
  try {
    let probe = { blocked: null, cands: [], iw: tab.width, ih: tab.height };
    try {
      const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: probePage });
      if (res && res.result) probe = res.result;
    } catch (e) {}
    if (probe.blocked) {
      status(`ChessPineapple doesn't analyze live games (${probe.blocked}). Finish the game, then open it in an analysis board.`, true);
      return;
    }
    const [img] = await Promise.all([capture(tab), loadModel()]);
    if (token !== page.scanToken) return;
    const scale = img.width / probe.iw;
    const sc = (r) => ({ x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale, hint: r.hint });
    const res = await scanImage(img, { region: region ? sc(region) : null, hints: probe.cands.map(sc) });
    if (token !== page.scanToken) return;
    if (!res) {
      status('No chessboard found on screen. Scroll so the whole board is visible, or use <b>Select area</b> and drag around it.', true);
      return;
    }
    const b = res.board;
    page.rectCss = { x: b.x / scale, y: b.y / scale, w: b.w / scale, h: b.h / scale };
    showResult(res);
  } catch (e) {
    console.error(e);
    status(`Scan failed: ${e.message || e}`, true);
  } finally {
    $('scan').disabled = false;
  }
}

async function drawOverlay(uci) {
  if (!settings.overlay || !page.tabId || !page.rectCss || !uci) return;
  const a = sqToScreen(uci.slice(0, 2)), b = sqToScreen(uci.slice(2, 4));
  try {
    await chrome.scripting.executeScript({
      target: { tabId: page.tabId },
      func: (rect, a, b) => {
        document.getElementById('__chesspineapple_arrow')?.remove();
        const s = rect.w / 8;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.id = '__chesspineapple_arrow';
        Object.assign(svg.style, {
          position: 'absolute', left: rect.x + scrollX + 'px', top: rect.y + scrollY + 'px',
          width: rect.w + 'px', height: rect.h + 'px', pointerEvents: 'none', zIndex: 2147483647,
        });
        svg.setAttribute('viewBox', `0 0 ${rect.w} ${rect.h}`);
        const x1 = (a.C + 0.5) * s, y1 = (a.R + 0.5) * s;
        let x2 = (b.C + 0.5) * s, y2 = (b.R + 0.5) * s;
        const len = Math.hypot(x2 - x1, y2 - y1) || 1;
        x2 -= ((x2 - x1) / len) * s * 0.22;
        y2 -= ((y2 - y1) / len) * s * 0.22;
        svg.innerHTML = `<defs><marker id="__cp_head" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#f2b705"/></marker></defs>
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f2b705" stroke-width="${s * 0.16}" stroke-linecap="round" opacity="0.9" marker-end="url(#__cp_head)"/>`;
        document.documentElement.appendChild(svg);
        const kill = () => {
          svg.remove();
          removeEventListener('keydown', onKey, true);
          removeEventListener('mousedown', kill, true);
        };
        const onKey = (e) => { if (e.key === 'Escape') kill(); };
        addEventListener('keydown', onKey, true);
        addEventListener('mousedown', kill, true);
      },
      args: [page.rectCss, a, b],
    });
  } catch (e) {}
}

async function clearOverlay() {
  if (!page.tabId) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: page.tabId },
      func: () => document.getElementById('__chesspineapple_arrow')?.remove(),
    });
  } catch (e) {}
}

async function startSelect() {
  const tab = await activeTab();
  if (!tab || !canScanUrl(tab.url)) {
    status('Chrome doesn\'t let extensions read this page. Open a normal web page and try again.', true);
    return;
  }
  page.tabId = tab.id;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/select.js'] });
    status('Drag a box around the board on the page. Press Esc to cancel.');
  } catch (e) {
    status(`Can't select on this page: ${e.message || e}`, true);
  }
}

initUI({ onBest: drawOverlay, onClear: clearOverlay });
$('scan').addEventListener('click', () => scan());
$('select').addEventListener('click', startSelect);
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'cp-action') {
    chrome.storage.session.remove('pendingAction');
    if (msg.action === 'select') startSelect();
    else scan();
  } else if (msg.type === 'cp-region') {
    scan(msg.rect);
  } else if (msg.type === 'cp-select-cancel') {
    status('Selection cancelled.');
  }
});
chrome.storage.session.get('pendingAction').then(({ pendingAction }) => {
  if (pendingAction && Date.now() - pendingAction.at < 5000) {
    chrome.storage.session.remove('pendingAction');
    if (pendingAction.action === 'select') startSelect();
    else scan();
  }
});
loadModel().catch(() => {});
