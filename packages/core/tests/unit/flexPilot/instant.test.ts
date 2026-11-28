import { describe, expect, it } from 'vitest';
import {
  INSTANT_CLICK_NEEDS_POINTER,
  OPEN_SCHEME_REFUSED,
  TOP_LEVEL_DOMAINS,
  instantLink,
  isBrowser,
  matchInstant,
  parseLine,
  planInstant,
  quote,
  type InstantContext,
  type InstantIntent,
} from '../../../src/services/flexPilot/index.js';
import type { DesktopPlatform } from '../../../src/types/desktopControl.js';

const MAC: InstantContext = { platform: 'darwin' };
const match = (text: string, ctx: Partial<InstantContext> = {}) => matchInstant(text, { ...MAC, ...ctx });

function lines(intent: InstantIntent | null, width = 640, height = 400, pointer: { x: number; y: number } | null = null) {
  if (!intent) throw new Error('expected a match');
  const plan = planInstant(intent, width, height, pointer);
  if (!plan.ok) throw new Error(plan.error);
  return plan.lines;
}

describe('instant grammar: reference vectors', () => {
  it.each<[string, Partial<Record<string, unknown>>]>([
    ['scroll down', { kind: 'scroll', dy: 360 }],
    ['Scroll up 5', { kind: 'scroll', dy: -600 }],
    ['scroll down by 2 notches', { kind: 'scroll', dy: 240 }],
    ['scroll down a bit', { kind: 'scroll', dy: 120 }],
    ['scroll up a lot', { kind: 'scroll', dy: -960 }],
    ['please scroll down.', { kind: 'scroll', dy: 360 }],
    ['Scroll down a full page', { kind: 'scroll', pages: 1, dy: 0 }],
    ['scroll down a page', { kind: 'scroll', pages: 1 }],
    ['scroll up one whole screen', { kind: 'scroll', pages: -1 }],
    ['scroll down 2 pages', { kind: 'scroll', pages: 2 }],
    ['scroll down three pages', { kind: 'scroll', pages: 3 }],
    ['scroll up half a page', { kind: 'scroll', pages: -0.5 }],
    ['page down', { kind: 'scroll', pages: 1 }],
    ['Page up.', { kind: 'scroll', pages: -1 }],
    ['Another page, please', { kind: 'scroll', pages: 1 }],
    ['one more page', { kind: 'scroll', pages: 1 }],
    ['next tab', { kind: 'press', keys: ['control', 'tab'] }],
    ['go to the previous tab', { kind: 'press', keys: ['control', 'shift', 'tab'] }],
    ['zoom in', { kind: 'press', keys: ['cmd', '='] }],
    ['zoom out', { kind: 'press', keys: ['cmd', '-'] }],
    ['press cmd+t', { kind: 'press', keys: ['cmd', 't'] }],
    ['press\tcmd+t', { kind: 'press', keys: ['cmd', 't'] }],
    ['press cmd+t', { kind: 'press', keys: ['cmd', 't'] }],
    ['press command shift t', { kind: 'press', keys: ['cmd', 'shift', 't'] }],
    ['press return', { kind: 'press', keys: ['return'] }],
    ['click', { kind: 'click', count: 1, button: 'left' }],
    ['double click', { kind: 'click', count: 2 }],
    ['double\tclick', { kind: 'click', count: 2 }],
    ['right-click here', { kind: 'click', button: 'right' }],
    ['right click', { kind: 'click', button: 'right' }],
    ['double  click', { kind: 'click', count: 2 }],
    ['right \t click', { kind: 'click', button: 'right' }],
    ['double   click', { kind: 'click', count: 2 }],
    ['right click', { kind: 'click', button: 'right' }],
    ['type hello world', { kind: 'type', text: 'hello world' }],
    ['type "see you at 5, ok"', { kind: 'type', text: 'see you at 5, ok' }],
    ['type\thello', { kind: 'type', text: 'hello' }],
    ['open Safari', { kind: 'open', text: 'Safari' }],
    ['open Safari', { kind: 'open', text: 'Safari' }],
    ['open the Downloads folder', { kind: 'open', text: 'Downloads' }],
    ['open System Settings', { kind: 'open', text: 'System Settings' }],
    ['open ~/Projects', { kind: 'open', text: '~/Projects' }],
    ['hey pilot, scroll down', { kind: 'scroll', dy: 360 }],
  ])('matches %j', (text, expected) => {
    expect(match(text)).toMatchObject(expected);
  });

  it.each([
    'find the cheapest flight to Lisbon',
    'open settings and turn on dark mode',
    'open the file in Preview',
    'type a reply to Anna',
    'type thanks, see you then',
    'press the blue button',
    'scroll down and click buy',
    'scroll down 500',
    'click the Send button',
    'again',
    'a little more',
    '',
    '   ',
    'type',
    'open',
    'open tab',
    'line one\nline two',
  ])('sends %j to the model', (text) => {
    expect(match(text)).toBeNull();
  });

  it.each([' \t ', ' '.repeat(600)])('strips only the separators of trailing words', (gap) => {
    expect(match(`open my Rain  Notes${gap}APP,${gap}Please.!`)).toEqual({ kind: 'open', text: 'Rain  Notes' });
    expect(match(`open the Downloads${gap}folder${gap}application`)).toEqual({ kind: 'open', text: 'Downloads' });
    expect(match(`press the ctrl+t${gap}keys${gap}please`)).toEqual({ kind: 'press', keys: ['control', 't'] });
    expect(match(`type "hello  there"${gap}please`)).toEqual({ kind: 'type', text: 'hello  there' });
    expect(match(`scroll down,,${gap}please!`)).toBeNull();
  });

  it('handles long padded requests promptly', () => {
    const gap = ' '.repeat(1900);
    const start = performance.now();
    expect(match(`type "A${gap}B"`)).toEqual({ kind: 'type', text: `A${gap}B` });
    expect(match(`press ctrl${gap}t`)).toEqual({ kind: 'press', keys: ['control', 't'] });
    expect(match(`open Downloads${gap}folder`)).toEqual({ kind: 'open', text: 'Downloads' });
    expect(match(`open Notes${gap}and type hello`)).toBeNull();
    expect(match(`scroll down,${gap}please continue`)).toBeNull();
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('repeats a scroll only within 15 s of it', () => {
    const lastScroll = { at: 100_000, dx: 0, dy: 360 };
    const again = match('again', { lastScroll, now: 114_900 });
    expect(again).toMatchObject({ kind: 'repeat', scale: 1 });
    const more = match('a little more', { lastScroll, now: 101_000 });
    expect(more).toMatchObject({ kind: 'repeat', scale: 0.5 });
    expect(lines(more, 200, 100)).toEqual(['scroll 100 50 0 180']);
    expect(lines(again, 200, 100)).toEqual(['scroll 100 50 0 360']);
    expect(match('again', { lastScroll, now: 115_100 })).toBeNull();
    expect(match('again', { lastScroll, now: 99_000 })).toBeNull();
    expect(match('keep going', { lastScroll: { at: 0, dx: 0, dy: -120 }, now: 3000 })).toMatchObject({ dy: -120 });
    expect(lines(match('a bit more', { lastScroll: { at: 0, dx: 0, dy: -40 }, now: 1000 }), 10, 10)).toEqual(['scroll 5 5 0 -40']);
  });

  it('makes a page most of the frame height and repeats it', () => {
    expect(lines(match('Scroll down a full page'), 1280, 800)).toEqual(['scroll 640 400 0 680']);
    expect(lines(match('scroll up 2 pages'), 1280, 800)).toEqual(['scroll 640 400 0 -1360']);
    expect(lines(match('scroll down half a page'), 1280, 800, { x: 10, y: 20 })).toEqual(['scroll 10 20 0 340']);
    const up = match('Another page, please', { lastScroll: { at: 100_000, dx: 0, dy: -680 }, now: 105_000 });
    expect(up?.kind).toBe('repeat');
    expect(lines(up, 1280, 800)).toEqual(['scroll 640 400 0 -680']);
    expect(match('another page', { lastScroll: { at: 100_000, dx: 0, dy: -680 }, now: 130_000 })).toMatchObject({ kind: 'scroll', pages: 1 });
    expect(match('another one', { lastScroll: { at: 100_000, dx: 0, dy: 680 }, now: 101_000 })?.kind).toBe('repeat');
    for (const text of ['another', 'another one', 'scroll down 40 pages', 'scroll down a page and click the link', 'go to the next page of results', 'another tab']) {
      expect(match(text), text).toBeNull();
    }
  });

  it('plans lines that parse as commands', () => {
    const planned = ['scroll down', 'next tab', 'zoom in', 'press cmd+t', 'type hi', 'open Safari'].flatMap((t) => lines(match(t)));
    expect(planned).toEqual(['scroll 320 200 0 360', 'press control+tab', 'press cmd+=', 'press cmd+t', 'type "hi"', 'open "Safari"']);
    for (const line of planned) expect(parseLine(line, { width: 640, height: 400 })?.kind).toBe('command');
    const click = match('click');
    expect(lines(click, 640, 400, { x: 10, y: 20 })).toEqual(['click 10 20']);
    expect(lines(match('right click'), 640, 400, { x: 10, y: 20 })).toEqual(['click 10 20 right']);
    expect(lines(match('double click'), 640, 400, { x: 10, y: 20 })).toEqual(['double 10 20']);
    expect(planInstant(click as InstantIntent, 640, 400, null)).toEqual({ ok: false, error: INSTANT_CLICK_NEEDS_POINTER });
    expect(planInstant(click as InstantIntent, 640, 400, { x: 700, y: 20 }).ok).toBe(false);
    expect(lines(match('scroll up'), 640, 400, { x: 5, y: 6 })).toEqual(['scroll 5 6 0 -360']);
    expect(planInstant({ kind: 'scroll', dy: 120, pages: 0 }, 0, 400)).toEqual({ ok: false, error: 'no screen frame yet' });
  });

  it('uses control for zoom off macOS', () => {
    expect(match('zoom in', { platform: 'win32' })).toEqual({ kind: 'press', keys: ['control', '='] });
    expect(match('zoom out', { platform: 'linux' })).toEqual({ kind: 'press', keys: ['control', '-'] });
  });
});

describe('instant links: reference vectors', () => {
  it.each([
    ['open example.com', 'https://example.com'],
    ['Open Amazon.com.', 'https://Amazon.com'],
    ['please open example.org:8443.', 'https://example.org:8443'],
    ['Open github.com/trending', 'https://github.com/trending'],
    ['please open "example.com/path?q=one&sort=two#top"', 'https://example.com/path?q=one&sort=two#top'],
    ['open http://example.org:8080/a', 'http://example.org:8080/a'],
    ['open https://example.org/a!', 'https://example.org/a!'],
    ['open HTTPS://example.org', 'HTTPS://example.org'],
    ['open example.org:8443/path', 'https://example.org:8443/path'],
    ['open mailto:me@example.org?subject=Hi%20there&body=Hello', 'mailto:me@example.org?subject=Hi%20there&body=Hello'],
  ])('%j opens %j as one parsed command', (request, address) => {
    expect(lines(match(request))).toEqual([`open ${quote(address)}`]);
    expect(parseLine(`open ${quote(address)}`)).toMatchObject({ kind: 'command', args: { text: address } });
  });

  it.each(['file:///tmp/test', 'ftp://example.org', 'custom:abc', 'data:text/plain,hello'])('refuses %j instantly, never via a planner', (address) => {
    const intent = match(`open ${address}`);
    expect(intent).not.toBeNull();
    expect(planInstant(intent as InstantIntent, 640, 400)).toEqual({ ok: false, error: OPEN_SCHEME_REFUSED });
  });

  it('keeps app, folder and longer-task meanings', () => {
    for (const name of ['Safari.app', 'com.apple.Safari', 'README.md', 'Downloads', '~/example.com', '/tmp/example.org']) {
      expect(match(`open ${name}`)).toEqual({ kind: 'open', text: name });
    }
    expect(match('open example.com and find the docs')).toBeNull();
  });

  it('strips one dictated full stop only from a bare host', () => {
    expect(match('open "example.com."')).toBeNull();
    expect(match('open example.com/path.')).toEqual({ kind: 'open', text: 'https://example.com/path.' });
    expect(match('open Safari.app.')).toEqual({ kind: 'open', text: 'Safari.app' });
    expect(match('open Notes.')).toEqual({ kind: 'open', text: 'Notes' });
    expect(match('Open Notes.')).toEqual({ kind: 'open', text: 'Notes' });
    expect(match('open Notes.app.')).toEqual({ kind: 'open', text: 'Notes.app' });
    expect(match('open com.apple.Notes.')).toEqual({ kind: 'open', text: 'com.apple.Notes' });
    expect(match('open news.bbc.co.uk.')).toEqual({ kind: 'open', text: 'https://news.bbc.co.uk' });
    expect((match('open Amazon.com..') as { text: string }).text.startsWith('https://')).toBe(false);
    expect((match('open example.com!') as { text: string }).text.startsWith('https://')).toBe(false);
    for (const name of ['budget.csv', 'notes.notatld', 'photo.heic']) {
      expect(match(`open ${name}.`)).toEqual({ kind: 'open', text: name });
      expect(match(`open ${name}`)).toEqual({ kind: 'open', text: name });
    }
    expect(match('open http://example.com.')).toEqual({ kind: 'open', text: 'http://example.com.' });
  });

  it('uses the IANA root zone', () => {
    for (const tld of ['com', 'org', 'io', 'uk', 'de', 'dev', 'app']) expect(TOP_LEVEL_DOMAINS.has(tld)).toBe(true);
    for (const fake of ['csv', 'notatld', 'heic', 'local', 'localhost']) expect(TOP_LEVEL_DOMAINS.has(fake)).toBe(false);
    expect(TOP_LEVEL_DOMAINS.size).toBeGreaterThan(1000);
    for (const tld of TOP_LEVEL_DOMAINS) expect(tld).toMatch(/^[a-z]+$/);
    expect(instantLink('Notes')).toBeNull();
  });
});

describe('browser-only shortcuts: reference vectors', () => {
  const browserPhrases = ['Open the find bar.', 'find', 'go back', 'go forward', 'reload', 'refresh', 'new tab', 'atrás'];
  const notBrowsers = ['Xcode', 'Mail', 'Visual Studio Code', 'Code', 'Cursor', 'Sublime Text', 'code.exe', 'Outlook', 'Finder', 'Arcade', '', null];
  const browsers = [
    'Safari', 'Safari Technology Preview', 'Google Chrome', 'Google Chrome Canary', 'chrome.exe', 'Chromium', 'Firefox',
    'Firefox Developer Edition', 'firefox', 'Microsoft Edge', 'msedge.exe', 'Arc', 'Brave Browser', 'Opera', 'Vivaldi', 'Orion', 'Zen',
  ];
  const platforms: DesktopPlatform[] = ['darwin', 'win32', 'linux'];

  it('sends browser shortcuts to the model outside a browser', () => {
    for (const platform of platforms) {
      for (const app of notBrowsers) {
        for (const text of browserPhrases) expect(match(text, { platform, app }), `${app} ${text}`).toBeNull();
      }
    }
  });

  it.each(browsers)('runs browser shortcuts locally in %s', (app) => {
    expect(isBrowser(app)).toBe(true);
    expect(match('reload', { app })).toEqual({ kind: 'press', keys: ['cmd', 'r'] });
    expect(match('go back', { platform: 'win32', app })).toEqual({ kind: 'press', keys: ['alt', 'left'] });
  });

  it('keeps undo global', () => {
    for (const app of ['Xcode', 'Mail', null]) {
      expect(match('undo', { app })).toEqual({ kind: 'press', keys: ['cmd', 'z'] });
      expect(match('deshacer', { platform: 'win32', app })).toEqual({ kind: 'press', keys: ['control', 'z'] });
    }
  });

  it('never opens the find bar as an app', () => {
    for (const app of ['Xcode', null]) expect(match('open the find bar', { app })).toBeNull();
  });

  const MAC_KEYS = { find: ['cmd', 'f'], back: ['cmd', '['], forward: ['cmd', ']'], reload: ['cmd', 'r'], new_tab: ['cmd', 't'], undo: ['cmd', 'z'] };
  const OTHER_KEYS = { find: ['control', 'f'], back: ['alt', 'left'], forward: ['alt', 'right'], reload: ['control', 'r'], new_tab: ['control', 't'], undo: ['control', 'z'] };
  it.each<[string, keyof typeof MAC_KEYS | null]>([
    ['Open the find bar.', 'find'], ['find', 'find'], ['Find on this page', 'find'], ['search this page', 'find'],
    ['show find', 'find'], ['Abre la barra de búsqueda', 'find'], ['abre la barra de busqueda', 'find'],
    ['buscar en esta página', 'find'], ['Go back', 'back'], ['back', 'back'], ['Atrás', 'back'], ['atras', 'back'],
    ['volver atrás', 'back'], ['go forward', 'forward'], ['adelante', 'forward'], ['Reload the page', 'reload'],
    ['refresh', 'reload'], ['Recarga la página', 'reload'], ['actualizar', 'reload'], ['New tab', 'new_tab'],
    ['open a new tab', 'new_tab'], ['Nueva pestaña', 'new_tab'], ['abre una nueva pestana', 'new_tab'],
    ['undo', 'undo'], ['Undo that, please', 'undo'], ['Deshacer', 'undo'], ['¡Deshaz eso!', null],
  ])('maps %j to one chord per platform', (text, name) => {
    const mac = match(text, { app: 'Safari' });
    const win = match(text, { platform: 'win32', app: 'chrome.exe' });
    if (name === null) {
      expect(mac).toBeNull();
      expect(win).toBeNull();
      return;
    }
    expect(mac).toEqual({ kind: 'press', keys: MAC_KEYS[name] });
    expect(win).toEqual({ kind: 'press', keys: OTHER_KEYS[name] });
    expect(match(text, { platform: 'linux', app: 'Firefox' })).toEqual({ kind: 'press', keys: OTHER_KEYS[name] });
  });

  it('matches decomposed accents from dictation', () => {
    expect(match('atrás', { app: 'Safari' })).toEqual({ kind: 'press', keys: ['cmd', '['] });
  });

  it.each([
    'find Jev on this page', 'find the cheapest flight to Lisbon', 'go back to the inbox', 'go back and close it',
    'undo the last three edits', 'forward', 'forward this to Anna', 'reload the app', 'new tab with gmail', '"undo"',
    "search 'this page'", '“go back”', '¿Puedes volver atrás?', 'busca Jev en esta página',
  ])('sends ambiguous, quoted or longer %j to the model', (text) => {
    expect(match(text, { app: 'Safari' })).toBeNull();
  });
});
