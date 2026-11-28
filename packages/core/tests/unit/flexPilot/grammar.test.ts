import { describe, expect, it } from 'vitest';
import {
  GUIDE_REFUSAL,
  GUIDE_VERBS,
  LineParser,
  MUTATING_VERBS,
  OPEN_INVALID_URL,
  OPEN_SCHEME_REFUSED,
  coordinateSpaceForModel,
  describeCommand,
  elementNames,
  gridToPixel,
  isPilotMode,
  modeNeedsDriveConsent,
  modePostsInput,
  modeRefusal,
  normalizeKey,
  openTargetError,
  parseAll,
  parseCombo,
  parseLine,
  quote,
  roundHalfEven,
  unquote,
  type ParseLineOptions,
  type ParsedLine,
  type PilotCommand,
  type PilotElement,
  type PilotElementTable,
} from '../../../src/services/flexPilot/index.js';

function cmd(line: string, options?: ParseLineOptions): PilotCommand {
  const parsed = parseLine(line, options);
  if (parsed?.kind !== 'command') throw new Error(`expected a command for ${line}, got ${JSON.stringify(parsed)}`);
  return parsed;
}

function rejected(line: string, options?: ParseLineOptions): string {
  const parsed = parseLine(line, options);
  if (parsed?.kind !== 'rejected') throw new Error(`expected a rejection for ${line}, got ${JSON.stringify(parsed)}`);
  return parsed.reason;
}

function table(entries: Record<number, PilotElement>, id = 't1'): PilotElementTable {
  return { get: (n) => entries[n], table: id };
}

const verbs = (lines: ParsedLine[]) => lines.map((l) => (l.kind === 'command' ? l.verb : `!${l.reason}`));

describe('Flex Pilot modes', () => {
  it('knows exactly the four wire modes', () => {
    for (const mode of ['dry-run', 'background', 'drive', 'guide']) expect(isPilotMode(mode)).toBe(true);
    for (const other of ['act', 'Drive', '', null, 3]) expect(isPilotMode(other)).toBe(false);
  });

  it('only background and drive post input; only drive needs consent', () => {
    expect([modePostsInput('dry-run'), modePostsInput('background'), modePostsInput('drive'), modePostsInput('guide')])
      .toEqual([false, true, true, false]);
    expect(modeNeedsDriveConsent('drive')).toBe(true);
    expect(modeNeedsDriveConsent('background')).toBe(false);
  });

  it('Guide refuses every acting verb and lets showing verbs through', () => {
    for (const verb of MUTATING_VERBS) expect(modeRefusal('guide', verb)).toBe(GUIDE_REFUSAL);
    for (const verb of GUIDE_VERBS) expect(modeRefusal('guide', verb)).toBeNull();
    expect(modeRefusal('guide', 'open')).toBe(GUIDE_REFUSAL);
    expect(modeRefusal('dry-run', 'click')).toBeNull();
    expect(modeRefusal('background', 'type')).toBeNull();
  });

  it('no verb is both mutating and allowed in Guide', () => {
    for (const verb of MUTATING_VERBS) expect(GUIDE_VERBS.has(verb)).toBe(false);
  });
});

describe('keys', () => {
  it('normalizes names and aliases', () => {
    expect(normalizeKey('Enter')).toBe('return');
    expect(normalizeKey('⌘')).toBe('cmd');
    expect(normalizeKey('Ctrl')).toBe('control');
    expect(normalizeKey('A')).toBe('a');
    expect(normalizeKey('notakey')).toBeNull();
    expect(normalizeKey('  ')).toBeNull();
    expect(normalizeKey('constructor')).toBeNull();
  });

  it('reads Delete as forward delete only on Windows', () => {
    expect(normalizeKey('delete', 'darwin')).toBe('delete');
    expect(normalizeKey('delete', 'win32')).toBe('forwarddelete');
    expect(normalizeKey('backspace', 'win32')).toBe('delete');
  });

  it('parses combos, including the plus key', () => {
    expect(parseCombo('cmd+shift+t')).toEqual(['cmd', 'shift', 't']);
    expect(parseCombo('cmd++')).toEqual(['cmd', '+']);
    expect(parseCombo('cmd + l')).toEqual(['cmd', 'l']);
    expect(parseCombo('+')).toBeNull();
    expect(parseCombo('cmd+')).toBeNull();
    expect(parseCombo('cmd+notakey')).toBeNull();
  });
});

describe('text helpers', () => {
  it('quote and unquote round-trip', () => {
    for (const text of ['plain', 'say "hi"', 'line\nbreak\ttab', 'back\\slash']) {
      expect(unquote(quote(text))).toBe(text);
    }
    expect(unquote('"keep \\q"')).toBe('keep \\q');
  });

  it('rounds half to even like the reference', () => {
    expect([0.5, 1.5, 2.5, 3.5, -0.5, -1.5, 10.6, 20.2].map(roundHalfEven)).toEqual([0, 2, 2, 4, 0, -2, 11, 20]);
  });
});

describe('parseLine: reference vectors', () => {
  it('bounds numbers', () => {
    for (const prefix of ['wait ', 'click 0 0 x', 'task activate ', 'scroll 0 0 0 ']) {
      expect(parseLine(prefix + '9'.repeat(5000))?.kind).toBe('rejected');
    }
    expect(cmd('move 2.5 3.5').args).toEqual({ x: 2, y: 4 });
  });

  it('rejects cut-off quoted text', () => {
    for (const line of ['type "rm -rf ~/Doc', 'say "half', "type 'x", 'type "', 'done "all good', 'task add "x']) {
      expect(rejected(line)).toContain('unterminated');
    }
    expect(cmd('type "say \\"hi\\""').args).toEqual({ text: 'say "hi"' });
    expect(cmd("say 'it's fine'").args).toEqual({ text: "it's fine" });
    expect(cmd("say don't stop").args).toEqual({ text: "don't stop" });
  });

  it('parses the basic verbs', () => {
    expect(cmd('move 10 20').args).toEqual({ x: 10, y: 20 });
    expect(cmd('click 5 6').args).toEqual({ x: 5, y: 6, button: 'left', count: 1 });
    expect(cmd('click 5 6 right x2').args).toEqual({ x: 5, y: 6, button: 'right', count: 2 });
    expect(cmd('double 1 2').verb).toBe('double');
    expect(cmd('drag 1 2 3 4').args).toEqual({ x1: 1, y1: 2, x2: 3, y2: 4 });
    expect(cmd('scroll 100 200 0 300').args).toEqual({ x: 100, y: 200, dx: 0, dy: 300 });
    expect(cmd('type "hello world"').args).toEqual({ text: 'hello world' });
    expect(cmd('press cmd+shift+t').args).toEqual({ keys: ['cmd', 'shift', 't'] });
    expect(cmd('press Enter').args).toEqual({ keys: ['return'] });
    expect(cmd('hold shift').args).toEqual({ key: 'shift', modifier: true });
    expect(cmd('release shift').args).toMatchObject({ key: 'shift' });
    expect(cmd('wait 250').args).toEqual({ ms: 250 });
    expect(cmd('inspect 1 2 30 40').args).toEqual({ x: 1, y: 2, w: 30, h: 40 });
    expect(cmd('say "on it"').args).toEqual({ text: 'on it' });
    expect(cmd('done "searched"').args).toEqual({ text: 'searched' });
    expect(cmd('note "remember"').args).toEqual({ text: 'remember' });
    expect(cmd('task add "buy milk"').args).toEqual({ op: 'add', text: 'buy milk' });
    expect(cmd('task activate 3').args).toEqual({ op: 'activate', id: 3 });
    expect(cmd('task done 3').args).toEqual({ op: 'done', id: 3 });
  });

  it('accepts lenient forms', () => {
    expect(cmd('- click 10, 20').args).toMatchObject({ x: 10 });
    expect(cmd('1. click(10, 20)').args).toMatchObject({ y: 20 });
    expect(cmd('`press cmd+l`').args).toEqual({ keys: ['cmd', 'l'] });
    expect(cmd('click 10.6 20.2').args).toEqual({ x: 11, y: 20, button: 'left', count: 1 });
    expect(cmd('type “smart quotes”').args).toEqual({ text: 'smart quotes' });
    expect(cmd('type "line\\nbreak \\"q\\""').args).toEqual({ text: 'line\nbreak "q"' });
    expect(cmd('press cmd + l').args).toEqual({ keys: ['cmd', 'l'] });
    expect(cmd('hotkey cmd+t').verb).toBe('press');
    expect(cmd('doubleclick 3 4').verb).toBe('double');
  });

  it('ignores prose', () => {
    for (const line of ['I will open the browser now.', 'Move the mouse to the search box', 'Type the query into the box', '', '# comment', '// note']) {
      expect(parseLine(line)).toBeNull();
    }
  });

  it('rejects malformed commands', () => {
    for (const line of ['click 10', 'press cmd+notakey', 'wait 999999', 'click 1 2 sideways', 'task activate abc', 'type ""']) {
      expect(parseLine(line)?.kind).toBe('rejected');
    }
    expect(parseLine('click 2000 10', { width: 1280, height: 800 })?.kind).toBe('rejected');
  });
});

describe('parseLine: further edges', () => {
  it('checks bounds against the frame and refuses negatives without one', () => {
    expect(rejected('click 1280 10', { width: 1280, height: 800 })).toContain('outside screenshot');
    expect(cmd('click 1279 799', { width: 1280, height: 800 }).args).toMatchObject({ x: 1279, y: 799 });
    expect(rejected('move -1 5')).toContain('outside screenshot');
    expect(rejected('drag 1 2 3 9000', { width: 100, height: 100 })).toContain('outside');
  });

  it('handles right-click aliases, mouse holds and release all', () => {
    expect(cmd('rightclick 4 5').args).toMatchObject({ button: 'right' });
    expect(cmd('hold mouse').args).toEqual({ key: 'mouse', button: 'left', modifier: false });
    expect(cmd('release mouse right').args).toEqual({ key: 'mouse', button: 'right', modifier: false });
    expect(rejected('hold mouse sideways')).toContain('mouse button');
    expect(cmd('release all').args).toEqual({ key: 'all' });
    expect(rejected('hold all')).toContain('unknown key');
  });

  it('limits waits, copies, texts and task ids', () => {
    expect(cmd('wait 10000').args).toEqual({ ms: 10000 });
    expect(rejected('wait 10001')).toContain('0-10000');
    expect(rejected('copy 0 0 7 20')).toContain('at least 8');
    expect(cmd('copy 0 0 8 8').verb).toBe('copy');
    expect(rejected('inspect 0 0 0 5')).toContain('positive');
    expect(rejected(`type "${'a'.repeat(2001)}"`)).toContain('longer than 2000');
    expect(cmd(`type "${'😀'.repeat(2000)}"`).verb).toBe('type');
    expect(rejected('task done 99999999999999999')).toContain('numeric ID');
  });

  it('treats a verb glued to a non-ASCII letter as prose', () => {
    expect(parseLine('clické 1 2')).toBeNull();
  });

  it('keeps open to apps, folders, web links and plain mail drafts', () => {
    expect(cmd('open "Safari"').args).toEqual({ text: 'Safari' });
    expect(cmd('open "https://example.org/a"').args).toEqual({ text: 'https://example.org/a' });
    expect(rejected('open "file:///etc/passwd"')).toBe(OPEN_SCHEME_REFUSED);
    expect(rejected('open "javascript:alert(1)"')).toBe(OPEN_SCHEME_REFUSED);
    expect(rejected(`open "${'x'.repeat(201)}"`)).toContain('1-200');
  });

  it('validates a point instruction for the pointer lane', () => {
    expect(cmd('point "Click the Apply button"').args).toEqual({ text: 'Click the Apply button' });
    expect(rejected('point "bad\u0007bell"')).toContain('printable');
  });

  it('parses Guide points with optional labels', () => {
    expect(cmd('point 10 20 "Search here"').args).toEqual({ x: 10, y: 20, label: 'Search here' });
    expect(cmd('point 10, 20').args).toEqual({ x: 10, y: 20, label: '' });
    expect(cmd('point 10 20: "  spaced   out  "').args).toMatchObject({ label: 'spaced out' });
    expect(rejected('point 10 20 unquoted')).toContain('optional quoted label');
    expect(rejected(`point 1 2 "${'l'.repeat(121)}"`)).toContain('optional quoted label');
  });
});

describe('element lines', () => {
  const elements = table({
    3: { role: 'AXButton', title: 'Send' },
    4: { role: 'AXTextField', placeholder: 'Search' },
    5: { role: 'AXButton', title: 'Delete', enabled: false },
    6: { role: 'AXButton', id: 'delete-button', title: '🗑' },
    7: { role: 'AXImage', ancestor: 'Message actions' },
  });

  it('acts on elements from the table, with canonical lines', () => {
    const press = cmd('click #3', { elements });
    expect(press.verb).toBe('el_press');
    expect(press.raw).toBe('press #3');
    expect(press.source).toBe('click #3');
    expect(press.args).toMatchObject({ el: 3, table: 't1' });
    expect(describeCommand(press)).toBe('press #3 (button "Send")');
    const typed = cmd('type #4: "milk"', { elements });
    expect(typed.verb).toBe('el_type');
    expect(typed.raw).toBe('type #4 "milk"');
    expect(cmd('focus #4', { elements }).verb).toBe('el_focus');
    expect(cmd('point #4', { elements }).args).toMatchObject({ label: 'Search' });
    expect(cmd('point #4 "Type here"', { elements }).raw).toBe('point #4 "Type here"');
  });

  it('refuses element lines without a table, for unknown ids and for disabled targets', () => {
    expect(rejected('press #3')).toContain('no element table');
    expect(rejected('press #99', { elements })).toContain('no element #99');
    expect(rejected('press #0', { elements })).toContain('no element #0');
    expect(rejected('press #5', { elements })).toContain('disabled');
    expect(cmd('focus #5', { elements }).verb).toBe('el_focus');
    expect(rejected('press #3 twice', { elements })).toContain('no options');
    expect(rejected('rightclick #3', { elements })).toContain('no options');
    expect(rejected('type #4 milk', { elements })).toContain('quoted text');
    expect(rejected('focus', { elements })).toContain('needs #N');
    expect(rejected('press #1234567', { elements })).toContain('needs #N');
  });

  it('names elements by every name they go by', () => {
    expect(elementNames({ title: '🗑', id: 'delete-button' })).toEqual(['🗑', 'delete-button']);
    expect(elementNames({ ancestor: 'Message actions' })).toEqual(['Message actions']);
    const pressed = cmd('press #7', { elements });
    expect(describeCommand(pressed)).toBe('press #7 (image in "Message actions")');
  });
});

describe('LineParser', () => {
  it('emits only complete lines', () => {
    const p = new LineParser({ width: 1280, height: 800 });
    expect(p.feed('click 1')).toEqual([]);
    expect(p.feed('0 20\npre')).toHaveLength(1);
    expect(p.pending).toBe('pre');
    expect(verbs(p.feed('ss return\ntype "a'))).toEqual(['press']);
    const out = p.feed('b"\n');
    expect(out[0]).toMatchObject({ verb: 'type', args: { text: 'ab' } });
    expect(p.flush()).toEqual([]);
  });

  it('handles code fences, indexes and flush', () => {
    const out = parseAll('```\nclick 1 2\npress return\n```\ndone "ok"');
    expect(verbs(out)).toEqual(['click', 'press', 'done']);
    expect(out.map((l) => l.index)).toEqual([0, 1, 2]);
    expect(verbs(parseAll('```text\nclick 1 2\n```'))).toEqual(['click']);
    expect(verbs(parseAll('```click 1 2```'))).toEqual(['click']);
  });

  it('keeps prose for feedback', () => {
    const p = new LineParser();
    p.feed('Let me look.\nclick 1 2\n');
    expect(p.prose).toEqual(['Let me look.']);
  });

  it('converts 0-1000 grid lines to frame pixels and keeps scroll amounts', () => {
    const out = parseAll('click 500 500\nscroll 1000 0 0 300\ninspect 0 0 500 500\npoint 999 999 "x"', {
      space: 'norm1000',
      width: 1280,
      height: 800,
    });
    expect(out[0]).toMatchObject({ verb: 'click', args: { x: 640, y: 400 }, raw: 'click 640 400 left', source: 'click 500 500' });
    expect(out[1]).toMatchObject({ args: { x: 1278, y: 0, dx: 0, dy: 300 } });
    expect(out[2]).toMatchObject({ args: { w: 640, h: 400 } });
    expect(out[3]).toMatchObject({ verb: 'point_at', args: { x: 1278, y: 799 } });
    expect(gridToPixel(-5, 100)).toBe(0);
  });

  it('refuses the grid without a frame size', () => {
    expect(() => new LineParser({ space: 'norm1000' })).toThrow('norm1000 needs');
  });

  it('picks the coordinate space by model id', () => {
    expect(coordinateSpaceForModel('google/gemini-2.5-flash')).toBe('norm1000');
    expect(coordinateSpaceForModel('qwen/qwen3-vl-72b')).toBe('norm1000');
    expect(coordinateSpaceForModel('qwen2.5-vl-72b')).toBe('pixels');
    expect(coordinateSpaceForModel('gpt-5')).toBe('pixels');
  });
});

describe('open targets: reference vectors', () => {
  it('accepts web links and plain mail drafts', () => {
    for (const address of [
      'https://example.com',
      'http://example.org:8080/a',
      'https://example.org/a!',
      'HTTPS://example.org',
      'https://example.com/path?q=one&sort=two#top',
      'mailto:me@example.org?subject=Hi%20there&body=Hello',
      'https://[::1]:8443/x',
    ]) {
      expect(openTargetError(address)).toBeNull();
    }
  });

  it('refuses other schemes', () => {
    for (const address of ['file:///tmp/test', 'ftp://example.org', 'custom:abc', 'data:text/plain,hello']) {
      expect(openTargetError(address)).toBe(OPEN_SCHEME_REFUSED);
    }
  });

  it('refuses malformed links', () => {
    for (const address of [
      'https:///missing',
      'http://user@example.org',
      'https://example.org:99999',
      'https://example.org:0',
      'https://example.org:',
      'https://example.org/%00',
      'https://example.org/%zz',
      'https://example.org/a b',
      'mailto://other@example.org',
      'mailto:a@example.org?attach=example',
      'mailto:a@example.org?subject=test%0D%0Aheader',
      'mailto:missing',
      'https:example.org',
      'https://[::1',
    ]) {
      expect(openTargetError(address), address).toBe(OPEN_INVALID_URL);
    }
  });

  it('leaves plain names to the client', () => {
    for (const name of ['Safari.app', 'com.apple.Safari', 'README.md', 'Downloads', '~/example.com', '/tmp/example.org']) {
      expect(openTargetError(name)).toBeNull();
    }
  });
});
