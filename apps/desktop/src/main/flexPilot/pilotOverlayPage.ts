/**
 * The page of Flex Pilot's see-through overlay. It is static and loads nothing; it has no preload
 * and no IPC channel. The main process hands it the scene as data (`window.render(shapes)`), and it
 * draws with SVG attributes and text nodes only, never markup from the data. Colours arrive as
 * fixed values chosen in core; anything else falls back to the default.
 */
export const PILOT_OVERLAY_PAGE = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; pointer-events: none; user-select: none; }
  svg { position: fixed; inset: 0; width: 100%; height: 100%; }
  .tag { position: fixed; max-width: 320px; padding: 4px 8px; border-radius: 8px; background: rgba(20, 20, 24, 0.92); color: #fff;
         font: 13px -apple-system, 'Segoe UI', sans-serif; line-height: 1.35; white-space: pre-wrap; overflow-wrap: anywhere; }
  .card { padding: 10px 12px; border-radius: 12px; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35); }
</style>
</head>
<body>
<svg id="ink" xmlns="http://www.w3.org/2000/svg"></svg>
<div id="tags"></div>
<script>
  const SVG = 'http://www.w3.org/2000/svg';
  const ink = document.getElementById('ink');
  const tags = document.getElementById('tags');
  const COLOR = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const color = (v) => (typeof v === 'string' && COLOR.test(v) ? v : '#ff9500');
  const el = (name, attrs) => {
    const node = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    ink.appendChild(node);
    return node;
  };
  const tag = (text, x, y, card, border) => {
    if (typeof text !== 'string' || !text) return;
    const div = document.createElement('div');
    div.className = card ? 'tag card' : 'tag';
    div.textContent = text;
    div.style.left = num(x) + 'px';
    div.style.top = num(y) + 'px';
    if (card) div.style.border = '2px solid ' + color(border);
    tags.appendChild(div);
  };
  const defs = document.createElementNS(SVG, 'defs');
  window.render = (shapes) => {
    ink.textContent = '';
    tags.textContent = '';
    defs.textContent = '';
    ink.appendChild(defs);
    if (!Array.isArray(shapes)) return;
    shapes.forEach((s, i) => {
      if (!s || typeof s !== 'object') return;
      const c = color(s.color);
      const stroke = { stroke: c, 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
      switch (s.kind) {
        case 'box':
          el('rect', { x: num(s.at?.x), y: num(s.at?.y), width: num(s.w), height: num(s.h), rx: 6, ...stroke });
          tag(s.label, num(s.at?.x), num(s.at?.y) + num(s.h) + 6);
          break;
        case 'ellipse':
          el('ellipse', { cx: num(s.at?.x) + num(s.w) / 2, cy: num(s.at?.y) + num(s.h) / 2, rx: num(s.w) / 2, ry: num(s.h) / 2, ...stroke });
          tag(s.label, num(s.at?.x), num(s.at?.y) + num(s.h) + 6);
          break;
        case 'line':
        case 'arrow': {
          const attrs = { x1: num(s.from?.x), y1: num(s.from?.y), x2: num(s.to?.x), y2: num(s.to?.y), ...stroke };
          if (s.kind === 'arrow') {
            const marker = document.createElementNS(SVG, 'marker');
            const id = 'head' + i;
            for (const [k, v] of Object.entries({ id, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' })) marker.setAttribute(k, String(v));
            const path = document.createElementNS(SVG, 'path');
            path.setAttribute('d', 'M 0 0 L 10 5 L 0 10 z');
            path.setAttribute('fill', c);
            marker.appendChild(path);
            defs.appendChild(marker);
            attrs['marker-end'] = 'url(#' + id + ')';
          }
          el('line', attrs);
          tag(s.label, num(s.from?.x), num(s.from?.y) - 28);
          break;
        }
        case 'stroke':
          if (!Array.isArray(s.points)) break;
          el('polyline', { points: s.points.map((p) => num(p?.x) + ',' + num(p?.y)).join(' '), ...stroke, 'stroke-width': Math.max(1, Math.min(24, num(s.width) || 4)), 'stroke-opacity': 0.85 });
          break;
        case 'step':
          el('circle', { cx: num(s.at?.x), cy: num(s.at?.y), r: 13, fill: c });
          { const t = el('text', { x: num(s.at?.x), y: num(s.at?.y) + 5, 'text-anchor': 'middle', fill: '#fff', 'font-size': 14, 'font-family': '-apple-system, sans-serif', 'font-weight': 700 }); t.textContent = String(Math.trunc(num(s.n))); }
          tag(s.label, num(s.at?.x) + 18, num(s.at?.y) - 12);
          break;
        case 'pointer':
          el('circle', { cx: num(s.at?.x), cy: num(s.at?.y), r: 16, fill: c, 'fill-opacity': 0.25, stroke: c, 'stroke-width': 3 });
          el('circle', { cx: num(s.at?.x), cy: num(s.at?.y), r: 4, fill: c });
          tag(s.label, num(s.at?.x) + 22, num(s.at?.y) - 12);
          break;
        case 'text':
          tag(s.text, num(s.at?.x), num(s.at?.y));
          break;
        case 'card':
          tag(s.text, num(s.at?.x), num(s.at?.y), true, c);
          break;
      }
    });
  };
</script>
</body>
</html>`;
