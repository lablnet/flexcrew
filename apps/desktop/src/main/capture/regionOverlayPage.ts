/**
 * The page shown in the region overlay: a dimmed, see-through surface on which the user drags a
 * rectangle. It is static, loads nothing, and talks only through `window.captureOverlay` (the
 * overlay preload). Colours are fixed here because the overlay sits on top of other applications,
 * not inside the themed app window.
 */
const PAGE = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  html, body { margin: 0; height: 100%; background: transparent; overflow: hidden; cursor: crosshair; user-select: none; font: 13px -apple-system, 'Segoe UI', sans-serif; }
  #shade { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.28); }
  #box { position: fixed; display: none; border: 1.5px solid #fff; background: rgba(255, 255, 255, 0.08); box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.28); }
  #hint { position: fixed; top: 24px; left: 50%; transform: translateX(-50%); padding: 8px 14px; border-radius: 999px; background: rgba(20, 20, 24, 0.92); color: #fff; }
  #size { position: fixed; display: none; padding: 2px 6px; border-radius: 4px; background: rgba(20, 20, 24, 0.92); color: #fff; font-size: 11px; }
</style>
</head>
<body>
<div id="shade"></div>
<div id="box"></div>
<div id="size"></div>
<div id="hint">Drag to select an area. Press Esc to cancel.</div>
<script>
  const box = document.getElementById('box');
  const shade = document.getElementById('shade');
  const size = document.getElementById('size');
  let start = null;
  let finished = false;
  const rectFrom = (event) => ({
    x: Math.min(start.x, event.clientX), y: Math.min(start.y, event.clientY),
    width: Math.abs(event.clientX - start.x), height: Math.abs(event.clientY - start.y),
  });
  const finish = (action) => { if (finished) return; finished = true; action(); };
  window.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    start = { x: event.clientX, y: event.clientY };
    shade.style.display = 'none';
    box.style.display = 'block';
  });
  window.addEventListener('mousemove', (event) => {
    if (!start) return;
    const r = rectFrom(event);
    box.style.left = r.x + 'px'; box.style.top = r.y + 'px'; box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
    size.style.display = 'block';
    size.style.left = (r.x + r.width + 8) + 'px'; size.style.top = (r.y + r.height + 8) + 'px';
    size.textContent = Math.round(r.width) + ' × ' + Math.round(r.height);
  });
  window.addEventListener('mouseup', (event) => {
    if (!start) return;
    const r = rectFrom(event);
    start = null;
    finish(() => window.captureOverlay.done(r));
  });
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') finish(() => window.captureOverlay.cancel()); });
  window.addEventListener('contextmenu', (event) => { event.preventDefault(); finish(() => window.captureOverlay.cancel()); });
</script>
</body>
</html>`;

export const REGION_OVERLAY_URL = `data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`;
