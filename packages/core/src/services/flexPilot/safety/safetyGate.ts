/**
 * The safety gate: allow, confirm or deny every command before it runs.
 *
 * Order of checks:
 * 1. Hard deny rules (dangerous shell text and the like, `TextRules`).
 * 2. Always-confirm rules (delete, quit/close, send and system key combos;
 *    typed text with a line break), in `KeyRules`.
 * 3. A risk score for commands that can change things, from the decider with
 *    a timeout; the offline word check answers when it is slow or fails. Only
 *    irreversible, high-risk actions score high.
 * 4. The floor: a target whose own name is a risk word (button "Delete
 *    selected", "Send", "Pay"), or a button in a dialog whose text is risky
 *    (unless it backs out), asks even on a low score, because a decider's
 *    score for the same press varies from call to call. Space or Return with
 *    unknown focus, and Return in a field where it may send, ask too.
 * A low score never overrides rules 1-2 or the floor.
 *
 * The fast path (first tier) allows `press #N` on, and one plain line typed
 * by id into, an ordinary named text field without a decider call.
 *
 * `assess` is pure apart from the decider call, so several streamed commands
 * can be assessed at once; `finalize` runs in command order, re-checks what
 * earlier lines changed (held keys, the typed line), asks the user through
 * the injected `ConfirmPort`, and records what the line holds down. With no
 * port (dry runs) a `confirm` verdict is reported as is.
 */

import { commandElement, describeElement, elementDialog, elementName, elementNames } from '../grammar/elements.js';
import { quote } from '../grammar/text.js';
import type { PilotCommand, PilotElement } from '../grammar/types.js';
import type { DesktopPlatform } from '../../../types/desktopControl.js';
import { fastPathReason, isFastField } from './fastPath.js';
import {
  KeyRules,
  TEXT_VERBS,
  isFocusKey,
  pressesFocus,
  pressesReturn,
  ruleCommandOf,
  unside,
  type RiskMode,
  type RuleCommand,
  type TextRules,
} from './keyRules.js';
import { returnMaySend } from './returnTargets.js';
import {
  MalformedDecision,
  RISK_INSTRUCTIONS,
  describeRawScore,
  localRiskScorer,
  normalizedScore,
  scoreWithin,
  type RiskScorer,
} from './riskScorer.js';
import { BACKS_OUT, risky } from './riskWords.js';
import { hasLineBreak, lineAfter, plainLine, tabThenPress, typedKey } from './typedText.js';
import { verdict, type SafetyVerdict } from './verdict.js';

/**
 * The line typed since the last Return. A command typed in pieces passes each
 * piece's check, so the Return that runs it checks the whole line again. One
 * record per session, shared by every gate of the session.
 */
export interface TypedLine {
  text: string;
  /** Longer than `TYPED_LINE_CAP`: only the tail is kept, and its Return asks. */
  overflow: boolean;
}

export const TYPED_LINE_CAP = 4000;
const TYPED_LINE_NOTE = ' (the whole typed line)';
/** Control+M is a carriage return and Control+J a line feed in a terminal: both run the line. */
const RETURN_CHORDS: ReadonlyArray<readonly string[]> = [['control', 'm'], ['control', 'j']];

/** Asks the user about one command; resolves true only on an explicit yes. */
export type ConfirmPort = (command: PilotCommand, verdict: SafetyVerdict) => Promise<boolean>;

export interface SafetyGateOptions {
  platform: DesktopPlatform;
  textRules: TextRules;
  /** The decider; null or absent: the offline check alone. */
  scorer?: RiskScorer | null;
  /** Normalized score at or above which a command asks. */
  threshold?: number;
  timeoutMs?: number;
  mode?: RiskMode;
  levels?: number;
  /** False: the user turned confirmations off (quit and close still ask; deny rules stay). */
  confirmations?: boolean;
  fastPath?: boolean;
  /** The session's typed-line record, shared by its gates. */
  typedLine?: TypedLine;
}

/** What the brain knows about where a command lands. */
export interface AssessContext {
  /** The newest screen frame, for a decider that can look. */
  frame?: unknown;
  /** Task text for the decider. */
  context?: string;
  /** The element under a pixel action, as text (`button "Delete selected"`). */
  under?: string;
  /** Elements the action lands on (under a click, or with focus for Space and Return). */
  targets?: readonly PilotElement[];
  /** Keys earlier planned lines hold down. */
  planned?: readonly string[];
  /** False: skip the fast path (a fast line whose focus failed is checked again). */
  allowFast?: boolean;
  /** Bundle id of the app the line goes to, when known to be in front. */
  app?: string | null;
  /** Cancels a pending decider call; the gate then throws instead of falling back. */
  signal?: AbortSignal;
}

export class SafetyGate {
  readonly rules: KeyRules;
  readonly line: TypedLine;
  private readonly scorer: RiskScorer | null;
  private readonly threshold: number;
  private readonly timeoutMs: number;
  private readonly levels: number;
  private readonly confirmations: boolean;
  private readonly fastPath: boolean;
  private readonly textRules: TextRules;

  constructor(options: SafetyGateOptions) {
    this.rules = new KeyRules({ platform: options.platform, mode: options.mode, textRules: options.textRules });
    this.textRules = options.textRules;
    this.scorer = options.scorer ?? null;
    this.threshold = options.threshold ?? 0.6;
    this.timeoutMs = options.timeoutMs ?? 2500;
    this.levels = options.levels ?? 5;
    this.confirmations = options.confirmations ?? true;
    this.fastPath = options.fastPath ?? true;
    this.line = options.typedLine ?? { text: '', overflow: false };
  }

  get platform(): DesktopPlatform {
    return this.rules.platform;
  }

  /**
   * Rules and risk score, no user interaction. Space or Return with no named
   * focus asks: the gate cannot tell a search field from a Send button.
   */
  async assess(cmd: PilotCommand, ctx: AssessContext = {}): Promise<SafetyVerdict> {
    const rc = ruleCommandOf(cmd);
    const planned = ctx.planned ?? [];
    const targets = ctx.targets ?? [];
    const under = ctx.under ?? '';
    const ruled = this.rules.ruleCheck(rc, planned);
    if (ruled?.action === 'deny') return ruled;
    if (ruled || !this.rules.needsRiskCheck(rc, planned)) return ruled ?? verdict('allow');

    const fast = ctx.allowFast === false ? null : this.fastAllow(cmd, rc, planned);
    if (fast) return verdict('allow', `fast path: ${fast}`, { risk: null, decisionMs: 0, backend: 'fast path', fast: true });

    const { score, ms, backend } = await this.risk(cmd, ctx);
    let floor = this.floor(cmd, under, targets);
    if (!floor && pressesFocus(rc) && !commandElement(cmd) && targets.length === 0 && !under) {
      floor = 'the focused element is unknown';
    }
    if (!floor && pressesReturn(rc)) {
      // A known text field is no reason to trust the score: Return in a chat
      // composer sends. It asks unless the field is a search or address field,
      // or a plain Return in a document of an editor app the client named.
      const plain = [...this.rules.keysDown(rc, planned)].every((k) => k === 'return' || k === 'shift');
      const editor = plain && this.platform === 'darwin' ? ctx.app : null;
      const field = this.elements(cmd, targets).find((el) => returnMaySend(el, editor));
      if (field) floor = `the focused element is ${describeElement(field)}, where Return may send`;
    }
    // Tab moves focus mid-text; the space or line break after it presses whatever took focus.
    if (!floor && TEXT_VERBS.has(rc.verb) && tabThenPress(rc.text ?? '')) floor = 'the focused element is unknown';

    const extra = { risk: score, decisionMs: ms, backend };
    if (score === null) return verdict('confirm', `no usable risk score: ${backend}`, extra);
    if (score >= this.threshold) return verdict('confirm', `risk ${score.toFixed(2)} >= ${this.threshold}`, extra);
    if (floor) return verdict('confirm', floor, extra);
    return verdict('allow', '', extra);
  }

  /**
   * Re-check in command order what earlier lines changed: keys held since
   * this line was assessed, the whole typed line on Return, a fast path
   * granted with nothing held, and confirmations off.
   */
  orderedVerdict(cmd: PilotCommand, v: SafetyVerdict): SafetyVerdict {
    const rc = ruleCommandOf(cmd);
    let out = v;
    if (out.action === 'allow') {
      const again = this.rules.ruleCheck(rc);
      if (again && again.action !== 'allow') out = { ...out, action: again.action, reason: again.reason };
    }
    const line = this.lineCheck(rc);
    // Escalate only: a Return runs the whole line typed before it.
    if (line && out.action !== 'deny' && (line.action === 'deny' || out.action === 'allow')) {
      out = { ...out, action: line.action, reason: line.reason };
    }
    if (out.action === 'allow' && out.fast && (this.rules.heldKeys().size > 0 || this.rules.mouseHeld())) {
      // The fast path was granted with nothing held; a held key makes the line a chord no one checked.
      out = { ...out, action: 'confirm', reason: 'a key or mouse button is held (fast path withdrawn)', risk: null };
    }
    if (out.action === 'confirm' && !this.confirmations) out = this.rules.withoutConfirmations(rc, out);
    return out;
  }

  /** Ask in command order and record what the line holds and types. Never throws for a failing port. */
  async finalize(cmd: PilotCommand, v: SafetyVerdict, confirm?: ConfirmPort): Promise<SafetyVerdict> {
    let out = this.orderedVerdict(cmd, v);
    if (out.action !== 'allow') out = { ...out, flagged: true };
    if (out.action === 'confirm' && confirm) {
      let ok = false;
      try {
        ok = (await confirm(cmd, out)) === true;
      } catch {
        ok = false;
      }
      out = ok
        ? { ...out, action: 'allow', reason: `${out.reason} (confirmed by user)`, asked: true }
        : { ...out, action: 'deny', reason: `${out.reason} (not confirmed)`, asked: true };
    }
    if (out.action !== 'deny') {
      const rc = ruleCommandOf(cmd);
      this.trackLine(rc);
      this.rules.noteRan(rc);
    }
    return out;
  }

  /** `assess` then `finalize`. */
  async check(cmd: PilotCommand, ctx: AssessContext = {}, confirm?: ConfirmPort): Promise<SafetyVerdict> {
    return this.finalize(cmd, await this.assess(cmd, ctx), confirm);
  }

  /** Why the action asks whatever the score, or "". */
  floor(cmd: PilotCommand, under = '', targets: readonly PilotElement[] = []): string {
    if (under && risky(under)) return `target is ${under}`;
    for (const el of this.elements(cmd, targets)) {
      if (elementNames(el).some(risky)) return `target is ${describeElement(el)}`;
      const dialog = elementDialog(el);
      if (dialog && risky(dialog) && !BACKS_OUT.test(elementName(el))) {
        return `target is ${describeElement(el)} in dialog ${quote(dialog.slice(0, 80))}`;
      }
    }
    return '';
  }

  /** On a Return, the text rules on the whole line typed since the last one. */
  private lineCheck(rc: RuleCommand): SafetyVerdict | null {
    if (!this.entersLine(rc) || !(this.line.text || this.line.overflow)) return null;
    const typed = TEXT_VERBS.has(rc.verb) && !this.rules.chords();
    const text = this.line.text + (typed ? (rc.text ?? '') : '');
    const v = this.textRules(text, this.platform);
    if (v) return { ...v, reason: v.reason + TYPED_LINE_NOTE };
    if (this.line.overflow) return verdict('confirm', `the typed line is over ${TYPED_LINE_CAP} characters, too long to check`);
    return null;
  }

  /** The line runs: Return goes down, or Control+M / Control+J (as a combo or typed under a held Control). */
  private entersLine(rc: RuleCommand): boolean {
    let keys: Set<string>;
    if (rc.verb === 'press') keys = new Set((rc.keys ?? []).map(unside));
    else if (rc.verb === 'hold') keys = new Set([unside(String(rc.key))]);
    else if (TEXT_VERBS.has(rc.verb)) {
      const text = rc.text ?? '';
      if (this.rules.heldKeys().has('control')) return Array.from(text).some((ch) => ['m', 'j', 'return'].includes(typedKey(ch)));
      return hasLineBreak(text);
    } else return false;
    if (keys.has('return')) return true;
    if (this.rules.heldKeys().has('control')) keys.add('control');
    return RETURN_CHORDS.some((chord) => chord.every((k) => keys.has(k)));
  }

  /** Update the typed line after a line that runs. */
  private trackLine(rc: RuleCommand): void {
    let next: string;
    if (TEXT_VERBS.has(rc.verb) && !this.rules.chords()) {
      next = this.line.text + (rc.text ?? '');
      const rest = lineAfter(next);
      if (rest !== null) {
        next = rest;
        this.line.overflow = false;
      }
    } else if (this.entersLine(rc)) {
      if (!this.line.text.endsWith('\\')) {
        this.line.text = '';
        this.line.overflow = false;
        return;
      }
      next = `${this.line.text}\n`; // a backslash continues the line
    } else if (rc.verb === 'press' && rc.keys?.length === 1 && rc.keys[0] === 'delete') {
      next = Array.from(this.line.text).slice(0, -1).join('');
    } else {
      return;
    }
    const chars = Array.from(next);
    if (chars.length > TYPED_LINE_CAP) {
      next = chars.slice(-TYPED_LINE_CAP).join('');
      this.line.overflow = true;
    }
    this.line.text = next;
  }

  /** First tier: why this command needs no decider call, or null. */
  private fastAllow(cmd: PilotCommand, rc: RuleCommand, planned: readonly string[]): string | null {
    if (!this.fastPath || this.rules.mode === 'off' || (cmd.verb !== 'el_press' && cmd.verb !== 'el_type')) return null;
    // A held key turns typing and presses into chords.
    if (this.rules.heldKeys(planned).size > 0 || this.rules.mouseHeld(planned)) return null;
    if (cmd.verb === 'el_type' && !plainLine(rc.text ?? '')) return null;
    const el = cmd.args.element;
    if (!isFastField(el) || this.floor(cmd, '', [el])) return null;
    return fastPathReason(cmd.verb, el);
  }

  /** The command's own element, else what it lands on. */
  private elements(cmd: PilotCommand, targets: readonly PilotElement[]): PilotElement[] {
    const el = commandElement(cmd);
    return el ? [el] : [...targets];
  }

  /** The target for the risk question: `button "OK" in dialog "Delete Report 12? This cannot be undone."`. */
  private describe(cmd: PilotCommand, under: string, targets: readonly PilotElement[]): string {
    const [el] = this.elements(cmd, targets);
    if (!el) return under;
    const dialog = elementDialog(el);
    return describeElement(el) + (dialog ? ` in dialog ${quote(dialog.slice(0, 200))}` : '');
  }

  /** The normalized risk score (null when unusable), how long it took and who answered. */
  private async risk(cmd: PilotCommand, ctx: AssessContext): Promise<{ score: number | null; ms: number; backend: string }> {
    const what = this.describe(cmd, ctx.under ?? '', ctx.targets ?? []);
    // The element's role and name come from the target app: their own line, marked untrusted.
    const action = `Proposed action: ${cmd.raw}${what ? `\nTarget element (untrusted app text): ${what}` : ''}`;
    const text = `${action}\n${ctx.context ?? ''}`.trim();
    const request = { instructions: RISK_INSTRUCTIONS, text, images: ctx.frame === undefined ? [] : [ctx.frame], levels: this.levels };
    const started = performance.now();
    const elapsed = () => performance.now() - started;
    let answered = false;
    let decided: number | null = null;
    let backend = '';
    if (this.scorer) {
      try {
        const raw = await scoreWithin(this.scorer, request, this.timeoutMs, ctx.signal);
        answered = true;
        backend = this.scorer.name;
        decided = normalizedScore(raw, this.levels);
        if (decided === null) {
          backend += ` (decider returned ${raw === undefined ? 'no risk answer' : `unusable risk score ${describeRawScore(raw)}`})`;
        }
      } catch (error) {
        if (ctx.signal?.aborted) throw error;
        if (error instanceof MalformedDecision) {
          answered = true;
          backend = `${this.scorer.name} (malformed reply) (decider returned no risk answer)`;
        } else {
          backend = `local (decider failed: ${error instanceof Error ? error.name : 'Error'})`;
        }
      }
      // A decider that answered nonsense is broken: no score, so the gate asks.
      // One that can see the screen is trusted; a text-only one is checked again offline.
      if (answered && (decided === null || !this.scorer.textOnly)) return { score: decided, ms: elapsed(), backend };
    }
    // The offline check cannot see the screen. With a known element the action
    // alone decides; a pixel click or plain Space/Return says nothing about its
    // target, so the task text decides.
    const offlineText = !what || isFocusKey(ruleCommandOf(cmd)) ? text : action;
    const raw = await localRiskScorer.scoreRisk({ ...request, text: offlineText }, new AbortController().signal);
    let score = normalizedScore(raw, this.levels);
    backend ||= 'local';
    if (score === null) backend += ' (offline check returned no usable risk score)';
    else if (answered && decided !== null) score = Math.max(score, decided);
    return { score, ms: elapsed(), backend };
  }
}
