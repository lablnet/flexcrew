/**
 * Instant commands: a small, exact English (and some Spanish) grammar matched
 * before any model call.
 *
 *     open <app, folder or link>  -> open "<name>"
 *     scroll up|down [N]          -> scroll X Y 0 DY   (N notches of 3 lines, default 3)
 *     scroll down a page | page down | scroll up 2 pages | half a page
 *                                 -> scroll X Y 0 DY   (a page is 85% of the frame)
 *     next tab | previous tab     -> press control+tab | control+shift+tab
 *     zoom in | zoom out          -> press cmd+= | cmd+-  (control off macOS)
 *     find | go back | go forward | reload | new tab | undo  (browser only, except undo)
 *     press <chord> | click | double click | right click | type <text>
 *     again | a little more       -> within 15 s of a scroll, the same scroll (or half)
 *     another page                -> the same scroll again within 15 s, else one page down
 *
 * A match becomes ordinary command lines, which run through the same safety
 * rules and execution mode as lines a model wrote. Anything else, including a
 * phrase that only looks like one of these ("open settings and turn on dark
 * mode", "type a reply to Anna"), returns null and goes to the model. No model,
 * network or key is needed.
 */

import type { DesktopPlatform } from '../../../types/desktopControl.js';
import { parseCombo } from '../grammar/keys.js';
import { instantLink, openTargetError } from '../grammar/links.js';
import { charCount, isPrintable, quote } from '../grammar/text.js';
import { wordsPattern as word } from '../grammar/words.js';
import { GRAMMAR_LIMITS } from '../grammar/verbs.js';

export const INSTANT_LIMITS = {
  /** "again" and "a little more" repeat a scroll only this soon after it. */
  repeatWindowMs: 15_000,
  /** One scroll notch: 3 lines of 40 px in screenshot space. */
  notchPx: 120,
  defaultNotches: 3,
  maxNotches: 30,
  maxOpenNameChars: 60,
  /** A page scroll covers this much of the frame height, so some context stays. */
  pageFraction: 0.85,
  maxPages: 10,
} as const;

export type ShortcutName = 'find' | 'back' | 'forward' | 'reload' | 'new_tab' | 'undo';

/** What an instant request asks for. */
export type InstantIntent =
  | { kind: 'open'; text: string }
  | { kind: 'type'; text: string }
  | { kind: 'press'; keys: string[] }
  | { kind: 'click'; button: 'left' | 'right'; count: 1 | 2 }
  /** `dy` in pixels, or `pages` (signed, down > 0) turned into pixels by the frame height. */
  | { kind: 'scroll'; dy: number; pages: number }
  /** The last scroll again; `scale` 0.5 for "a little more". */
  | { kind: 'repeat'; dx: number; dy: number; scale: number };

/** The last scroll that ran in the session: time in ms and its amounts. */
export interface LastScroll {
  at: number;
  dx: number;
  dy: number;
}

export interface InstantContext {
  /** Platform the keys go to (macOS uses cmd, others control). */
  platform: DesktopPlatform;
  /** App that input goes to; browser shortcuts match only in a known browser. */
  app?: string | null;
  lastScroll?: LastScroll | null;
  /** Current time in ms, on the same clock as `lastScroll.at`. */
  now?: number;
}


/** Words that make a phrase a task for the model rather than an instant command. */
/** Words and marks that make a request a task rather than one plain name. */
export const TASKY = new RegExp(
  `${word('and|then|in|into|on|onto|to|with|for|from|at|about|after|before|until|so|that|which|if')}|[,;:!?]`,
  'iu',
);
const ARTICLE = new RegExp(`^${word('a|an|the|my|some|this|that|new')}`, 'iu');
const OPEN_NAME = /^[\p{L}\p{N}_ .'&+~/-]+$/u;
/** "please", "hey Flex Pilot" and the like at the start of a request. */
export const POLITE = /^(?:please\s+|hey\s+(?:flex\s+)?pilot[,\s]+|(?:flex\s+)?pilot[,\s]+|can you\s+|could you\s+)+/iu;
export const PLEASE_SUFFIX = /\splease[.!]*$/iu;
const SCROLL =
  /^scroll\s+(up|down)(?:\s+(?:by\s+)?(\d{1,3})(?:\s+(?:times|notches|steps|lines))?|\s+(a\s+(?:little\s+)?bit|a\s+little|a\s+lot|more))?$/iu;
const SPOKEN_NUMBERS: Readonly<Record<string, number>> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };
const PAGE_SCROLL =
  /^(?:scroll|go|move)\s+(up|down)\s+(?:by\s+)?(?:(half)\s+(?:a\s+|of\s+a\s+)?|(a|one|two|three|four|five|\d{1,2})\s+(?:full\s+|whole\s+|entire\s+)?)(?:page|screen)s?$/iu;
const PAGE_KEY = /^page\s+(up|down)$/iu;
const ANOTHER_PAGE = /^(?:another|one\s+more|next)\s+(?:full\s+)?(?:page|screen)$|^another(?:\s+one)?$/iu;
const TAB = /^(?:(?:go|switch)\s+to\s+)?(?:the\s+)?(next|previous|prev)\s+tab$/iu;
const ZOOM = /^zoom\s+(in|out)$/iu;
const CLICK = /^(?:(double|right)[\s-]+)?click(?:\s+(?:here|there|it|that))?$/iu;
const REPEAT =
  /^(?:(again|once\s+more|one\s+more\s+time|keep\s+going|keep\s+scrolling|scroll\s+more|more)|((?:a\s+)?(?:little|tiny|bit|wee)(?:\s+bit)?\s+more))$/iu;

/** Common app shortcuts by exact phrasing only; anything longer goes to the model. */
const SHORTCUT_PHRASES: Readonly<Record<ShortcutName, string>> = {
  find:
    'find|find\\s+(?:on|in)\\s+(?:this\\s+|the\\s+)?page|(?:open|show)\\s+(?:the\\s+)?find(?:\\s+bar)?' +
    '|search\\s+(?:on\\s+)?(?:this|the)\\s+page' +
    '|abr[ea]\\s+(?:la\\s+)?barra\\s+de\\s+b[uú]squeda|buscar\\s+en\\s+(?:la|esta)\\s+p[aá]gina',
  back: '(?:go\\s+)?back|go\\s+back\\s+a\\s+page|(?:ir\\s+)?atr[aá]s|vuelve\\s+atr[aá]s|volver(?:\\s+atr[aá]s)?|regresar',
  // A bare "forward" could mean forwarding an email.
  forward: 'go\\s+forward|(?:ir\\s+)?adelante|avanzar',
  reload:
    '(?:reload|refresh)(?:\\s+(?:the|this)\\s+page)?' +
    '|(?:recarga|recargar|actualiza|actualizar)(?:\\s+(?:la|esta)\\s+p[aá]gina)?',
  new_tab: '(?:open\\s+)?(?:a\\s+)?new\\s+tab|(?:abr[ea]\\s+)?(?:una\\s+)?nueva\\s+pesta[nñ]a',
  undo: 'undo(?:\\s+(?:that|it|this))?|deshac(?:er|e)(?:\\s+eso)?',
};
const SHORTCUT_NAMES = Object.keys(SHORTCUT_PHRASES) as ShortcutName[];
const SHORTCUT = new RegExp(`^(?:${SHORTCUT_NAMES.map((n) => `(?<${n}>${SHORTCUT_PHRASES[n]})`).join('|')})$`, 'iu');

/**
 * Keys that mean something else outside a browser: cmd+r is Run in Xcode and
 * Reply in Mail, cmd+[ outdents code. These match only when input goes to a
 * known browser; undo is global.
 */
export const BROWSER_ONLY_SHORTCUTS: ReadonlySet<ShortcutName> = new Set(['find', 'back', 'forward', 'reload', 'new_tab']);

const BROWSER_NAMES: ReadonlySet<string> = new Set([
  'chrome', 'msedge', 'edge', 'arc', 'orion', 'zen', 'zen browser', 'duckduckgo', 'librewolf', 'waterfox',
  'floorp', 'vivaldi', 'sigmaos', 'dia', 'comet', 'thorium', 'yandex', 'whale', 'naver whale', 'epiphany',
  'gnome web', 'konqueror',
]);
/** Families with channels and editions: "Google Chrome Canary", "Firefox Developer Edition". */
const BROWSER_FAMILY =
  /^(?:google\s+chrome|chromium|microsoft\s+edge|mozilla\s+firefox|firefox|safari|brave(?:\s+browser)?|opera)(?:\s.*)?$/u;

/** True when `app` (a reported or target app name) is a known web browser. */
export function isBrowser(app: string | null | undefined): boolean {
  if (typeof app !== 'string') return false;
  const name = app.trim().toLowerCase().replace(/\.exe$/u, '').trim();
  return BROWSER_NAMES.has(name) || BROWSER_FAMILY.test(name);
}

function shortcutKeys(name: ShortcutName, platform: DesktopPlatform): string[] {
  const mac = platform === 'darwin';
  if (name === 'back') return mac ? ['cmd', '['] : ['alt', 'left'];
  if (name === 'forward') return mac ? ['cmd', ']'] : ['alt', 'right'];
  const key = { find: 'f', reload: 'r', new_tab: 't', undo: 'z' }[name];
  return [mac ? 'cmd' : 'control', key];
}

/** The text inside one pair of quotes (straight or curly), or null. */
function quotedText(text: string): string | null {
  const s = text.trim();
  if (s.length < 2) return null;
  if (s[0] === s[s.length - 1] && (s[0] === '"' || s[0] === "'" || s[0] === '“')) return s.slice(1, -1);
  if (s[0] === '“' && s[s.length - 1] === '”') return s.slice(1, -1);
  return null;
}

function trimEndChars(text: string, chars: string): string {
  let end = text.length;
  while (end > 0 && chars.includes(text[end - 1])) end--;
  return text.slice(0, end);
}

function recentScroll(ctx: InstantContext): LastScroll | null {
  const last = ctx.lastScroll;
  if (!last || ctx.now === undefined) return null;
  const age = ctx.now - last.at;
  return age >= 0 && age <= INSTANT_LIMITS.repeatWindowMs && (last.dx || last.dy) ? last : null;
}

/** An `open` request whose target is a link ("open example.com"), or null. */
function matchOpenLink(request: string): InstantIntent | null {
  const m = /^open\s+(.+)$/isu.exec(request);
  if (!m) return null;
  const rest = m[1];
  const quoted = quotedText(rest);
  if (quoted === null && /\s/u.test(rest)) return null;
  let link = instantLink(quoted || rest);
  // A dictated sentence ends in a full stop: "Open Amazon.com." Retry a bare
  // name without one trailing period, keeping it only as an https link to a
  // real host. Paths, queries, fragments and quoted addresses keep the period.
  if (quoted === null && rest.endsWith('.') && !/[/#?]/.test(rest) && (link === null || !link.startsWith('https://'))) {
    const retry = instantLink(rest.slice(0, -1));
    if (retry?.startsWith('https://')) link = retry;
  }
  return link ? { kind: 'open', text: link } : null;
}

/**
 * The instant command `text` asks for, or null (send it to the model).
 * Pure: the caller supplies the platform, the target app and the last scroll.
 */
export function matchInstant(text: string, ctx: InstantContext): InstantIntent | null {
  if (typeof text !== 'string' || text.trim().includes('\n') || charCount(text) > GRAMMAR_LIMITS.maxTypeChars + 16) {
    return null;
  }
  // Before stripping sentence punctuation: a final dot may belong to an address.
  let request = text.trim().replace(POLITE, '');
  const please = PLEASE_SUFFIX.exec(request);
  if (please) {
    request = request.slice(0, please.index).trimEnd();
    if (request.endsWith(',')) request = request.slice(0, -1);
  }
  const link = matchOpenLink(request);
  if (link) return link;

  const s = trimEndChars(request.replace(/’/g, "'"), ' .!').trim();
  if (!s) return null;
  const low = s.toLowerCase();
  const verbMatch = /^(\S+)(?:\s+(.*))?$/su.exec(s);
  if (!verbMatch) return null;
  const verb = verbMatch[1].toLowerCase();
  const rest = (verbMatch[2] ?? '').trim();

  // Quoted words are text to act on, never a shortcut ("search 'undo'").
  if (!/["'“”‘«»]/u.test(s)) {
    const shortcut = SHORTCUT.exec(low.normalize('NFC').replace(/^[¡¿]+/u, '').trim());
    const name = shortcut?.groups && SHORTCUT_NAMES.find((n) => shortcut.groups?.[n] !== undefined);
    if (name) {
      // Outside a browser, not as anything else either: "open the find bar" is not `open "find bar"`.
      if (BROWSER_ONLY_SHORTCUTS.has(name) && !isBrowser(ctx.app)) return null;
      return { kind: 'press', keys: shortcutKeys(name, ctx.platform) };
    }
  }

  if (verb === 'type' && rest) return matchType(rest);
  if (verb === 'open' && rest) return matchOpenName(rest);
  return matchScroll(low, ctx) ?? matchKeysAndClicks(low, verb, rest, ctx);
}

function matchType(rest: string): InstantIntent | null {
  const quoted = quotedText(rest);
  // Unquoted text is literal only when it does not read like a task.
  if (quoted === null && (ARTICLE.test(rest) || TASKY.test(rest))) return null;
  const body = quoted ?? rest;
  if (!body || charCount(body) > GRAMMAR_LIMITS.maxTypeChars || body.includes('\n') || !isPrintable(body)) return null;
  return { kind: 'type', text: body };
}

const NOT_OPEN_NAMES: ReadonlySet<string> = new Set(['tab', 'window', 'it', 'this', 'that', 'up', 'a new tab', 'new tab']);

function matchOpenName(rest: string): InstantIntent | null {
  const name = rest
    .replace(/^(?:the|my)\s+/iu, '')
    .trim()
    .replace(/\s(?:app|application)$/iu, '')
    .trim()
    .replace(/\sfolder$/iu, '')
    .trim();
  if (
    !name ||
    charCount(name) > INSTANT_LIMITS.maxOpenNameChars ||
    name.split(/\s+/u).filter(Boolean).length > 4 ||
    !OPEN_NAME.test(name) ||
    ARTICLE.test(name) ||
    TASKY.test(name) ||
    NOT_OPEN_NAMES.has(name.toLowerCase())
  ) {
    return null;
  }
  return { kind: 'open', text: name };
}

function matchScroll(low: string, ctx: InstantContext): InstantIntent | null {
  const { notchPx, defaultNotches, maxNotches, maxPages } = INSTANT_LIMITS;
  let m = SCROLL.exec(low);
  if (m) {
    const sign = m[1] === 'down' ? 1 : -1;
    let notches: number = defaultNotches;
    if (m[2]) {
      notches = Number(m[2]);
      if (notches < 1 || notches > maxNotches) return null;
    } else if (m[3]) {
      notches = m[3].includes('lot') ? 8 : m[3] === 'more' ? defaultNotches : 1;
    }
    return { kind: 'scroll', dy: sign * notches * notchPx, pages: 0 };
  }
  m = PAGE_SCROLL.exec(low);
  if (m) {
    const sign = m[1] === 'down' ? 1 : -1;
    if (m[2]) return { kind: 'scroll', dy: 0, pages: sign * 0.5 };
    const count = SPOKEN_NUMBERS[m[3]] ?? Number(m[3]);
    return count >= 1 && count <= maxPages ? { kind: 'scroll', dy: 0, pages: sign * count } : null;
  }
  m = PAGE_KEY.exec(low);
  if (m) return { kind: 'scroll', dy: 0, pages: m[1] === 'down' ? 1 : -1 };
  if (ANOTHER_PAGE.test(low)) {
    const last = recentScroll(ctx);
    if (last) return { kind: 'repeat', dx: last.dx, dy: last.dy, scale: 1 };
    // A bare "another" means nothing without a scroll just before.
    if (low.startsWith('another') && !low.includes('page') && !low.includes('screen')) return null;
    return { kind: 'scroll', dy: 0, pages: 1 };
  }
  return null;
}

function matchKeysAndClicks(low: string, verb: string, rest: string, ctx: InstantContext): InstantIntent | null {
  let m = TAB.exec(low);
  if (m) return { kind: 'press', keys: m[1] === 'next' ? ['control', 'tab'] : ['control', 'shift', 'tab'] };
  m = ZOOM.exec(low);
  if (m) {
    const modifier = ctx.platform === 'darwin' ? 'cmd' : 'control';
    return { kind: 'press', keys: [modifier, m[1] === 'in' ? '=' : '-'] };
  }
  if (verb === 'press' && rest) {
    const chord = rest.replace(/^the\s+/iu, '').replace(/\s(?:key|keys)$/iu, '').trim();
    const words = chord.replace(/\+/g, ' ').split(/\s+/u).filter(Boolean);
    if (words.length === 0 || words.length > 5) return null;
    const keys = parseCombo(words.join('+'), ctx.platform);
    return keys ? { kind: 'press', keys } : null;
  }
  m = CLICK.exec(low);
  if (m) {
    if (m[1] === 'double') return { kind: 'click', button: 'left', count: 2 };
    return { kind: 'click', button: m[1] === 'right' ? 'right' : 'left', count: 1 };
  }
  m = REPEAT.exec(low);
  const last = m ? recentScroll(ctx) : null;
  if (m && last) return { kind: 'repeat', dx: last.dx, dy: last.dy, scale: m[2] ? 0.5 : 1 };
  return null;
}

export type InstantPlan = { ok: true; lines: string[] } | { ok: false; error: string };

export const INSTANT_CLICK_NEEDS_POINTER =
  'Point at what to click, then say “click”: the pointer is not over the screen Flex Pilot sees.';

/** `value` times `scale`, at least one 40 px line, same direction. */
function scaled(value: number, scale: number): number {
  if (!value) return 0;
  return Math.sign(value) * Math.max(40, Math.round(Math.abs(value) * scale));
}

/**
 * Command lines for `intent` on a frame of `width` x `height` pixels.
 * `pointer` is the user's pointer in frame pixels, or null when unknown or
 * outside the frame. Scrolls land at the pointer when known, else at the
 * centre; a click needs the pointer.
 */
export function planInstant(
  intent: InstantIntent,
  width: number,
  height: number,
  pointer: { x: number; y: number } | null = null,
): InstantPlan {
  if (!(width > 0 && height > 0)) return { ok: false, error: 'no screen frame yet' };
  const at = pointer && pointer.x >= 0 && pointer.x < width && pointer.y >= 0 && pointer.y < height ? pointer : null;
  const x = at ? at.x : Math.floor(width / 2);
  const y = at ? at.y : Math.floor(height / 2);
  switch (intent.kind) {
    case 'scroll': {
      const { notchPx, pageFraction } = INSTANT_LIMITS;
      const dy = intent.pages
        ? Math.sign(intent.pages) * Math.max(notchPx, Math.round(Math.abs(intent.pages) * height * pageFraction))
        : intent.dy;
      return { ok: true, lines: [`scroll ${x} ${y} 0 ${dy}`] };
    }
    case 'repeat':
      return { ok: true, lines: [`scroll ${x} ${y} ${scaled(intent.dx, intent.scale)} ${scaled(intent.dy, intent.scale)}`] };
    case 'press':
      return { ok: true, lines: [`press ${intent.keys.join('+')}`] };
    case 'type':
      return { ok: true, lines: [`type ${quote(intent.text)}`] };
    case 'open': {
      const error = openTargetError(intent.text);
      if (error) return { ok: false, error };
      if (charCount(intent.text) > GRAMMAR_LIMITS.maxOpenChars) {
        return { ok: false, error: `open address exceeds ${GRAMMAR_LIMITS.maxOpenChars} characters` };
      }
      return { ok: true, lines: [`open ${quote(intent.text)}`] };
    }
    case 'click':
      if (!at) return { ok: false, error: INSTANT_CLICK_NEEDS_POINTER };
      if (intent.count === 2) return { ok: true, lines: [`double ${x} ${y}`] };
      return { ok: true, lines: [`click ${x} ${y}` + (intent.button === 'right' ? ' right' : '')] };
  }
}
