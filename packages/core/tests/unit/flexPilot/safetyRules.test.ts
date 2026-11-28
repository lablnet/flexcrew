import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KeyRules, type RuleCommand, type TextRules } from '../../../src/services/flexPilot/safety/keyRules.js';
import { lineAfter, leavesFieldAt, plainLine, tabThenPress, typedKey } from '../../../src/services/flexPilot/safety/typedText.js';
import type { DesktopPlatform } from '../../../src/types/desktopControl.js';

type Row = [DesktopPlatform, RuleCommand, string[], string[], [string, string] | null, 0 | 1, 0 | 1, string | null];

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/freefall-gate-rule-cases.json', import.meta.url), 'utf8'),
) as { rows: Row[]; commit: string };

/** Reasons only the typed-text rules give; those cases wait for the text rules. */
const TEXT_RULE_REASONS = [/^dangerous shell text/, /^starts another Freefall agent/, /^types text spelled in escape codes/];
const noTextRules: TextRules = () => null;

function rules(platform: DesktopPlatform, held: string[], mode: 'mutating' | 'off' = 'mutating'): KeyRules {
  const r = new KeyRules({ platform, mode, textRules: noTextRules });
  for (const k of held) r.held.add(k);
  return r;
}

describe('safety rule layer: recorded reference verdicts', () => {
  const rows = fixture.rows.filter(([, , , , v]) => !(v && TEXT_RULE_REASONS.some((re) => re.test(v[1]))));

  it('replays enough cases', () => {
    expect(fixture.rows.length).toBeGreaterThan(11_000);
    expect(rows.length).toBeGreaterThan(11_000);
    expect(rows.filter((r) => r[7] !== null).length).toBeGreaterThan(300);
  });

  it('gives every case the same rule verdict, risk-check need and confirmations-off answer', () => {
    const bad: unknown[] = [];
    for (const row of rows) {
      const [platform, cmd, gateHeld, planned, want, riskOn, riskOff, offWant] = row;
      const v = rules(platform, gateHeld).ruleCheck(cmd, planned);
      const got = v ? [v.action, v.reason] : null;
      const r = Number(rules(platform, gateHeld).needsRiskCheck(cmd, planned));
      const o = Number(rules(platform, gateHeld, 'off').needsRiskCheck(cmd, planned));
      const off = rules(platform, gateHeld).withoutConfirmations(cmd, { action: 'confirm', reason: 'risk 0.90 >= 0.5' }, planned);
      const x = off.action === 'allow' ? null : off.reason;
      if (JSON.stringify([got, r, o, x]) !== JSON.stringify([want, riskOn, riskOff, offWant])) {
        bad.push({ row, got: [got, r, o, x] });
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

describe('safety rule layer: behaviour', () => {
  const press = (...keys: string[]): RuleCommand => ({ verb: 'press', keys });

  it('names combos per platform', () => {
    const mac = rules('darwin', []);
    expect(mac.ruleCheck(press('cmd', 'delete'))).toEqual({ action: 'confirm', reason: 'deletes: cmd+delete' });
    expect(mac.ruleCheck(press('control', 'return'))).toBeNull();
    const win = rules('win32', []);
    expect(win.ruleCheck(press('rightcontrol', 'return'))?.reason).toBe('sends: control+return');
    expect(win.ruleCheck(press('rightcmd', 'r'))?.reason).toBe('opens Run or locks the PC: cmd+r');
    expect(rules('linux', []).ruleCheck(press('cmd', 'r'))).toBeNull();
    expect(mac.ruleCheck(press('cmd', 'shift', 'q'))?.reason).toBe('quits or closes: cmd+q+shift');
  });

  it('reads typed characters under a held modifier as chords', () => {
    const r = rules('darwin', ['cmd', 'shift']);
    expect(r.ruleCheck({ verb: 'type', text: 'd' })?.reason).toBe('sends: cmd+d+shift');
    expect(rules('darwin', []).ruleCheck({ verb: 'type', text: 'line\nbreak' })?.reason).toBe('multiline text presses Return');
  });

  it('lets a text rule decide first', () => {
    const r = new KeyRules({ platform: 'darwin', textRules: (t) => (t.includes('sudo') ? { action: 'deny', reason: 'x' } : null) });
    expect(r.ruleCheck({ verb: 'el_type', text: 'sudo rm\n' })?.action).toBe('deny');
  });

  it('tracks held keys as lines run', () => {
    const r = rules('darwin', []);
    r.noteRan({ verb: 'hold', key: 'cmd', modifier: true });
    expect(r.ruleCheck(press('delete'))?.reason).toBe('deletes: cmd+delete');
    r.noteRan({ verb: 'release', key: 'all' });
    expect(r.ruleCheck(press('delete'))).toBeNull();
  });

  it('keeps quit and close asking with confirmations off', () => {
    const r = rules('win32', []);
    expect(r.withoutConfirmations(press('option', 'f4'), { action: 'confirm', reason: 'r' })).toMatchObject({ action: 'confirm', reason: 'quits or closes: f4+option' });
    expect(r.withoutConfirmations(press('a'), { action: 'confirm', reason: 'r' })).toMatchObject({ action: 'allow', reason: 'r (confirmations off)' });
    expect(r.withoutConfirmations(press('a'), { action: 'deny', reason: 'd' }).action).toBe('deny');
  });
});

describe('typed text helpers', () => {
  it('finds the typed line a Return runs', () => {
    expect(lineAfter('abc')).toBeNull();
    expect(lineAfter('one\ntwo')).toBe('two');
    expect(lineAfter('one\\\ntwo')).toBeNull();
    expect(lineAfter('a\r\nb c')).toBe('c');
  });

  it('sees focus moving out of a field', () => {
    expect(leavesFieldAt('abc')).toBe(-1);
    expect(leavesFieldAt('ab\tc')).toBe(2);
    expect(leavesFieldAt('a\nb')).toBe(-1);
    expect(tabThenPress('name\t ')).toBe(true);
    expect(tabThenPress('name\tx')).toBe(false);
  });

  it('knows plain lines and typed keys', () => {
    expect(plainLine('hello there')).toBe(true);
    expect(plainLine('zero​width')).toBe(false);
    expect(plainLine('a\x1bb')).toBe(false);
    expect(typedKey(' ')).toBe('return');
    expect(typedKey(' ')).toBe('space');
    expect(typedKey('Q')).toBe('q');
  });
});

describe('ruleCommandOf', () => {
  it('keeps only what the rules read', async () => {
    const { parseLine } = await import('../../../src/services/flexPilot/index.js');
    const { ruleCommandOf } = await import('../../../src/services/flexPilot/safety/keyRules.js');
    const of = (line: string) => {
      const parsed = parseLine(line, { width: 100, height: 100 });
      if (parsed?.kind !== 'command') throw new Error(line);
      return ruleCommandOf(parsed);
    };
    expect(of('press cmd+delete')).toEqual({ verb: 'press', keys: ['cmd', 'delete'] });
    expect(of('hold cmd')).toEqual({ verb: 'hold', key: 'cmd', modifier: true });
    expect(of('hold mouse')).toEqual({ verb: 'hold', key: 'mouse', modifier: false });
    expect(of('release all')).toEqual({ verb: 'release', key: 'all', modifier: undefined });
    expect(of('type "hi"')).toEqual({ verb: 'type', text: 'hi' });
    expect(of('click 5 5')).toEqual({ verb: 'click' });
  });
});
