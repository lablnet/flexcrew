/**
 * Self-contained interactive HTML prototype for a design document.
 *
 * Every artboard becomes a screen; click hotspots move between screens with a transition, hover and
 * pressed states and element animations play exactly as declared. The same file is used by the
 * desktop canvas "Play" preview (inside a sandboxed iframe) and by the `html` export format.
 */
import type { DesignArtboard, DesignDocument, DesignElement } from '../../types/design.js';
import { DEFAULT_FONT_STACK, withFontFallback } from './designFonts.js';
import { buildMotionCss, designElementClass, safeCssValue } from './designMotion.js';
import {
  DEFAULT_TRANSITION,
  DEFAULT_TRANSITION_MS,
  clickInteraction,
  resolveStartArtboard,
  safeExternalUrl,
} from './designPrototype.js';

const DEFAULT_FONT = DEFAULT_FONT_STACK;

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Serializes a style map, dropping values that fail the CSS safety check. */
function style(entries: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [key, raw] of Object.entries(entries)) {
    if (raw === undefined || raw === '') continue;
    const value = typeof raw === 'number' ? String(raw) : safeCssValue(raw);
    if (value) parts.push(`${key}:${value}`);
  }
  return esc(parts.join(';'));
}

function px(n: number | undefined): string | undefined {
  return n === undefined ? undefined : `${n}px`;
}

function safeImageSrc(src: string | undefined): string | null {
  if (!src) return null;
  return /^(https?:|data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]|file:)/i.test(src) ? src : null;
}

function border(el: DesignElement, fallback?: string): string | undefined {
  if (el.stroke) return `${el.strokeWidth ?? 1}px solid ${el.stroke}`;
  return fallback;
}

/** Inline style of the element's visible content box (the part that hover states restyle). */
function contentStyle(el: DesignElement): string {
  const isButton = el.type === 'button';
  const isCard = el.type === 'card';
  const isNavbar = el.type === 'navbar';
  const isInput = el.type === 'input';
  const font = withFontFallback(el.fontFamily);

  switch (el.type) {
    case 'frame':
    case 'group':
      return style({
        background: el.fill ?? (el.type === 'frame' ? '#ffffff' : 'transparent'),
        border: border(el),
        'border-radius': px(el.borderRadius),
        'box-shadow': el.shadow,
        overflow: el.type === 'frame' && el.clipContent !== false ? 'hidden' : 'visible',
      });
    case 'text':
      return style({
        color: el.color ?? '#f4f4f5',
        'font-size': px(el.fontSize ?? 16),
        'font-weight': el.fontWeight ?? 400,
        'font-family': font,
        'text-align': el.textAlign ?? 'left',
        'line-height': el.lineHeight ?? 1.4,
        'letter-spacing': px(el.letterSpacing),
        'white-space': 'pre-wrap',
        overflow: 'visible',
      });
    case 'ellipse':
      return style({ 'border-radius': '50%', background: el.fill ?? 'transparent', border: border(el) });
    case 'line':
    case 'divider':
      return style({ background: el.stroke ?? el.color ?? el.fill ?? '#ffffff', height: px(Math.max(1, el.strokeWidth ?? el.height)) });
    case 'image':
      return style({ 'border-radius': px(el.borderRadius ?? 8), overflow: 'hidden', background: el.fill });
    default:
      return style({
        background: el.fill ?? (isButton ? '#6366f1' : isCard ? '#1a1a1f' : isNavbar ? '#141416' : isInput ? '#1e1e24' : '#27272a'),
        border: border(el, isCard ? '1px solid rgba(255,255,255,0.08)' : undefined),
        'border-radius': px(el.borderRadius ?? (isButton || isInput ? 10 : isCard ? 16 : 0)),
        display: 'flex',
        'align-items': 'center',
        'justify-content': isButton ? 'center' : 'flex-start',
        padding: px(el.padding ?? (isCard ? 24 : isButton ? 12 : 16)),
        color: el.color ?? (isButton ? '#ffffff' : '#e4e4e7'),
        'font-size': px(el.fontSize ?? (isButton ? 14 : 16)),
        'font-weight': isButton ? 600 : 400,
        'font-family': font,
        'box-shadow': el.shadow ?? (isCard ? '0 8px 32px rgba(0,0,0,0.35)' : isButton ? '0 4px 14px rgba(99,102,241,0.35)' : undefined),
        'white-space': 'pre-wrap',
      });
  }
}

function hotspotAttributes(el: DesignElement): string {
  const click = clickInteraction(el);
  if (!click) return '';
  const attrs = [`data-act="${esc(click.action)}"`];
  if (click.targetArtboardId) attrs.push(`data-target="${esc(click.targetArtboardId)}"`);
  if (click.action === 'open-url') {
    const url = safeExternalUrl(click.url);
    if (!url) return '';
    attrs.push(`data-url="${esc(url)}"`);
  }
  attrs.push(`data-trans="${esc(click.transition ?? DEFAULT_TRANSITION)}"`);
  attrs.push(`data-ms="${click.durationMs ?? DEFAULT_TRANSITION_MS}"`);
  return ` ${attrs.join(' ')} tabindex="0" role="button"`;
}

function renderElement(el: DesignElement, all: DesignElement[]): string {
  if (el.visible === false) return '';
  const children = (el.type === 'frame' || el.type === 'group')
    ? all
        .filter((c) => c.parentId === el.id)
        .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
        .map((c) => renderElement(c, all))
        .join('')
    : '';

  const hot = hotspotAttributes(el);
  const wrapper = style({
    left: px(el.x),
    top: px(el.y),
    width: px(el.width),
    height: px(el.height),
    'z-index': el.zIndex ?? 1,
    opacity: el.opacity,
    rotate: el.rotation ? `${el.rotation}deg` : undefined,
  });
  const cls = `dz-el ${designElementClass(el.id)}${hot ? ' dz-hot' : ''}`;
  const label = el.name ? ` data-name="${esc(el.name)}"` : '';

  let inner: string;
  const src = safeImageSrc(el.imageSrc);
  if (el.type === 'image' && src) {
    inner = `<img src="${esc(src)}" alt="${esc(el.name ?? 'image')}" draggable="false" style="width:100%;height:100%;object-fit:cover">`;
  } else if (el.type === 'frame' || el.type === 'group') {
    inner = children;
  } else {
    inner = esc(el.text ?? '');
  }
  return `<div class="${cls}" style="${wrapper}"${label}${hot}><div class="dz-content" style="${contentStyle(el)}">${inner}</div></div>`;
}

function renderScreen(board: DesignArtboard, active: boolean): string {
  const roots = board.elements
    .filter((e) => !e.parentId)
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((e) => renderElement(e, board.elements))
    .join('');
  const bg = style({ width: px(board.width), height: px(board.height), background: board.background });
  return `<section class="dz-screen${active ? ' active' : ''}" data-screen="${esc(board.id)}" data-name="${esc(board.name)}" style="${bg}">${roots}</section>`;
}

const BASE_CSS = `
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:#0b0b0e;color:#e4e4e7;font-family:${DEFAULT_FONT};overflow:hidden}
#stage{position:fixed;inset:0 0 44px 0;display:flex;align-items:center;justify-content:center}
#frame{position:relative;overflow:hidden;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
#device{position:absolute;left:0;top:0;transform-origin:0 0}
.dz-screen{position:absolute;left:0;top:0;display:none;overflow:hidden}
.dz-screen.active,.dz-screen.dz-leaving{display:block}
.dz-el{position:absolute}
.dz-content{position:relative;width:100%;height:100%}
.dz-content img{display:block}
.dz-hot{cursor:pointer;-webkit-tap-highlight-color:transparent}
.dz-hot:focus-visible{outline:2px solid #6366f1;outline-offset:2px}
#bar{position:fixed;left:0;right:0;bottom:0;height:44px;display:flex;align-items:center;justify-content:center;gap:12px;background:#141417;border-top:1px solid #26262c;font-size:12px;color:#a1a1aa}
#bar button{background:#1f1f25;color:#e4e4e7;border:1px solid #2e2e36;border-radius:8px;padding:5px 10px;font:inherit;cursor:pointer}
#bar button:disabled{opacity:.4;cursor:default}
#bar .dz-label{min-width:120px;text-align:center;color:#e4e4e7}
.hints .dz-hot::after{content:"";position:absolute;inset:0;background:rgba(99,102,241,.22);border:1px solid rgba(99,102,241,.8);border-radius:inherit;pointer-events:none}
@media (prefers-reduced-motion:reduce){.dz-el{animation:none!important}}
`;

/** Browser-side runtime: screen switching, transitions, hotspots, scaling. Kept dependency-free. */
const RUNTIME_JS = `
(function(){
var flow=JSON.parse(document.getElementById('dz-flow').textContent);
var screens={};
[].forEach.call(document.querySelectorAll('.dz-screen'),function(s){screens[s.getAttribute('data-screen')]=s;});
var frame=document.getElementById('frame'),device=document.getElementById('device');
var label=document.getElementById('dz-label'),backBtn=document.getElementById('dz-back');
var current=flow.start,history=[],busy=false;
var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function fit(){
  var size=flow.sizes[current];if(!size)return;
  var k=Math.min(1.5,Math.min(window.innerWidth-24,100000)/size.w,(window.innerHeight-44-24)/size.h);
  if(!(k>0))k=1;
  frame.style.width=size.w*k+'px';frame.style.height=size.h*k+'px';
  device.style.width=size.w+'px';device.style.height=size.h+'px';
  device.style.transform='scale('+k+')';
}
function sync(){label.textContent=screens[current].getAttribute('data-name')||current;backBtn.disabled=history.length===0;}
function keyframes(kind,incoming){
  if(kind==='dissolve')return incoming?[{opacity:0},{opacity:1}]:[{opacity:1},{opacity:0}];
  var axis=kind==='slide-up'||kind==='slide-down'?'Y':'X';
  var dir=kind==='slide-left'||kind==='slide-up'?1:-1;
  if(incoming)return [{transform:'translate'+axis+'('+(100*dir)+'%)'},{transform:'translate'+axis+'(0)'}];
  return [{transform:'translate'+axis+'(0)'},{transform:'translate'+axis+'('+(-30*dir)+'%)'}];
}
function go(id,kind,ms){
  if(busy||!screens[id]||id===current)return;
  var from=screens[current],to=screens[id];
  var prev=current;current=id;fit();sync();
  if(reduce||kind==='instant'||!ms){from.classList.remove('active');to.classList.add('active');return;}
  busy=true;
  from.classList.add('dz-leaving');to.classList.add('active');
  from.style.zIndex=1;to.style.zIndex=2;
  var opts={duration:ms,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'};
  var a=to.animate(keyframes(kind,true),opts);
  from.animate(keyframes(kind,false),opts);
  a.onfinish=function(){
    from.classList.remove('active','dz-leaving');from.style.zIndex='';to.style.zIndex='';
    [].forEach.call([from,to],function(s){s.getAnimations().forEach(function(x){x.cancel();});});
    busy=false;
  };
}
function act(el){
  var type=el.getAttribute('data-act'),ms=+el.getAttribute('data-ms')||0,kind=el.getAttribute('data-trans');
  if(type==='navigate'){var t=el.getAttribute('data-target');if(screens[t]&&t!==current&&!busy){history.push(current);go(t,kind,ms);}}
  else if(type==='back'){if(history.length&&!busy){var p=history.pop();var rev={'slide-left':'slide-right','slide-right':'slide-left','slide-up':'slide-down','slide-down':'slide-up'};go(p,rev[kind]||kind,ms);}}
  else if(type==='open-url'){window.open(el.getAttribute('data-url'),'_blank','noopener');}
  sync();
}
document.addEventListener('click',function(e){var el=e.target.closest&&e.target.closest('[data-act]');if(el)act(el);});
document.addEventListener('keydown',function(e){
  if((e.key==='Enter'||e.key===' ')&&document.activeElement&&document.activeElement.hasAttribute('data-act')){e.preventDefault();act(document.activeElement);}
  else if(e.key==='h'||e.key==='H'){document.body.classList.toggle('hints');}
  else if(e.key==='Escape'&&!history.length){if(window.parent!==window)window.parent.postMessage({type:'flexcrew-design-exit'},'*');}
  else if(e.key==='Escape'||e.key==='Backspace'){backBtn.click();}
});
backBtn.addEventListener('click',function(){if(history.length&&!busy){var p=history.pop();go(p,'slide-right',320);sync();}});
document.getElementById('dz-restart').addEventListener('click',function(){history=[];go(flow.start,'dissolve',200);sync();});
window.addEventListener('resize',fit);
fit();sync();
})();
`;

/** Escapes JSON for safe embedding inside a script element. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

/** Builds the prototype page. Throws when the document has no artboards. */
export function buildPrototypeHtml(doc: DesignDocument): string {
  const start = resolveStartArtboard(doc);
  if (!start) throw new Error('Design has no artboards to export.');
  const sizes: Record<string, { w: number; h: number }> = {};
  for (const board of doc.artboards) sizes[board.id] = { w: board.width, h: board.height };
  const motion = buildMotionCss(doc.artboards.flatMap((b) => b.elements));
  const screens = doc.artboards.map((b) => renderScreen(b, b.id === start.id)).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(doc.name)} — prototype</title>
<style>${BASE_CSS}${motion}</style>
</head>
<body>
<div id="stage"><div id="frame"><div id="device">
${screens}
</div></div></div>
<div id="bar"><button id="dz-back" type="button" aria-label="Back">← Back</button><span class="dz-label" id="dz-label"></span><button id="dz-restart" type="button">Restart</button><span>Press H to show hotspots</span></div>
<script type="application/json" id="dz-flow">${scriptJson({ start: start.id, sizes })}</script>
<script>${RUNTIME_JS}</script>
</body>
</html>
`;
}

/**
 * One artboard as a bare page for rendering: the screen at its own size in the top-left corner, no
 * prototype bar, no scaling and no motion, so a screenshot at the artboard's size is the design
 * itself. Throws when the document has no such artboard.
 */
export function buildArtboardHtml(doc: DesignDocument, artboardId: string): string {
  const board = doc.artboards.find(candidate => candidate.id === artboardId);
  if (!board) throw new Error('Design has no such screen.');
  const motion = buildMotionCss(board.elements);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(board.name)}</title>
<style>${BASE_CSS}${motion}
html,body{overflow:hidden;${style({ background: board.background || '#ffffff' })}}
#stage{position:absolute;inset:0;display:block}
*{animation:none!important;transition:none!important}
</style>
</head>
<body>
<div id="stage">${renderScreen(board, true)}</div>
</body>
</html>
`;
}
