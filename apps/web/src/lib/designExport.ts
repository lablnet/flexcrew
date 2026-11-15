import type { DesignNode } from './types.js';

/** Escapes text and attribute values for XML/HTML output. */
export const esc = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** Colours come from user input; anything that could leave the attribute or the style is dropped. */
const color = (value: string): string => (/^[#\w(),.\s%-]{1,40}$/.test(value) ? value : 'transparent');
export const ANIMATIONS: ReadonlyArray<{ value: NonNullable<DesignNode['animation']>; label: string }> = [
  { value: 'none', label: 'None' }, { value: 'fade', label: 'Fade in' }, { value: 'slide-up', label: 'Slide up' }, { value: 'pop', label: 'Pop' }, { value: 'pulse', label: 'Pulse' },
];
const MOTION_CSS = '@keyframes fc-fade{from{opacity:0}to{opacity:1}}@keyframes fc-slide-up{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}@keyframes fc-pop{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}@keyframes fc-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}.fc-fade{animation:fc-fade .5s both}.fc-slide-up{animation:fc-slide-up .5s both}.fc-pop{animation:fc-pop .4s both}.fc-pulse{animation:fc-pulse 1.6s infinite}@media (prefers-reduced-motion:reduce){[class^=fc-]{animation:none!important}}';
const animationClass = (value: DesignNode['animation']): string => (value && value !== 'none' && ANIMATIONS.some((a) => a.value === value) ? ` class="fc-${value}"` : '');
const num = (value: number): number => (Number.isFinite(value) ? Math.round(value * 100) / 100 : 0);

/** The design as one SVG, sized to fit every layer. */
export function designToSvg(nodes: readonly DesignNode[]): string {
  const width = Math.max(640, ...nodes.map((n) => n.x + n.width + 20));
  const height = Math.max(420, ...nodes.map((n) => n.y + n.height + 20));
  const body = nodes.map((n) => {
    const rect = color(n.fill) !== 'transparent'
      ? `<rect x="${num(n.x)}" y="${num(n.y)}" width="${num(n.width)}" height="${num(n.height)}" rx="${num(n.radius)}" fill="${esc(color(n.fill))}" />`
      : '';
    const text = n.label
      ? `<text x="${num(n.x + (n.kind === 'button' ? n.width / 2 : 14))}" y="${num(n.y + n.height / 2 + 5)}" fill="${esc(color(n.textColor))}" font-size="${n.kind === 'text' ? 20 : 14}" font-family="system-ui,sans-serif" text-anchor="${n.kind === 'button' ? 'middle' : 'start'}">${esc(n.label)}</text>`
      : '';
    return rect + text;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}">${body}</svg>`;
}

/** The frame a layer sits inside (its centre is within the frame), so a screen's layers show and hide together. */
export function screenOf(node: DesignNode, frames: readonly DesignNode[]): string | null {
  if (node.kind === 'frame') return node.id;
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  return frames.find((f) => cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height)?.id ?? null;
}

/** Every layer that opens a frame that exists. A bad or stale link is ignored. */
export const hasPrototype = (nodes: readonly DesignNode[]): boolean => {
  const frames = new Set(nodes.filter((n) => n.kind === 'frame').map((n) => n.id));
  return nodes.some((n) => n.link && frames.has(n.link));
};

/** The design as a standalone HTML page: every layer is an absolutely positioned box. Layers with a link make it a clickable prototype. */
export function designToHtml(nodes: readonly DesignNode[], title = 'FlexCrew design'): string {
  const width = Math.max(640, ...nodes.map((n) => n.x + n.width + 20));
  const height = Math.max(420, ...nodes.map((n) => n.y + n.height + 20));
  const frames = nodes.filter((n) => n.kind === 'frame');
  const frameIds = new Set(frames.map((f) => f.id));
  const prototype = hasPrototype(nodes);
  const layers = nodes.map((n) => {
    const screen = prototype ? screenOf(n, frames) : null;
    const goes = prototype && n.link && frameIds.has(n.link) ? ` data-goto="${esc(n.link)}"` : '';
    const attrs = `${screen ? ` data-screen="${esc(screen)}"` : ''}${goes}`;
    const tag = n.kind === 'button' ? 'button' : 'div';
    const style = [
      'position:absolute', `left:${num(n.x)}px`, `top:${num(n.y)}px`, `width:${num(n.width)}px`, `height:${num(n.height)}px`,
      `background:${color(n.fill)}`, `color:${color(n.textColor)}`, `border-radius:${num(n.radius)}px`, 'border:0', 'box-sizing:border-box',
      'display:flex', 'align-items:center', `justify-content:${n.kind === 'button' ? 'center' : 'flex-start'}`, 'padding:0 14px',
      `font:${n.kind === 'text' ? '20px' : '14px'} system-ui,sans-serif`,
      ...(goes ? ['cursor:pointer'] : []),
    ].join(';');
    return `<${tag}${animationClass(n.animation)} style="${style}" title="${esc(n.name)}"${attrs}>${esc(n.label)}</${tag}>`;
  }).join('\n    ');
  const script = prototype
    ? `\n  <script>\n    var shown = ${JSON.stringify(frames[0]?.id ?? '').replace(/</g, '\\u003c')};\n    function show(id) { shown = id; document.querySelectorAll('[data-screen]').forEach(function (el) { el.style.display = el.getAttribute('data-screen') === id ? '' : 'none'; }); }\n    document.addEventListener('click', function (e) { var t = e.target.closest('[data-goto]'); if (t) show(t.getAttribute('data-goto')); });\n    show(shown);\n  </script>`
    : '';
  return `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${esc(title)}</title>\n  <style>${MOTION_CSS}body{margin:0;background:#fff}main{position:relative;width:${num(width)}px;height:${num(height)}px;margin:0 auto}</style>\n</head>\n<body>\n  <main>\n    ${layers}\n  </main>${script}\n</body>\n</html>\n`;
}
