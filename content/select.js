(() => {
  if (document.getElementById('__chesspineapple_select')) return;
  const layer = document.createElement('div');
  layer.id = '__chesspineapple_select';
  Object.assign(layer.style, {
    position: 'fixed', inset: '0', zIndex: 2147483647, cursor: 'crosshair',
    background: 'rgba(0,0,0,0.25)',
  });
  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed', border: '2px dashed #f2b705', background: 'rgba(242,183,5,0.12)',
    boxShadow: '0 0 0 9999px rgba(0,0,0,0.25)', display: 'none', pointerEvents: 'none',
  });
  const tip = document.createElement('div');
  tip.textContent = 'ChessPineapple: drag around the board (Esc to cancel)';
  Object.assign(tip.style, {
    position: 'fixed', top: '12px', left: '50%', transform: 'translateX(-50%)',
    background: '#23201a', color: '#fff', font: '600 13px system-ui, sans-serif',
    padding: '6px 12px', borderRadius: '8px', pointerEvents: 'none',
  });
  layer.append(box, tip);
  document.documentElement.appendChild(layer);

  let sx = 0, sy = 0, dragging = false;
  const done = (msg) => {
    layer.remove();
    removeEventListener('keydown', onKey, true);
    chrome.runtime.sendMessage(msg).catch(() => {});
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      done({ type: 'cp-select-cancel' });
    }
  };
  addEventListener('keydown', onKey, true);
  layer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    dragging = true;
    sx = e.clientX;
    sy = e.clientY;
    Object.assign(box.style, { left: sx + 'px', top: sy + 'px', width: '0px', height: '0px', display: 'block' });
    layer.style.background = 'transparent';
    tip.style.display = 'none';
  });
  layer.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY);
    Object.assign(box.style, { left: x + 'px', top: y + 'px', width: Math.abs(e.clientX - sx) + 'px', height: Math.abs(e.clientY - sy) + 'px' });
  });
  layer.addEventListener('mouseup', (e) => {
    if (!dragging) return;
    dragging = false;
    const rect = { x: Math.min(sx, e.clientX), y: Math.min(sy, e.clientY), w: Math.abs(e.clientX - sx), h: Math.abs(e.clientY - sy) };
    if (rect.w < 40 || rect.h < 40) {
      done({ type: 'cp-select-cancel' });
      return;
    }
    layer.style.display = 'none';
    requestAnimationFrame(() => requestAnimationFrame(() => done({ type: 'cp-region', rect })));
  });
})();
