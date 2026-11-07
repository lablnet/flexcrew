import type { DesignNode } from './types.js';

const esc = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** Colours come from user input; anything that could leave the attribute or the style is dropped. */
const color = (value: string): string => (/^[#\w(),.\s%-]{1,40}$/.test(value) ? value : 'transparent');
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

/** The design as a standalone HTML page: every layer is an absolutely positioned box. */
export function designToHtml(nodes: readonly DesignNode[], title = 'FlexCrew design'): string {
  const width = Math.max(640, ...nodes.map((n) => n.x + n.width + 20));
  const height = Math.max(420, ...nodes.map((n) => n.y + n.height + 20));
  const layers = nodes.map((n) => {
    const tag = n.kind === 'button' ? 'button' : 'div';
    const style = [
      'position:absolute', `left:${num(n.x)}px`, `top:${num(n.y)}px`, `width:${num(n.width)}px`, `height:${num(n.height)}px`,
      `background:${color(n.fill)}`, `color:${color(n.textColor)}`, `border-radius:${num(n.radius)}px`, 'border:0', 'box-sizing:border-box',
      'display:flex', 'align-items:center', `justify-content:${n.kind === 'button' ? 'center' : 'flex-start'}`, 'padding:0 14px',
      `font:${n.kind === 'text' ? '20px' : '14px'} system-ui,sans-serif`,
    ].join(';');
    return `<${tag} style="${style}" title="${esc(n.name)}">${esc(n.label)}</${tag}>`;
  }).join('\n    ');
  return `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${esc(title)}</title>\n  <style>body{margin:0;background:#fff}main{position:relative;width:${num(width)}px;height:${num(height)}px;margin:0 auto}</style>\n</head>\n<body>\n  <main>\n    ${layers}\n  </main>\n</body>\n</html>\n`;
}
