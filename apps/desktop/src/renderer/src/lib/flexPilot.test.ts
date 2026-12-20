import { describe, expect, it } from 'vitest';
import { MAX_HANDOFF_CHARS } from '../../../shared/flexPilotHandoff.js';
import {
  isVoiceSwitchKey,
  voiceSwitch,
  voiceSwitchHint,
  answerProblem,
  countdownLeft,
  canSteer,
  EMPTY_FORM,
  EMPTY_PANEL,
  FLEX_PILOT_LOG_LIMIT,
  formProblem,
  handoffPrompt,
  historyRows,
  HISTORY_ROWS,
  isRunning,
  lineReason,
  outcomeLabel,
  phaseLabel,
  spokenUpdate,
  statusLine,
  targetLabel,
  closesOnStart,
  MODE_CHOICES,
  reduceFlexPilot,
  requestFromForm,
  resultLine,
  timingLine,
  spokenTaskReady,
  updateForm,
  defaultRoutineName,
  routineRows,
  routineSteps,
  routineTask,
  taskCostLine,
  usageLine,
  bookRows,
  mcpStatusLine,
} from './flexPilot.js';

const timing = (count: number, p50: number, max: number) => {
  const none = { count: 0, p50: 0, p95: 0, max: 0 };
  return { observation: none, transport: none, inference: none, dispatch: none, app_response: none, feedback: none, line: none, total: { count, p50, p95: max, max } };
};
const view = (id: string, phase: 'thinking' | 'working' = 'thinking') => ({ id, phase, mode: 'background' as const, app: null, task: 'x', steps: 0, note: '' });

describe('the Flex Pilot panel', () => {
  it('follows a run from its first state to its end', () => {
    let panel = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: view('r1') });
    expect(isRunning(panel)).toBe(true);
    panel = reduceFlexPilot(panel, { type: 'line', line: 'click 1 1', outcome: 'dispatched' });
    panel = reduceFlexPilot(panel, { type: 'said', text: 'Found it' });
    panel = reduceFlexPilot(panel, { type: 'finished', id: 'r1', result: { status: 'done', summary: 'clicked', turns: 1, commands: 1 }, timing: timing(1, 1250, 1250) });
    expect(timingLine(panel.timing)).toBe('1 action, usually 1.3 s from seeing the screen to acting (slowest 1.3 s)');
    expect(panel.log.map((e) => [e.kind, e.text])).toEqual([['line', 'click 1 1'], ['said', 'Found it']]);
    expect(isRunning(panel)).toBe(false);
    expect(resultLine(panel.result!)).toBe('Done: clicked');
  });

  it('starts a new run with an empty log', () => {
    let panel = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: view('r1') });
    panel = reduceFlexPilot(panel, { type: 'line', line: 'click 1 1', outcome: 'dispatched' });
    panel = reduceFlexPilot(panel, { type: 'finished', id: 'r1', result: { status: 'done', summary: '', turns: 1, commands: 1 }, timing: timing(0, 0, 0) });
    panel = reduceFlexPilot(panel, { type: 'state', view: view('r2') });
    expect(panel.log).toEqual([]);
    expect(panel.result).toBeNull();
    expect(panel.timing).toBeNull();
    expect(timingLine(null)).toBeNull();
    expect(timingLine(timing(0, 0, 0))).toBeNull();
    expect(timingLine(timing(3, 800, 2100))).toBe('3 actions, usually 0.8 s from seeing the screen to acting (slowest 2.1 s)');
    panel = reduceFlexPilot(panel, { type: 'state', view: view('r2', 'working') });
    expect(panel.view?.phase).toBe('working');
  });

  it('keeps a bounded log with unique ids', () => {
    let panel = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: view('r1') });
    for (let i = 0; i < FLEX_PILOT_LOG_LIMIT + 5; i++) panel = reduceFlexPilot(panel, { type: 'said', text: `s${i}` });
    expect(panel.log).toHaveLength(FLEX_PILOT_LOG_LIMIT);
    expect(panel.log.at(-1)?.text).toBe(`s${FLEX_PILOT_LOG_LIMIT + 4}`);
    expect(new Set(panel.log.map((e) => e.id)).size).toBe(FLEX_PILOT_LOG_LIMIT);
  });

  it('shows a question until it is answered or the run ends', () => {
    let panel = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: view('r1') });
    const ask = { type: 'confirm' as const, id: 'q1', summary: 'Type "rm"', reason: 'risky', expiresAt: 9 };
    panel = reduceFlexPilot(panel, ask);
    panel = reduceFlexPilot(panel, ask);
    expect(panel.questions).toHaveLength(1);
    panel = reduceFlexPilot(panel, { type: 'confirm-ended', id: 'q1', how: 'approved' });
    expect(panel.questions).toEqual([]);
    panel = reduceFlexPilot(panel, ask);
    panel = reduceFlexPilot(panel, { type: 'finished', id: 'r1', result: { status: 'stopped', summary: '', turns: 0, commands: 0 }, timing: timing(0, 0, 0) });
    expect(panel.questions).toEqual([]);
    expect(resultLine(panel.result!)).toBe('Stopped');
  });

  it('replaces a question that comes again, held or let go, instead of adding it twice', () => {
    let panel = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: view('r1') });
    panel = reduceFlexPilot(panel, { type: 'confirm', id: 'q1', summary: 'press Send', reason: 'sends', expiresAt: 5000, countdownMs: 5000 });
    panel = reduceFlexPilot(panel, { type: 'confirm', id: 'q1', summary: 'press Send', reason: 'sends', expiresAt: 60_000, countdownMs: 5000, held: true, remainingMs: 3000 });
    expect(panel.questions).toEqual([{ id: 'q1', summary: 'press Send', reason: 'sends', expiresAt: 60_000, countdownMs: 5000, held: true, remainingMs: 3000 }]);
  });

  it('works out what is left of a countdown, held or running', () => {
    const q = { id: 'q', summary: 's', reason: 'r', expiresAt: 10_000, countdownMs: 5000 };
    expect(countdownLeft(q, 5000)).toEqual({ seconds: 5, fraction: 1 });
    expect(countdownLeft(q, 7600)).toEqual({ seconds: 3, fraction: 0.48 });
    expect(countdownLeft(q, 20_000)).toEqual({ seconds: 0, fraction: 0 });
    expect(countdownLeft(q, 0)).toEqual({ seconds: 5, fraction: 1 });
    expect(countdownLeft({ ...q, held: true, remainingMs: 2500 }, 99_999)).toEqual({ seconds: 3, fraction: 0.5 });
    expect(countdownLeft({ id: 'q', summary: 's', reason: 'r', expiresAt: 10_000 }, 0)).toBeNull();
  });

  it('says why an answer did not count', () => {
    expect(answerProblem('accepted')).toBeNull();
    expect(answerProblem('early')).toBe('Read the step first, then choose.');
    expect(answerProblem('stale')).toContain('no longer applies');
  });

  it('words phases and outcomes for people', () => {
    expect(phaseLabel('confirming')).toBe('Waiting for you');
    expect(outcomeLabel('rejected')).toBe('not understood');
    expect(outcomeLabel(undefined)).toBe('');
    expect(outcomeLabel('something-new')).toBe('something-new');
  });
});

describe('the Flex Pilot form', () => {
  it('asks for a task, and for consent before Drive', () => {
    expect(formProblem(EMPTY_FORM)).toBe('say what Flex Pilot should do');
    const drive = updateForm(EMPTY_FORM, { task: 'reply to Ana', mode: 'drive', app: 'Mail' });
    expect(formProblem(drive)).toContain('allow it first');
    expect(formProblem(updateForm(drive, { driveConsent: true }))).toBeNull();
    expect(formProblem(updateForm(EMPTY_FORM, { task: 'reply' }))).toBeNull();
  });

  it('takes consent back when the app changes or Drive is left', () => {
    const given = updateForm(EMPTY_FORM, { task: 't', mode: 'drive', app: 'Mail', driveConsent: true });
    expect(updateForm(given, { app: 'Notes' }).driveConsent).toBe(false);
    expect(updateForm(given, { mode: 'background' }).driveConsent).toBe(false);
    expect(updateForm(given, { task: 'other' }).driveConsent).toBe(true);
  });

  it('sends consent only for Drive and the whole screen for an empty app', () => {
    expect(requestFromForm({ task: ' t ', mode: 'background', app: '  ', driveConsent: true })).toEqual({ task: 't', mode: 'background', app: null });
    expect(requestFromForm({ task: 't', mode: 'drive', app: 'Mail', driveConsent: true })).toEqual({ task: 't', mode: 'drive', app: 'Mail', driveConsent: true });
  });
});

describe('handing a run over to a chat', () => {
  it('is offered only once the run ended, with the task, what it did and how it ended', () => {
    let panel = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: { ...view('r1', 'working'), task: 'file the receipts', app: 'Finder' } });
    panel = reduceFlexPilot(panel, { type: 'line', line: 'click 1 1', outcome: 'dispatched' });
    panel = reduceFlexPilot(panel, { type: 'line', line: 'key cmd+q', outcome: 'denied', reason: 'no' });
    expect(handoffPrompt(panel)).toBeNull();
    panel = reduceFlexPilot(panel, { type: 'finished', id: 'r1', result: { status: 'stuck', summary: 'the folder is missing', turns: 2, commands: 1 }, timing: timing(0, 0, 0) });
    const text = handoffPrompt(panel)!;
    expect(text).toContain('Continue a task Flex Pilot started on this computer: file the receipts');
    expect(text).toContain('It worked in Finder.');
    expect(text).toContain('- click 1 1');
    expect(text).not.toContain('cmd+q');
    expect(text).toMatch(/How it ended: .*the folder is missing/);
  });

  it('stays within the length a message may have', () => {
    let panel = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: { ...view('r1'), task: 'x'.repeat(3990) } });
    panel = reduceFlexPilot(panel, { type: 'finished', id: 'r1', result: { status: 'done', summary: 'ok', turns: 1, commands: 0 }, timing: timing(0, 0, 0) });
    expect(handoffPrompt(panel)!.length).toBeLessThanOrEqual(MAX_HANDOFF_CHARS);
  });
});

describe('the history list', () => {
  const record = (id: string, extra: Record<string, unknown> = {}) => ({ id, task: 'send\n  the report', mode: 'background' as const, app: null, startedAt: 0, endedAt: 0, status: 'done' as const, summary: '', actions: 1, lines: [], ...extra });

  it('shows the task on one line, then how and when it ended', () => {
    const rows = historyRows([record('a', { endedAt: 1_000_000 }), record('b', { status: 'stuck', actions: 3, endedAt: 1_000_000 - 3 * 3_600_000 })], 1_000_000);
    expect(rows).toEqual([
      { id: 'a', task: 'send the report', detail: 'Done · 1 action · just now' },
      { id: 'b', task: 'send the report', detail: 'Ended: it got stuck · 3 actions · 3 h ago' },
    ]);
  });

  it('lists only the newest few', () => {
    const many = Array.from({ length: HISTORY_ROWS + 4 }, (_, i) => record(`r${i}`));
    expect(historyRows(many, 0)).toHaveLength(HISTORY_ROWS);
  });
});

describe('the bar', () => {
  it('says what it is aimed at', () => {
    expect(targetLabel({ ...EMPTY_FORM, app: '  ' })).toBe('Whole screen');
    expect(targetLabel({ ...EMPTY_FORM, app: ' Mail ' })).toBe('Mail');
  });

  it('shows how the last run ended, the run now, why it cannot start, or ready', () => {
    expect(statusLine(EMPTY_PANEL, null)).toBe('Ready');
    expect(statusLine(EMPTY_PANEL, 'say what Flex Pilot should do')).toBe('say what Flex Pilot should do');
    const working = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: { ...view('r1', 'working'), steps: 1 } });
    expect(statusLine(working, null)).toBe(`${phaseLabel('working')} · 1 step`);
    const ended = reduceFlexPilot(working, { type: 'finished', id: 'r1', result: { status: 'done', summary: 'sent', turns: 1, commands: 1 }, timing: timing(0, 0, 0) });
    expect(statusLine(ended, 'anything')).toBe('Done: sent');
  });

  it('closes when a task takes over the pointer, and lists the modes from showing to taking over', () => {
    expect(closesOnStart({ ...EMPTY_FORM, mode: 'drive' })).toBe(true);
    for (const mode of ['guide', 'dry-run', 'background'] as const) expect(closesOnStart({ ...EMPTY_FORM, mode })).toBe(false);
    expect(MODE_CHOICES.map((choice) => choice.mode)).toEqual(['guide', 'dry-run', 'background', 'drive']);
  });
});

describe('a spoken task answered aloud', () => {
  it('says what Flex Pilot says, that it asks, and how it ended, on one line', () => {
    expect(spokenUpdate({ type: 'said', text: 'Opening\n  Mail' })).toBe('Opening Mail');
    expect(spokenUpdate({ type: 'confirm', id: 'c', summary: 'press Send', reason: 'it sends mail', expiresAt: 0 })).toBe('Flex Pilot asks: press Send. Answer in the Flex Pilot bar.');
    expect(spokenUpdate({ type: 'finished', id: 'r', result: { status: 'done', summary: 'sent', turns: 1, commands: 1 }, timing: timing(0, 0, 0) })).toBe('Done: sent');
    expect(spokenUpdate({ type: 'line', line: 'click 1 1', outcome: 'dispatched' })).toBeNull();
    expect(spokenUpdate({ type: 'said', text: ' ' })).toBeNull();
    expect(spokenUpdate({ type: 'said', text: 'x'.repeat(900) })!.length).toBe(300);
  });
});

describe('changing a running task', () => {
  it('is offered while the run plans, acts or asks, not once it ended', () => {
    expect(canSteer(EMPTY_PANEL)).toBe(false);
    const working = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: view('r1', 'working') });
    expect(canSteer(working)).toBe(true);
    const ended = reduceFlexPilot(working, { type: 'finished', id: 'r1', result: { status: 'done', summary: 'ok', turns: 1, commands: 1 }, timing: timing(0, 0, 0) });
    expect(canSteer(ended)).toBe(false);
  });
});

describe('a spoken task', () => {
  const ready = { heard: true, listening: false, transcribing: false, running: false, problem: null };
  it('starts once the user has spoken and the last words are written', () => {
    expect(spokenTaskReady(ready)).toBe(true);
  });
  it('waits while listening or transcribing, and never starts unheard, during a run or with a problem', () => {
    expect(spokenTaskReady({ ...ready, listening: true })).toBe(false);
    expect(spokenTaskReady({ ...ready, transcribing: true })).toBe(false);
    expect(spokenTaskReady({ ...ready, heard: false })).toBe(false);
    expect(spokenTaskReady({ ...ready, running: true })).toBe(false);
    expect(spokenTaskReady({ ...ready, problem: 'Drive mode moves your pointer: allow it first' })).toBe(false);
  });

  it('says under a line why it did not run as planned', () => {
    expect(lineReason('failed', 'Notes is not allowed yet')).toBe('Notes is not allowed yet');
    expect(lineReason('rejected', '  answer   needs\n text ')).toBe('answer needs text');
    expect(lineReason('dispatched', 'anything')).toBeNull();
    expect(lineReason('shown', 'anything')).toBeNull();
    expect(lineReason('failed', undefined)).toBeNull();
    const long = lineReason('failed', 'x'.repeat(500))!;
    expect(long).toHaveLength(200);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('switching between talking and typing', () => {
  const key = (k: string, mods: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });

  it('is ⌘D on macOS and Ctrl+D elsewhere, with nothing else held', () => {
    expect(isVoiceSwitchKey(key('d', { metaKey: true }), true)).toBe(true);
    expect(isVoiceSwitchKey(key('D', { metaKey: true }), true)).toBe(true);
    expect(isVoiceSwitchKey(key('d', { ctrlKey: true }), true)).toBe(false);
    // ⇧⌘D opens Changes in the app window: never the switch.
    expect(isVoiceSwitchKey(key('d', { metaKey: true, shiftKey: true }), true)).toBe(false);
    expect(isVoiceSwitchKey(key('d', { ctrlKey: true }), false)).toBe(true);
    expect(isVoiceSwitchKey(key('d', { ctrlKey: true, altKey: true }), false)).toBe(false);
    expect(isVoiceSwitchKey(key('e', { metaKey: true }), true)).toBe(false);
    expect(voiceSwitchHint(true)).toBe('⌘D talk or type');
    expect(voiceSwitchHint(false)).toBe('Ctrl+D talk or type');
  });

  it('stops listening to type, and starts only when the microphone may listen', () => {
    expect(voiceSwitch({ listening: true, muted: false, running: false })).toBe('stop');
    expect(voiceSwitch({ listening: true, muted: true, running: false })).toBe('stop');
    expect(voiceSwitch({ listening: false, muted: false, running: false })).toBe('start');
    expect(voiceSwitch({ listening: false, muted: true, running: false })).toBe('none');
    expect(voiceSwitch({ listening: false, muted: false, running: true })).toBe('none');
  });
});

describe('routines in the bar', () => {
  const plan = { request: 'find Groceries in Notes', app: 'Notes', steps: [{ action: 'press' as const, role: 'AXButton', label: 'Search' }, { action: 'plan' as const }] };

  it('keeps the routine a finished run offers, and drops it for the next run', () => {
    let panel = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: view('r1') });
    panel = reduceFlexPilot(panel, { type: 'finished', id: 'r1', result: { status: 'done', summary: '', turns: 1, commands: 1 }, timing: timing(0, 0, 0), routine: plan });
    expect(panel.routine).toEqual(plan);
    expect(reduceFlexPilot(panel, { type: 'state', view: view('r2') }).routine).toBeNull();
  });

  it('describes the steps, names the routine after its request, and lists routines', () => {
    expect(routineSteps(plan)).toEqual(['Press the button "Search"', 'Flex Pilot looks at the screen and finishes the task']);
    expect(defaultRoutineName('find Groceries in Notes')).toBe('find Groceries in Notes');
    expect(defaultRoutineName('open the shared folder and then rename every file in it to lowercase')).toBe('open the shared folder and then rename');
    expect(routineRows([{ name: 'Find', plan, savedAt: 1 }, { name: 'Screen', plan: { ...plan, app: null, steps: [plan.steps[0]!] }, savedAt: 2 }])).toEqual([
      { name: 'Find', detail: '2 steps · Notes', steps: routineSteps(plan) },
      { name: 'Screen', detail: '1 step · the whole screen', steps: ['Press the button "Search"'] },
    ]);
    expect(routineTask('Find')).toBe('run Find');
  });
});

describe('written answers', () => {
  it('keeps the latest answer and lists it, and reads it aloud for a spoken task', () => {
    let panel = reduceFlexPilot(EMPTY_PANEL, { type: 'state', view: view('r1') });
    panel = reduceFlexPilot(panel, { type: 'answer', text: 'Use File, then Share.' });
    expect(panel.answer).toBe('Use File, then Share.');
    expect(panel.log.at(-1)).toMatchObject({ kind: 'said', text: 'Use File, then Share.' });
    expect(spokenUpdate({ type: 'answer', text: 'Use File, then Share.' })).toBe('Use File, then Share.');
    expect(reduceFlexPilot(panel, { type: 'state', view: view('r2') }).answer).toBeNull();
  });
});

describe('the task book in the bar', () => {
  it('marks a planner\'s suggestion as waiting for Start', () => {
    expect(bookRows([
      { id: 1, title: 'open Mail', origin: 'user', mode: 'guide', app: 'Mail' },
      { id: 2, title: 'archive it', origin: 'model', mode: 'background', app: null },
    ])).toEqual([
      { id: 1, title: 'open Mail', suggested: false, detail: 'Next, Show me in Mail' },
      { id: 2, title: 'archive it', suggested: true, detail: 'Suggested by Flex Pilot: starts only if you press Start' },
    ]);
  });
});

describe('the MCP setup status', () => {
  it('says whether agents can reach Flex Pilot and what to do when not', () => {
    expect(mcpStatusLine({ allowed: true, listening: true })).toMatch(/^Ready/);
    expect(mcpStatusLine({ allowed: true, listening: false })).toMatch(/not listening yet/);
    expect(mcpStatusLine({ allowed: false, listening: false })).toMatch(/^Off: turn on "Let other programs use Flex Pilot"/);
  });
});

describe('what Flex Pilot spent', () => {
  it('shows today against the daily limit when one is set', () => {
    expect(usageLine(null)).toBeNull();
    expect(usageLine({ todayUsd: 0.4234, dailyLimitUsd: 5, lastTask: null })).toBe('Today $0.42 of $5.00');
    expect(usageLine({ todayUsd: 1, dailyLimitUsd: null, lastTask: null })).toBe('Today $1.00');
  });

  it('shows what the shown task cost, and nothing for another one', () => {
    const usage = { todayUsd: 1, dailyLimitUsd: null, lastTask: { id: 'r1', usd: 0.031 } };
    expect(taskCostLine(usage, 'r1')).toBe('This task cost about $0.03.');
    expect(taskCostLine(usage, 'r2')).toBeNull();
    expect(taskCostLine(null, 'r1')).toBeNull();
  });
});
