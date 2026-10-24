/** Self-contained HTML and DOM script builders executed inside the sandboxed offscreen BrowserWindow. */

function safeCssBackground(value: string): string {
  const trimmed = value.trim();
  if (trimmed === 'transparent' || /^#[0-9a-fA-F]{3,8}$/.test(trimmed)) {
    return trimmed;
  }
  return '#0f1016';
}

export function buildOffscreenHtml(background: string): string {
  const safeBg = safeCssBackground(background);
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    background: ${safeBg};
    overflow: hidden;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  #root {
    display: inline-block;
    padding: 0;
    margin: 0;
    transform-origin: top left;
  }
  #root svg {
    display: block;
    max-width: none !important;
  }
</style>
</head>
<body><div id="root"></div></body>
</html>`;
}

export function buildRenderAndMeasureScript(params: {
  source: string;
  fallbackSvg: string;
  initConfig: unknown;
}): string {
  return `
    (async () => {
      const root = document.getElementById('root');
      const source = ${JSON.stringify(params.source)};
      const fallbackSvg = ${JSON.stringify(params.fallbackSvg)};
      let rawSvg = '';
      if (source.trim()) {
        try {
          mermaid.initialize(${JSON.stringify(params.initConfig)});
          const id = 'diagram-' + Date.now();
          const result = await mermaid.render(id, source);
          rawSvg = result.svg;
        } catch (err) {
          if (!fallbackSvg) throw err;
          rawSvg = fallbackSvg;
        }
      } else {
        rawSvg = fallbackSvg;
      }
      const parser = new DOMParser();
      const parsed = parser.parseFromString(rawSvg, 'image/svg+xml');
      const parsedSvg = parsed.documentElement && parsed.documentElement.tagName.toLowerCase() === 'svg' ? parsed.documentElement : null;
      root.replaceChildren();
      if (parsedSvg) {
        const blocked = new Set(['script', 'iframe', 'object', 'embed', 'link', 'meta']);
        for (const el of Array.from(parsedSvg.querySelectorAll('*'))) {
          if (blocked.has(el.tagName.toLowerCase())) { el.remove(); continue; }
          for (const attr of Array.from(el.attributes)) {
            const n = attr.name.toLowerCase();
            if (n.startsWith('on') || ((n === 'href' || n === 'xlink:href' || n === 'src') && /^\\s*(javascript|vbscript|data:text\\/html):/i.test(attr.value))) {
              el.removeAttribute(attr.name);
            }
          }
        }
        root.appendChild(document.importNode(parsedSvg, true));
      }
      const svgEl = root.querySelector('svg');
      let bbox = null;
      let contentRect = null;
      if (svgEl) {
        const foreignObjects = Array.from(svgEl.querySelectorAll('foreignObject'));
        for (const fo of foreignObjects) {
          const rawText = (fo.textContent || '').replace(/\\s+/g, ' ').trim();
          const x = Number.parseFloat(fo.getAttribute('x') || '0') || 0;
          const y = Number.parseFloat(fo.getAttribute('y') || '0') || 0;
          const width = Number.parseFloat(fo.getAttribute('width') || '120') || 120;
          const height = Number.parseFloat(fo.getAttribute('height') || '24') || 24;
          const labelTarget = fo.querySelector('span, p, div') || fo;
          const color = window.getComputedStyle(labelTarget).color || '#f4f4f5';
          const textEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          textEl.setAttribute('x', String(x + width / 2));
          textEl.setAttribute('y', String(y + height / 2));
          textEl.setAttribute('text-anchor', 'middle');
          textEl.setAttribute('dominant-baseline', 'central');
          textEl.setAttribute('fill', color);
          textEl.setAttribute('font-size', '14px');
          textEl.setAttribute('font-family', 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
          textEl.textContent = rawText;
          if (fo.parentNode) fo.parentNode.replaceChild(textEl, fo);
        }
        svgEl.removeAttribute('style');
        const vb = svgEl.getAttribute('viewBox');
        if (vb) {
          const parts = vb.trim().split(/[\\s,]+/).map(Number);
          if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
            svgEl.setAttribute('width', String(Math.ceil(parts[2])));
            svgEl.setAttribute('height', String(Math.ceil(parts[3])));
          }
        }
        try {
          const b = svgEl.getBBox();
          if (b && Number.isFinite(b.width) && Number.isFinite(b.height) && b.width > 0 && b.height > 0) {
            bbox = { x: b.x, y: b.y, width: b.width, height: b.height };
          }
        } catch {}
        const svgRect = svgEl.getBoundingClientRect();
        if (svgRect && svgRect.width > 0 && svgRect.height > 0) {
          let minLeft = 0;
          let minTop = 0;
          let maxRight = svgRect.width;
          let maxBottom = svgRect.height;
          const nodes = svgEl.querySelectorAll('.node, .cluster, .edgeLabel, foreignObject, text');
          for (const el of nodes) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) {
              minLeft = Math.min(minLeft, r.left - svgRect.left);
              minTop = Math.min(minTop, r.top - svgRect.top);
              maxRight = Math.max(maxRight, r.right - svgRect.left);
              maxBottom = Math.max(maxBottom, r.bottom - svgRect.top);
            }
          }
          contentRect = {
            width: Math.ceil(maxRight - minLeft),
            height: Math.ceil(maxBottom - minTop),
          };
        }
      }
      return { svg: root.innerHTML, bbox, contentRect };
    })()
  `;
}

export function buildCanvasRasterScript(params: {
  svgMarkup: string;
  width: number;
  height: number;
  background: string;
}): string {
  const fillSnippet =
    params.background !== 'transparent'
      ? `ctx.fillStyle = ${JSON.stringify(params.background)};
      ctx.fillRect(0, 0, canvas.width, canvas.height);`
      : '';

  return `
    (async () => {
      const canvas = document.createElement('canvas');
      canvas.width = ${params.width};
      canvas.height = ${params.height};
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ${fillSnippet}
      const img = new Image();
      const loaded = await new Promise((resolve) => {
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(params.svgMarkup)});
      });
      if (!loaded) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    })()
  `;
}

export function buildMountSvgScript(svgMarkup: string, scale?: number): string {
  const transform = scale && scale !== 1 ? `scale(${scale})` : '';
  return `
    (() => {
      const root = document.getElementById('root');
      root.innerHTML = ${JSON.stringify(svgMarkup)};
      root.style.transform = ${JSON.stringify(transform)};
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    })()
  `;
}

export function buildMeasureViewportScript(): string {
  return `
    (() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
      resolve({ width: window.innerWidth, height: window.innerHeight });
    }))))()
  `;
}
