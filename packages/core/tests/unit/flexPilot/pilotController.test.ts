import { describe, expect, it } from 'vitest';
import type { DesktopActRequest, DesktopCaptureResult, DesktopControlBridge } from '../../../src/types/desktopControl.js';
import { isPilotOwnerId, startRequestProblem, verdict, type PlannerModel, type TaskResult } from '../../../src/services/flexPilot/index.js';
import type { AppAccessDecision } from '../../../src/services/desktopControl/appPolicy.js';
import type { DecisionModel } from '../../../src/services/flexPilot/decide/structuredDecider.js';
import { PilotController, type PilotControllerDeps, type PilotHostEvent } from '../../../src/services/flexPilot/desktop/index.js';

function capture(n: number): DesktopCaptureResult {
  return {
    kind: 'desktop_screenshot',
    screenshot_id: `shot-${n}`,
    mimeType: 'image/png',
    dataUrl: `data:image/png;base64,AAA${n}`,
    imageWidth: 800,
    imageHeight: 600,
    logicalBounds: { x: 0, y: 0, width: 800, height: 600 },
    scaleFactor: 1,
    targetType: 'display',
    capturedAt: 0,
  };
}

function setup(
  replies: string[] | ((signal: AbortSignal) => AsyncIterable<string>),
  opts: {
    vision?: boolean;
    confirmTyped?: boolean;
    app?: (name: string) => AppAccessDecision['status'];
    opener?: boolean;
    overlay?: boolean;
    guidance?: PilotControllerDeps['guidance'];
    /** The process a look at an app comes from; a look at an app with none throws as the service does. */
    pidOf?: (app: string) => number | undefined;
    /** The checker's answers to "is it done?", one per check; without it no checker is given. */
    doneScores?: number[];
    checkerCanSee?: boolean;
    /** How soon a yes counts; 0 here unless a case checks it. */
    settleMs?: number;
    countdownSeconds?: () => number;
    flagged?: PilotControllerDeps['flagged'];
  } = {},
) {
  const acts: { owner: string; req: DesktopActRequest }[] = [];
  const stopped: string[] = [];
  const events: PilotHostEvent[] = [];
  /** The app each look was aimed at (undefined = the whole screen). */
  const looks: (string | undefined)[] = [];
  /** The process each look named (undefined = none). */
  const lookPids: (number | undefined)[] = [];
  let shot = 0;
  const bridge: Pick<DesktopControlBridge, 'act' | 'accessibility' | 'observe' | 'stop' | 'resolveTargetApp'> = {
    async resolveTargetApp(req) {
      return { pid: 7, appName: req.appName ?? 'Notes', appId: `app.${(req.appName ?? 'Notes').toLowerCase()}` };
    },
    async act(owner, req) {
      acts.push({ owner, req });
      return { kind: 'desktop_action_result', ok: true, appliedMode: 'background', message: 'ok' };
    },
    async accessibility() {
      return { kind: 'desktop_action_result', ok: true, appliedMode: 'ax', message: 'ok' };
    },
    async observe(_owner, req) {
      looks.push('appName' in req ? req.appName : undefined);
      lookPids.push('pid' in req ? req.pid : undefined);
      const app = 'appName' in req ? req.appName : undefined;
      if (!opts.pidOf || !app) return capture(++shot);
      const pid = opts.pidOf(app);
      if (pid === undefined) throw Object.assign(new Error(`${app} has no window on screen.`), { code: 'app_window_missing' });
      return { ...capture(++shot), window: { windowId: `w-${pid}`, pid, appName: app, appId: `app.${app}`, title: '', bounds: { x: 0, y: 0, width: 800, height: 600 }, displayId: '1', isFocused: true, isMinimized: false } };
    },
    async stop(owner) {
      stopped.push(owner);
    },
  };
  let turn = 0;
  const texts: string[] = [];
  const planner: PlannerModel = {
    name: 'openai:gpt-5',
    vision: opts.vision ?? true,
    stream: (request, signal) =>
      (texts.push(request.text),
      typeof replies === 'function'
        ? replies(signal)
        : (async function* () {
            yield replies[turn++] ?? 'say "nothing left"\n';
          })()),
  };
  let ids = 0;
  const opened: unknown[][] = [];
  const shown: unknown[] = [];
  /** Each check of a finished task: the images it was shown. */
  const checks: unknown[][] = [];
  const checker: DecisionModel | undefined = opts.doneScores
    ? {
        name: 'openai:gpt-5-mini',
        vision: opts.checkerCanSee ?? true,
        async ask(request) {
          checks.push([...request.images]);
          const probability = opts.doneScores!.shift() ?? 0;
          return JSON.stringify({ answers: [{ name: 'step_done', type: 'predicate', probability }] });
        },
      }
    : undefined;
  const controller = new PilotController({
    // Looks after input wait for a change; these fakes never change, so the waits are instant.
    observerWait: async () => undefined,
    confirmSettleMs: opts.settleMs ?? 0,
    countdownSeconds: opts.countdownSeconds,
    checker: checker ? () => checker : undefined,
    overlay: opts.overlay ? { show: (shapes) => void shown.push(shapes.map((x) => x.kind)), clear: (ms) => void shown.push(`clear ${ms}`) } : undefined,
    opener: opts.opener
      ? {
          openLink: async (url) => void opened.push(['link', url]),
          openFolder: async (folder) => void opened.push(['folder', folder]),
          openApp: async (name, options) => void opened.push(['app', name, options]),
        }
      : undefined,
    guidance: opts.guidance,
    flagged: opts.flagged,
    now: () => 1234,
    bridge,
    platform: 'darwin',
    planner: () => planner,
    evaluateApp: (target) => ({ status: opts.app?.(target.appName) ?? 'allowed', reason: `policy says ${opts.app?.(target.appName) ?? 'allowed'}` }) as AppAccessDecision,
    textRules: opts.confirmTyped ? (text) => (text.includes('rm') ? verdict('confirm', 'risky text') : null) : () => null,
    emit: (event) => events.push(event),
    newId: () => `id-${++ids}`,
  });
  const finished = () =>
    new Promise<TaskResult>((resolve) => {
      const check = () => {
        const done = events.find((e): e is Extract<PilotHostEvent, { type: 'finished' }> => e.type === 'finished');
        if (done) resolve(done.result);
        else setTimeout(check, 1);
      };
      check();
    });
  const confirmation = () =>
    new Promise<Extract<PilotHostEvent, { type: 'confirm' }>>((resolve) => {
      const check = () => {
        const asked = events.find((e): e is Extract<PilotHostEvent, { type: 'confirm' }> => e.type === 'confirm');
        if (asked) resolve(asked);
        else setTimeout(check, 1);
      };
      check();
    });
  return { controller, acts, stopped, events, finished, confirmation, opened, shown, texts, looks, lookPids, checks };
}

describe('the Flex Pilot controller', () => {
  it('runs a task to the end as a pilot, then releases the desktop', async () => {
    const t = setup(['click 400 300\n', 'done "clicked it"\n']);
    expect(t.controller.start({ task: 'click the button', mode: 'background', app: 'Mail' })).toEqual({ started: true, id: 'id-1' });
    expect(t.controller.view()).toMatchObject({ id: 'id-1', mode: 'background', app: 'Mail' });
    const result = await t.finished();
    expect(result).toMatchObject({ status: 'done', summary: 'clicked it', commands: 1 });
    expect(t.acts).toHaveLength(1);
    expect(isPilotOwnerId(t.acts[0].owner)).toBe(true);
    expect(t.acts[0].req).toMatchObject({ action: 'click', x: 400, y: 300, focusMode: 'background', appName: 'Mail', screenshot_id: 'shot-1' });
    expect(t.events).toContainEqual({ type: 'line', line: 'click 400 300', outcome: 'dispatched', reason: undefined });
    expect(t.events.some((e) => e.type === 'state' && e.view.phase === 'thinking')).toBe(true);
    expect(t.stopped).toEqual([t.acts[0].owner]);
    expect(t.controller.view()).toBeNull();
    const finished = t.events.find((e) => e.type === 'finished');
    expect(finished?.type === 'finished' && finished.timing.total.count).toBe(1);
    expect(finished?.type === 'finished' && finished.timing.observation.count).toBe(1);
  });

  it('runs one task at a time', async () => {
    const t = setup(['done "ok"\n']);
    t.controller.start({ task: 'one', mode: 'background' });
    expect(t.controller.start({ task: 'two', mode: 'background' })).toEqual({ started: false, reason: 'Flex Pilot is already working; stop it first' });
    await t.finished();
    expect(t.controller.start({ task: 'three', mode: 'background' })).toMatchObject({ started: true });
  });

  it('checks every part of a start request from a window', () => {
    expect(startRequestProblem({ task: '  ', mode: 'background' })).toBe('say what Flex Pilot should do');
    expect(startRequestProblem({ task: 'x'.repeat(4001), mode: 'background' })).toContain('longer than 4000');
    expect(startRequestProblem({ task: 'x', mode: 'act' as never })).toBe('unknown mode');
    expect(startRequestProblem({ task: 'x', mode: 'background', app: 7 as never })).toBe('invalid app');
    expect(startRequestProblem({ task: 'x', mode: 'background', driveConsent: 'yes' as never })).toBe('invalid consent');
    expect(startRequestProblem({ task: 'x', mode: 'drive' })).toContain('allow it first');
    expect(startRequestProblem({ task: 'x', mode: 'background', pace: 'warp' as never })).toBe('unknown pace');
    expect(startRequestProblem({ task: 'x', mode: 'background', pace: 'deliberate' })).toBeNull();
    expect(startRequestProblem(null as never)).toBe('invalid request');
    expect(startRequestProblem({ task: 'x', mode: 'drive', driveConsent: true })).toBeNull();
    const t = setup([]);
    expect(t.controller.start({ task: '', mode: 'background' })).toMatchObject({ started: false });
    expect(t.controller.view()).toBeNull();
  });

  it('drives the real pointer only with consent', async () => {
    const t = setup(['click 1 1\n', 'done "ok"\n']);
    t.controller.start({ task: 'x', mode: 'drive', app: 'Notes', driveConsent: true });
    expect(await t.finished()).toMatchObject({ status: 'done' });
    expect(t.acts[0].req.focusMode).toBe('foreground');
  });

  it('stops at once: nothing more is posted and the desktop is released', async () => {
    const t = setup((signal) =>
      (async function* () {
        yield 'click 1 1\n';
        await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
        yield 'click 2 2\n';
      })(),
    );
    t.controller.start({ task: 'x', mode: 'background' });
    while (t.acts.length === 0) await new Promise((r) => setTimeout(r, 1));
    await t.controller.stop();
    expect((await t.finished()).status).toBe('stopped');
    expect(t.acts).toHaveLength(1);
    expect(t.stopped.length).toBeGreaterThanOrEqual(1);
    expect(t.controller.view()).toBeNull();
  });

  it('asks before a risky line and posts it only on a yes', async () => {
    const t = setup(['type "rm -x"\n', 'done "typed"\n'], { confirmTyped: true });
    t.controller.start({ task: 'enter the cleanup command', mode: 'background' });
    const asked = await t.confirmation();
    expect(asked).toMatchObject({ summary: expect.stringContaining('rm -x'), reason: 'risky text' });
    expect(t.acts).toHaveLength(0);
    expect(t.controller.answer('not-an-id', true)).toBe('unknown');
    expect(t.controller.answer(asked.id, true)).toBe('accepted');
    expect(await t.finished()).toMatchObject({ status: 'done' });
    expect(t.acts.map((a) => a.req.action)).toEqual(['type_text']);
  });

  it('keeps a redacted record of each flagged step and what became of it', async () => {
    const flagged: unknown[] = [];
    const yes = setup(['type "rm -x"\n', 'done "typed"\n'], { confirmTyped: true, flagged: (step) => void flagged.push(step) });
    yes.controller.start({ task: 'enter the cleanup command', mode: 'background', app: 'Terminal' });
    yes.controller.answer((await yes.confirmation()).id, true);
    await yes.finished();
    const no = setup(['type "rm -x"\n'], { confirmTyped: true, countdownSeconds: () => 1, flagged: (step) => void flagged.push(step) });
    no.controller.start({ task: 'enter the cleanup command', mode: 'background' });
    await no.finished();
    expect(flagged).toEqual([
      { at: 1234, app: 'Terminal', line: 'type "…"', reason: 'risky text (confirmed by user)', outcome: 'allowed' },
      { at: 1234, app: null, line: 'type "…"', reason: 'risky text (not confirmed)', outcome: 'declined' },
    ]);
    // Steps nobody flagged leave no record.
    const plain = setup(['click 400 300\n', 'done "ok"\n'], { flagged: (step) => void flagged.push(step) });
    plain.controller.start({ task: 'click', mode: 'background' });
    await plain.finished();
    expect(flagged).toHaveLength(2);
  });

  it('counts a risky question down from the setting and ends it as a no, posting nothing', async () => {
    const t = setup(['type "rm -x"\n', 'done "typed"\n'], { confirmTyped: true, countdownSeconds: () => 1 });
    t.controller.start({ task: 'enter the cleanup command', mode: 'background' });
    const asked = await t.confirmation();
    expect(asked).toMatchObject({ countdownMs: 1000 });
    expect(await t.finished()).toMatchObject({ status: 'denied' });
    expect(t.acts).toHaveLength(0);
    expect(t.events).toContainEqual({ type: 'confirm-ended', id: asked.id, how: 'timed_out' });
  });

  it('ignores a yes that comes the moment the question appears', async () => {
    const t = setup(['type "rm -x"\n', 'done "typed"\n'], { confirmTyped: true, settleMs: 60_000 });
    t.controller.start({ task: 'enter the cleanup command', mode: 'background' });
    const asked = await t.confirmation();
    expect(t.controller.answer(asked.id, true)).toBe('early');
    expect(t.acts).toHaveLength(0);
    expect(t.controller.answer(asked.id, false)).toBe('accepted');
    expect(await t.finished()).toMatchObject({ status: 'denied' });
  });

  it('holds a question while the user reads it, and says so to the bar', async () => {
    const t = setup(['type "rm -x"\n', 'done "typed"\n'], { confirmTyped: true, countdownSeconds: () => 1 });
    t.controller.start({ task: 'enter the cleanup command', mode: 'background' });
    const asked = await t.confirmation();
    t.controller.hold(asked.id, true);
    t.controller.hold('not-an-id', true);
    const held = t.events.filter((e): e is Extract<PilotHostEvent, { type: 'confirm' }> => e.type === 'confirm' && e.id === asked.id);
    expect(held.at(-1)).toMatchObject({ held: true, countdownMs: 1000 });
    await new Promise((r) => setTimeout(r, 1200));
    expect(t.acts).toHaveLength(0);
    expect(t.controller.answer(asked.id, true)).toBe('accepted');
    expect(await t.finished()).toMatchObject({ status: 'done' });
  });

  it('ends the task on a no, posting nothing', async () => {
    const t = setup(['type "rm -x"\n', 'done "typed"\n'], { confirmTyped: true });
    t.controller.start({ task: 'enter the cleanup command', mode: 'background' });
    const asked = await t.confirmation();
    expect(t.controller.answer(asked.id, false)).toBe('accepted');
    expect(await t.finished()).toMatchObject({ status: 'denied' });
    expect(t.acts).toHaveLength(0);
    expect(t.events).toContainEqual({ type: 'confirm-ended', id: asked.id, how: 'declined' });
  });

  it('ends a question as a no when the run stops', async () => {
    const t = setup(['type "rm -x"\n'], { confirmTyped: true });
    t.controller.start({ task: 'enter the cleanup command', mode: 'background' });
    const asked = await t.confirmation();
    await t.controller.stop();
    expect(t.events).toContainEqual({ type: 'confirm-ended', id: asked.id, how: 'cancelled' });
    expect(t.controller.answer(asked.id, true)).toBe('unknown');
    expect(t.acts).toHaveLength(0);
  });

  it('does not start without a planner model', () => {
    const controller = new PilotController({
      bridge: {} as never,
      platform: 'darwin',
      planner: () => null,
      emit: () => undefined,
      newId: () => 'x',
    });
    expect(controller.start({ task: 'x', mode: 'background' })).toEqual({ started: false, reason: 'Flex Pilot needs a model; set one up in Settings' });
  });

  it('does not start with a planner that cannot see', () => {
    const t = setup(['click 1 1\n'], { vision: false });
    expect(t.controller.start({ task: 'x', mode: 'background' })).toEqual({ started: false, reason: 'openai:gpt-5 cannot see the screen; choose one that can in Settings › Flex Pilot' });
    expect(t.controller.view()).toBeNull();
  });

  it('passes on what the planner says', async () => {
    const t = setup(['say "Looking for it"\ndone "ok"\n']);
    t.controller.start({ task: 'x', mode: 'guide' });
    await t.finished();
    expect(t.events).toContainEqual({ type: 'said', text: 'Looking for it' });
  });

  it('refuses a run aimed at a protected app before it starts', () => {
    const t = setup([], { app: (name) => (name === '1Password' ? 'blocked' : 'allowed') });
    expect(t.controller.start({ task: 'x', mode: 'background', app: '1Password' })).toEqual({ started: false, reason: 'policy says blocked' });
    expect(t.controller.view()).toBeNull();
  });

  it('ends the task when an action lands in a blocked app, posting nothing', async () => {
    // A whole-screen run: the click resolves to the app under it, here Notes, which is blocked.
    const t = setup(['click 1 1\n', 'done "ok"\n'], { app: (name) => (name === 'Notes' ? 'blocked' : 'allowed') });
    t.controller.start({ task: 'x', mode: 'background' });
    expect(await t.finished()).toMatchObject({ status: 'denied', summary: 'policy says blocked' });
    expect(t.acts).toHaveLength(0);
  });

  it('asks once to control an app that is not yet allowed, as its own question', async () => {
    const t = setup(['click 1 1\nclick 2 2\n', 'done "ok"\n'], { app: () => 'ask' });
    t.controller.start({ task: 'x', mode: 'background', app: 'Notes' });
    const asked = await t.confirmation();
    expect(asked).toMatchObject({ summary: 'Let Flex Pilot control Notes', reason: 'policy says ask' });
    // Allowing an app is not a risky action: it waits the full minute, with no countdown.
    expect(asked.countdownMs).toBeUndefined();
    expect(t.acts).toHaveLength(0);
    t.controller.answer(asked.id, true);
    expect(await t.finished()).toMatchObject({ status: 'done' });
    expect(t.acts).toHaveLength(2);
    expect(t.events.filter((e) => e.type === 'confirm')).toHaveLength(1);
  });

  it('ends the task when the user does not allow the app', async () => {
    const t = setup(['click 1 1\n', 'click 1 1\n', 'done "ok"\n'], { app: () => 'ask' });
    t.controller.start({ task: 'x', mode: 'background', app: 'Notes' });
    const asked = await t.confirmation();
    t.controller.answer(asked.id, false);
    expect(await t.finished()).toMatchObject({ status: 'denied', summary: 'you did not allow control of Notes' });
    expect(t.acts).toHaveLength(0);
    expect(t.events).toContainEqual({ type: 'line', line: 'click 1 1', outcome: 'refused', reason: 'you did not allow control of Notes' });
  });

  it('runs an exact phrase without asking the model, through the same gate', async () => {
    let asked = 0;
    const t = setup(() => {
      asked++;
      return (async function* () { yield 'say "model"\n'; })();
    });
    t.controller.start({ task: 'scroll down', mode: 'background' });
    expect(await t.finished()).toMatchObject({ status: 'done', summary: 'scroll down', commands: 1 });
    expect(asked).toBe(0);
    expect(t.acts.map((a) => a.req.action)).toEqual(['scroll']);
  });

  it('opens an app through the app policy, keeping the user\'s app in front in the background', async () => {
    const t = setup(['open "Notes"\nopen "Downloads"\n', 'done "ok"\n'], { opener: true });
    t.controller.start({ task: 'show me my notes and downloads', mode: 'background' });
    expect(await t.finished()).toMatchObject({ status: 'done' });
    expect(t.opened).toEqual([['app', 'Notes', { background: true }], ['folder', 'downloads']]);
    const drive = setup(['open "Notes"\n', 'done "ok"\n'], { opener: true });
    drive.controller.start({ task: 'show me my notes', mode: 'drive', app: 'Notes', driveConsent: true });
    await drive.finished();
    expect(drive.opened).toEqual([['app', 'Notes', { background: false }]]);
  });

  it('offers a finished task as a routine, and never a task that was itself a routine', async () => {
    const t = setup(['open "Notes"\n', 'done "ok"\n'], { opener: true });
    t.controller.start({ task: 'show me my notes', mode: 'background', app: null });
    await t.finished();
    const finished = t.events.find((e) => e.type === 'finished');
    expect(finished?.type === 'finished' && finished.routine).toEqual({ request: 'show me my notes', app: null, steps: [{ action: 'open', label: 'Notes' }] });

    const replay = setup([], { opener: true });
    const routine = { request: 'open my notes', app: null, steps: [{ action: 'open' as const, label: 'Notes' }] };
    expect(replay.controller.start({ task: 'open my notes', mode: 'background', app: null, routine })).toMatchObject({ started: true });
    expect(await replay.finished()).toMatchObject({ status: 'done', summary: 'open my notes' });
    // The routine ran without asking the model, through the same app policy and opener.
    expect(replay.texts).toEqual([]);
    expect(replay.opened).toEqual([['app', 'Notes', { background: true }]]);
    const replayed = replay.events.find((e) => e.type === 'finished');
    expect(replayed?.type === 'finished' && replayed.routine).toBeUndefined();
  });

  it('refuses a routine that does not match the task or does not pass the checks', () => {
    const t = setup([]);
    const routine = { request: 'open my notes', app: null, steps: [{ action: 'open' as const, label: 'Notes' }] };
    expect(t.controller.start({ task: 'something else', mode: 'background', routine })).toEqual({ started: false, reason: 'that routine cannot run' });
    expect(t.controller.start({ task: 'open my notes', mode: 'background', routine: { ...routine, steps: [{ action: 'open', label: '/etc' }] } })).toEqual({ started: false, reason: 'that routine cannot run' });
  });

  it('hands a routine step it cannot find to the planner, saying so', async () => {
    const t = setup(['done "finished by the planner"\n']);
    const routine = { request: 'make a note', app: 'Notes', steps: [{ action: 'press' as const, role: 'AXButton', label: 'New Note' }] };
    t.controller.start({ task: 'make a note', mode: 'background', app: 'Notes', routine });
    expect(await t.finished()).toMatchObject({ status: 'done', summary: 'finished by the planner' });
    expect(t.texts[0]).toContain('Saved routine: 0 of 1 steps ran');
    expect(t.acts).toEqual([]);
  });

  it('checks a claimed done on the screen with the checking model, and continues when it is not', async () => {
    const t = setup(['click 400 300\ndone "saved"\n', 'click 410 300\ndone "saved"\n'], { doneScores: [0.1, 0.2, 0.95] });
    t.controller.start({ task: 'save the note', mode: 'background', app: 'Notes' });
    expect(await t.finished()).toMatchObject({ status: 'done', turns: 2 });
    expect(t.checks).toHaveLength(3);
    expect(t.checks.every((images) => images.length === 1)).toBe(true);
    expect(t.texts[1]).toContain('not done yet');
  });

  it('takes a done as said when the checking model cannot see', async () => {
    const t = setup(['click 400 300\ndone "saved"\n'], { doneScores: [0], checkerCanSee: false });
    t.controller.start({ task: 'save the note', mode: 'background', app: 'Notes' });
    expect(await t.finished()).toMatchObject({ status: 'done', turns: 1 });
    expect(t.checks).toHaveLength(0);
  });

  it('stays with the process of its app it first saw, for every later look and action', async () => {
    const t = setup(['click 400 300\n', 'press "cmd+s"\n', 'done "saved"\n'], { pidOf: () => 7 });
    t.controller.start({ task: 'save the note', mode: 'background', app: 'Notes' });
    expect((await t.finished()).status).toBe('done');
    expect(t.lookPids[0]).toBeUndefined();
    expect(t.lookPids.slice(1).every((pid) => pid === 7)).toBe(true);
    expect(t.acts.length).toBeGreaterThan(0);
    expect(t.acts.every((a) => a.req.pid === 7 && a.req.appName === 'Notes')).toBe(true);
  });

  it('ends with the reason when its app has no window, without looking at the whole screen', async () => {
    const t = setup(['done "never"\n'], { pidOf: () => undefined });
    t.controller.start({ task: 'save the note', mode: 'background', app: 'Notes' });
    const result = await t.finished();
    expect(result.status).toBe('error');
    expect(result.summary).toContain('Notes has no window on screen');
    expect(t.looks.every((app) => app === 'Notes')).toBe(true);
    expect(t.acts).toHaveLength(0);
  });

  it('makes the app a Background task opens its app: later looks and keys go to it', async () => {
    const t = setup(['open "Notes"\n', 'type "hello"\n', 'done "ok"\n'], { opener: true });
    t.controller.start({ task: 'open Notes and type hello', mode: 'background' });
    expect(await t.finished()).toMatchObject({ status: 'done' });
    expect(t.looks[0]).toBeUndefined();
    expect(t.looks.slice(1).every((app) => app === 'Notes')).toBe(true);
    const typed = t.acts.find((a) => a.req.action === 'type_text');
    expect(typed?.req).toMatchObject({ appName: 'Notes', focusMode: 'background' });
    const views = t.events.filter((e): e is Extract<PilotHostEvent, { type: 'state' }> => e.type === 'state');
    expect(views.at(-1)?.view.app).toBe('Notes');
  });

  it('never moves a task off the app it was given, and leaves Take over on the whole screen', async () => {
    const aimed = setup(['open "Safari"\n', 'done "ok"\n'], { opener: true });
    aimed.controller.start({ task: 'x', mode: 'background', app: 'Notes' });
    await aimed.finished();
    expect(aimed.looks.every((app) => app === 'Notes')).toBe(true);
    const drive = setup(['open "Notes"\n', 'done "ok"\n'], { opener: true });
    drive.controller.start({ task: 'x', mode: 'drive', driveConsent: true });
    await drive.finished();
    expect(drive.looks.every((app) => app === undefined)).toBe(true);
  });

  it('never opens a protected app, and ends the task', async () => {
    const t = setup(['open "1Password"\n', 'done "ok"\n'], { opener: true, app: (name) => (name === '1Password' ? 'blocked' : 'allowed') });
    t.controller.start({ task: 'x', mode: 'background' });
    expect(await t.finished()).toMatchObject({ status: 'denied', summary: 'policy says blocked' });
    expect(t.opened).toEqual([]);
  });

  it('repeats the last scroll for "again" in the next task, without asking the model', async () => {
    let asked = 0;
    const replies = ['scroll 10 10 0 300\n', 'done "ok"\n'];
    const t = setup((_signal) => (async function* () {
      yield replies[asked++] ?? 'say "nothing left"\n';
    })());
    t.controller.start({ task: 'look further down the page', mode: 'background' });
    await t.finished();
    const first = t.acts.filter((a) => a.req.action === 'scroll');
    expect(first).toHaveLength(1);
    t.events.length = 0;
    const before = asked;
    t.controller.start({ task: 'again', mode: 'background' });
    expect(await t.finished()).toMatchObject({ status: 'done' });
    const scrolls = t.acts.filter((a) => a.req.action === 'scroll');
    expect(scrolls).toHaveLength(2);
    expect(scrolls[1]!.req).toMatchObject({ delta_x: first[0]!.req.delta_x, delta_y: first[0]!.req.delta_y });
    expect(asked).toBe(before);
  });

  it('ends the run when the desktop service pauses its control, saying why, and ignores other pauses', async () => {
    const t = setup((signal) =>
      (async function* () {
        yield 'click 1 1\n';
        await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
        yield 'click 2 2\n';
      })(),
    );
    t.controller.start({ task: 'x', mode: 'background' });
    while (t.acts.length === 0) await new Promise((r) => setTimeout(r, 1));
    const owner = t.acts[0]!.owner;
    // Another chat's pause, or this run's control going on, changes nothing.
    await t.controller.desktopStateChanged({ paused: true, pauseReason: 'manual', sessionName: 'some-chat' });
    await t.controller.desktopStateChanged({ paused: false, sessionName: owner });
    expect(t.controller.view()).not.toBeNull();
    await t.controller.desktopStateChanged({ paused: true, pauseReason: 'emergency_stop', sessionName: owner });
    expect(await t.finished()).toMatchObject({ status: 'stopped', summary: 'Flex Pilot stopped with the emergency stop shortcut' });
    expect(t.acts).toHaveLength(1);
    expect(t.stopped).toContain(owner);
  });

  it('shows Guide\'s drawings on the overlay without touching the app, and leaves them a moment', async () => {
    const t = setup(['box 1 1 50 50 "here"\npoint 20 20 "click"\n', 'done "shown"\n'], { overlay: true });
    t.controller.start({ task: 'show me where to send', mode: 'guide' });
    expect(await t.finished()).toMatchObject({ status: 'done' });
    expect(t.shown).toEqual(['clear 0', ['box'], ['box', 'pointer'], 'clear 10000']);
    expect(t.acts).toEqual([]);
  });

  it('reports a written answer as its own event, for the user to read or copy', async () => {
    const t = setup(['answer "Use File, then Share."\n', 'done "answered"\n'], { overlay: true });
    t.controller.start({ task: 'how do I share this?', mode: 'guide' });
    await t.finished();
    expect(t.events).toContainEqual({ type: 'answer', text: 'Use File, then Share.' });
    expect(t.acts).toEqual([]);
  });

  it('reports a task the planner suggests, and does nothing else with it', async () => {
    const t = setup(['task add "archive the newsletter too"\ndone "opened"\n']);
    t.controller.start({ task: 'open the newsletter', mode: 'background' });
    await t.finished();
    expect(t.events).toContainEqual({ type: 'task-suggested', text: 'archive the newsletter too' });
    expect(t.acts).toEqual([]);
  });

  it('clears drawings at once when the run is stopped', async () => {
    const t = setup(
      (signal) =>
        (async function* () {
          yield 'box 1 1 50 50\n';
          await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
        })(),
      { overlay: true },
    );
    t.controller.start({ task: 'show me', mode: 'guide' });
    while (t.shown.length < 2) await new Promise((r) => setTimeout(r, 1));
    await t.controller.stop();
    expect(t.shown.at(-1)).toBe('clear 0');
  });

  it('steers a running task: an open question ends as no and the next turn has the words', async () => {
    const asked: string[] = [];
    let turns = 0;
    const t = setup(
      () =>
        (async function* () {
          turns++;
          asked.push(String(turns));
          yield turns === 1 ? 'type "rm -rf old"\n' : 'done "used the new folder"\n';
        })(),
      { confirmTyped: true },
    );
    const { id } = t.controller.start({ task: 'clean up', mode: 'background', app: 'Terminal' }) as { id: string };
    const question = await t.confirmation();
    expect(t.controller.steer('other-id', 'no')).toEqual({ ok: false, reason: 'Flex Pilot is not working on that task' });
    expect(t.controller.steer(id, ' ')).toEqual({ ok: false, reason: 'say what to change' });
    expect(t.controller.steer(id, 'only the new folder')).toEqual({ ok: true });
    expect(await t.finished()).toMatchObject({ status: 'done', summary: 'used the new folder' });
    expect(t.events).toContainEqual({ type: 'confirm-ended', id: question.id, how: 'cancelled' });
    expect(t.acts.filter((a) => a.req.action === 'type')).toEqual([]);
    expect(t.controller.steer(id, 'too late')).toMatchObject({ ok: false });
  });

  it("tells the planner the user's instructions and the notes of the run's app", async () => {
    const asked: (string | null)[] = [];
    const t = setup(['done "ok"\n'], { guidance: (app) => (asked.push(app), { instructions: ['be brief'], appNotes: { app: 'Mail', lines: ['sign as Sam'] } }) });
    t.controller.start({ task: 'reply to Ann', mode: 'background', app: 'Mail' });
    await t.finished();
    expect(asked).toEqual(['Mail']);
    expect(t.texts[0]).toContain('- be brief');
    expect(t.texts[0]).toContain('- sign as Sam');
  });
});
