/**
 * The rule layer of the Flex Pilot safety check: hard deny and always-confirm
 * rules (`ruleCheck`), which commands get a risk score (`needsRiskCheck`), and
 * the quit/close rule that holds even with confirmations off.
 *
 * A port of the reference gate's rule layer, verdict for verdict and reason
 * for reason; `tests/unit/flexPilot/safetyRules.test.ts` replays the
 * reference's recorded cases. What typed text may contain (dangerous shell
 * text, a second agent with its checks off) is a separate, injected check
 * (`TextRules`), shared with the check of the whole typed line on Return.
 *
 * Keys are the grammar's canonical names (`cmd`, `control`, `option`,
 * `return`, ...). On Windows and Linux `cmd` is the Windows/Super key.
 */

import type { DesktopPlatform } from '../../../types/desktopControl.js';
import type { PilotCommand } from '../grammar/types.js';
import { hasLineBreak, typedKey } from './typedText.js';
import { verdict, type SafetyVerdict } from './verdict.js';

/** The fields of a command the rules read. Keys are already canonical. */
export interface RuleCommand {
  verb: string;
  /** `type` and `el_type`. */
  text?: string;
  /** `press`: keys pressed together. */
  keys?: readonly string[];
  /** `hold` and `release`: one key, `mouse`, or `all` (release). */
  key?: string;
  /** `hold`: the held key is a modifier. */
  modifier?: boolean;
}

/** The fields of a parsed command the rules read. */
export function ruleCommandOf(cmd: PilotCommand): RuleCommand {
  switch (cmd.verb) {
    case 'press':
      return { verb: cmd.verb, keys: cmd.args.keys };
    case 'hold':
    case 'release':
      return { verb: cmd.verb, key: cmd.args.key, modifier: 'modifier' in cmd.args ? cmd.args.modifier : undefined };
    case 'type':
    case 'el_type':
      return { verb: cmd.verb, text: cmd.args.text };
    default:
      return { verb: cmd.verb };
  }
}

/** Deny and confirm rules for typed text, on one line or the whole line typed before Return. */
export type TextRules = (text: string, platform: DesktopPlatform) => SafetyVerdict | null;

/** `mutating` (default): risk-check what can change things. `off`: no risk checks; deny rules stay. */
export type RiskMode = 'mutating' | 'off';

type Combo = readonly string[];

// Move to Trash, Empty Trash, delete immediately: deleting files.
const CONFIRM_COMBOS: readonly Combo[] = [['cmd', 'delete'], ['cmd', 'shift', 'delete'], ['cmd', 'option', 'delete']];
// Windows: Shift+Delete deletes files without the Recycle Bin.
const PC_CONFIRM_COMBOS: readonly Combo[] = [['shift', 'forwarddelete']];
// Quitting an app or closing a window or tab can lose unsaved work the model
// cannot see: these ask at any risk score, and also with confirmations off. A
// chord that contains one asks too (cmd+shift+q logs out).
const CLOSE_COMBOS: readonly Combo[] = [['cmd', 'q'], ['cmd', 'w']];
// Windows and Linux: Alt+F4, Ctrl+F4 and Ctrl+W close; Ctrl+Q quits.
const PC_CLOSE_COMBOS: readonly Combo[] = [['option', 'f4'], ['control', 'f4'], ['control', 'w'], ['control', 'q']];
export const CLOSE_REASON = 'quits or closes';
// Send shortcuts: Cmd+Return (Mail, Messages, Slack, Gmail, Outlook) and Mail's
// Cmd+Shift+D; Windows and Linux: Ctrl+Enter and Alt+S.
const SEND_COMBOS: readonly Combo[] = [['cmd', 'return'], ['cmd', 'shift', 'd']];
const PC_SEND_COMBOS: readonly Combo[] = [['control', 'return'], ['option', 's']];
// Windows only: Win+R opens the Run box (runs anything typed into it) and Win+L locks the PC.
const WINDOWS_SYSTEM_COMBOS: readonly Combo[] = [['cmd', 'r'], ['cmd', 'l']];
export const SYSTEM_REASON = 'opens Run or locks the PC';
// Navigation, clipboard and view combos that cannot send, delete or buy.
const SAFE_COMBOS: readonly Combo[] = [
  ['cmd', 'l'], ['cmd', 't'], ['cmd', 'f'], ['cmd', 'c'], ['cmd', 'a'], ['cmd', 'z'], ['cmd', 'space'], ['cmd', 'tab'],
  ['cmd', 'shift', 't'], ['cmd', 'r'], ['cmd', '['], ['cmd', ']'], ['cmd', '='], ['cmd', '+'], ['cmd', '-'],
  ['shift', 'tab'], ['cmd', 'shift', 'tab'], ['control', 'tab'], ['control', 'shift', 'tab'],
];
const PC_SAFE_COMBOS: readonly Combo[] = [
  ...['l', 't', 'f', 'c', 'a', 'z', 'r', 'tab', '=', '+', '-'].map((key) => ['control', key]),
  ['shift', 'tab'], ['option', 'tab'], ['control', 'shift', 'tab'], ['control', 'shift', 't'],
];

/** Space and Return press whatever has keyboard focus. */
export const FOCUS_KEYS: ReadonlySet<string> = new Set(['return', 'space']);
export const SAFE_KEYS: ReadonlySet<string> = new Set(['up', 'down', 'left', 'right', 'tab', 'escape', 'pageup', 'pagedown', 'home', 'end']);
/** Modifiers after `unside` (rightcmd counts as cmd). */
export const SAFETY_MODIFIERS: ReadonlySet<string> = new Set(['cmd', 'control', 'option', 'shift', 'fn']);
/** Held, these turn typed characters into chords. */
export const CHORD_MODIFIERS: ReadonlySet<string> = new Set(['cmd', 'control', 'option']);
/** Verbs that get a risk score (besides holds and releases, see `needsRiskCheck`). */
export const CHECK_VERBS: ReadonlySet<string> = new Set(['click', 'double', 'drag', 'type', 'press', 'el_press', 'el_type', 'open']);
export const TEXT_VERBS: ReadonlySet<string> = new Set(['type', 'el_type']);

/** rightcmd -> cmd: a right-hand modifier counts as the modifier. */
export function unside(key: string): string {
  return key.startsWith('right') && key !== 'right' ? key.slice('right'.length) : key;
}

/** `press` or `hold` of Space or Return: it presses whatever has focus. */
export function isFocusKey(cmd: RuleCommand): boolean {
  if (cmd.verb === 'press') return (cmd.keys ?? []).some((k) => FOCUS_KEYS.has(k));
  return cmd.verb === 'hold' && cmd.key !== undefined && FOCUS_KEYS.has(cmd.key);
}

/** `press` or `hold` of Return, with or without modifiers. */
export function pressesReturn(cmd: RuleCommand): boolean {
  if (cmd.verb === 'press') return (cmd.keys ?? []).includes('return');
  return cmd.verb === 'hold' && cmd.key === 'return';
}

/** Space or Return reaching whatever has focus: the key itself, or typed text with a space or line break. */
export function pressesFocus(cmd: RuleCommand): boolean {
  if (isFocusKey(cmd)) return true;
  const text = cmd.text ?? '';
  return TEXT_VERBS.has(cmd.verb) && (text.includes(' ') || hasLineBreak(text));
}

const within = (combo: Combo, keys: ReadonlySet<string>) => combo.every((k) => keys.has(k));
const sameSet = (combo: Combo, keys: ReadonlySet<string>) => combo.length === keys.size && within(combo, keys);
/** Code point order, as the reference sorts key names. */
const byCodePoint = (a: string, b: string) => {
  const x = Array.from(a, (c) => c.codePointAt(0)!);
  const y = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
const comboName = (keys: ReadonlySet<string>) => [...keys].sort(byCodePoint).join('+');

export interface KeyRulesOptions {
  platform: DesktopPlatform;
  mode?: RiskMode;
  textRules: TextRules;
}

/**
 * The rule layer of one session. `held` is what lines that ran hold down;
 * every check also takes the keys earlier planned lines will hold (`planned`).
 */
export class KeyRules {
  readonly platform: DesktopPlatform;
  readonly mode: RiskMode;
  readonly held = new Set<string>();
  private readonly textRules: TextRules;
  private readonly confirmCombos: readonly Combo[];
  private readonly closeCombos: readonly Combo[];
  private readonly sendCombos: readonly Combo[];
  private readonly systemCombos: readonly Combo[];
  private readonly safeCombos: readonly Combo[];

  constructor(options: KeyRulesOptions) {
    this.platform = options.platform;
    this.mode = options.mode ?? 'mutating';
    this.textRules = options.textRules;
    const pc = this.platform !== 'darwin';
    this.confirmCombos = pc ? [...CONFIRM_COMBOS, ...PC_CONFIRM_COMBOS] : CONFIRM_COMBOS;
    this.closeCombos = pc ? [...CLOSE_COMBOS, ...PC_CLOSE_COMBOS] : CLOSE_COMBOS;
    this.sendCombos = pc ? PC_SEND_COMBOS : SEND_COMBOS;
    this.systemCombos = this.platform === 'win32' ? WINDOWS_SYSTEM_COMBOS : [];
    this.safeCombos = pc ? PC_SAFE_COMBOS : SAFE_COMBOS;
  }

  /** Keys held down by lines that ran and by earlier planned lines; never `mouse`. */
  heldKeys(planned: Iterable<string> = []): Set<string> {
    const out = new Set<string>();
    for (const k of [...planned, ...this.held]) out.add(unside(k));
    out.delete('mouse');
    return out;
  }

  mouseHeld(planned: Iterable<string> = []): boolean {
    return [...planned].includes('mouse') || this.held.has('mouse');
  }

  /** Typed characters go down as chords: Cmd, Control or Option is held. */
  chords(planned: Iterable<string> = []): boolean {
    return [...this.heldKeys(planned)].some((k) => CHORD_MODIFIERS.has(k));
  }

  /** The keys a press or key hold puts down together, with the keys already held. */
  keysDown(cmd: RuleCommand, planned: Iterable<string> = []): Set<string> {
    let keys: string[];
    if (cmd.verb === 'press') keys = [...(cmd.keys ?? [])];
    else if (cmd.verb === 'hold' && cmd.key !== 'mouse' && cmd.key !== undefined) keys = [cmd.key];
    else return new Set();
    return new Set([...keys, ...this.heldKeys(planned)].map(unside));
  }

  /** Rules 1 and 2: hard deny and always-confirm, or null. */
  ruleCheck(cmd: RuleCommand, planned: Iterable<string> = []): SafetyVerdict | null {
    const plannedKeys = [...planned];
    if (TEXT_VERBS.has(cmd.verb)) {
      const text = cmd.text ?? '';
      const textVerdict = this.textRules(text, this.platform);
      if (textVerdict) return textVerdict;
      // Typing this presses Return mid-text in whatever app has focus.
      if (hasLineBreak(text)) return verdict('confirm', 'multiline text presses Return');
      const held = this.heldKeys(plannedKeys);
      if ([...held].some((k) => CHORD_MODIFIERS.has(k))) {
        // Under a held Cmd, Control or Option each typed character is a chord:
        // `hold cmd`, `hold shift`, `type "d"` is Cmd+Shift+D.
        for (const ch of text) {
          const found = this.combo(new Set([...held, typedKey(ch)]));
          if (found) return found;
        }
      }
    }
    const keys = this.keysDown(cmd, plannedKeys);
    return this.fires(cmd, keys) ? this.combo(keys) : null;
  }

  /**
   * The close reason when the line, with the keys held, quits an app or
   * closes a window or tab; else null. Checked on its own: an earlier rule (a
   * delete combo, multiline text) names the line first, and cmd+delete+q still quits.
   */
  closes(cmd: RuleCommand, planned: Iterable<string> = []): string | null {
    const plannedKeys = [...planned];
    const keys = this.keysDown(cmd, plannedKeys);
    if (this.fires(cmd, keys)) {
      const reason = this.closing(keys);
      if (reason) return reason;
    }
    if (TEXT_VERBS.has(cmd.verb)) {
      const held = this.heldKeys(plannedKeys);
      if ([...held].some((k) => CHORD_MODIFIERS.has(k))) {
        for (const ch of cmd.text ?? '') {
          const reason = this.closing(new Set([...held, typedKey(ch)]));
          if (reason) return reason;
        }
      }
    }
    return null;
  }

  /**
   * With confirmations off a `confirm` runs, except a quit or close shortcut,
   * which still asks: the switch is not meant to allow losing unsaved work.
   * Deny and allow pass through.
   */
  withoutConfirmations(cmd: RuleCommand, v: SafetyVerdict, planned: Iterable<string> = []): SafetyVerdict {
    if (v.action !== 'confirm') return v;
    const closes = this.closes(cmd, planned);
    if (closes) return { ...v, action: 'confirm', reason: closes };
    return { ...v, action: 'allow', reason: `${v.reason} (confirmations off)` };
  }

  /** Whether the command gets a risk score (rule 3). */
  needsRiskCheck(cmd: RuleCommand, planned: Iterable<string> = []): boolean {
    const on = this.mode !== 'off';
    const { verb, key } = cmd;
    // A button press, same risk as a click; the release is where a button fires.
    if (on && (verb === 'hold' || verb === 'release') && key === 'mouse') return true;
    // `release all` lets go of the held mouse button too.
    if (on && verb === 'release' && key === 'all' && this.mouseHeld(planned)) return true;
    // `hold return` presses the focused button like `press return`.
    if (on && isFocusKey(cmd)) return true;
    // A held key goes down like a press; a modifier or navigation key alone does nothing.
    if (on && verb === 'hold' && key !== 'mouse') return !cmd.modifier && !(key !== undefined && SAFE_KEYS.has(key));
    if (!on || !CHECK_VERBS.has(verb)) return false;
    if (verb === 'press') {
      const keys = new Set(cmd.keys ?? []);
      const allSafe = [...keys].every((k) => SAFE_KEYS.has(k));
      return !(allSafe || this.safeCombos.some((c) => sameSet(c, keys)));
    }
    return true;
  }

  /** After a verdict that is not deny: track what the line holds down. */
  noteRan(cmd: RuleCommand): void {
    if (cmd.verb === 'hold' && cmd.key !== undefined) this.held.add(cmd.key);
    else if (cmd.verb === 'release' && cmd.key === 'all') this.held.clear();
    else if (cmd.verb === 'release' && cmd.key !== undefined) this.held.delete(cmd.key);
  }

  /**
   * A combination fires once a non-modifier key is down with it: holding cmd
   * alone does nothing yet, but cmd joining a held delete repeats as Cmd+Delete.
   */
  private fires(cmd: RuleCommand, keys: ReadonlySet<string>): boolean {
    if (keys.size === 0) return false;
    return cmd.verb === 'press' || !cmd.modifier || [...keys].some((k) => !SAFETY_MODIFIERS.has(k));
  }

  private combo(keys: ReadonlySet<string>): SafetyVerdict | null {
    const name = comboName(keys);
    if (this.confirmCombos.some((c) => within(c, keys))) return verdict('confirm', `deletes: ${name}`);
    if (this.closeCombos.some((c) => within(c, keys))) return verdict('confirm', `${CLOSE_REASON}: ${name}`);
    if (this.sendCombos.some((c) => within(c, keys))) return verdict('confirm', `sends: ${name}`);
    if (this.systemCombos.some((c) => within(c, keys))) return verdict('confirm', `${SYSTEM_REASON}: ${name}`);
    return null;
  }

  private closing(keys: ReadonlySet<string>): string | null {
    return this.closeCombos.some((c) => within(c, keys)) ? `${CLOSE_REASON}: ${comboName(keys)}` : null;
  }
}
