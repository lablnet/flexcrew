import { describe, expect, it } from 'vitest';
import { createFlexPilotHost } from './flexPilotHost.js';

function fakeController(opts: { refuse?: string } = {}) {
  const calls: unknown[][] = [];
  let current: { id: string } | null = null;
  let finish: ((result: { status: string; summary: string; turns: number; commands: number }) => void) | null = null;
  let runs = 0;
  return {
    calls,
    end: (summary: string) => finish?.({ status: 'done', summary, turns: 1, commands: 2 }),
    controller: {
      view: () => current,
      finished: (id: string) => (current?.id === id ? new Promise((resolve) => (finish = resolve)) : null),
      start: (request: unknown) => {
        calls.push(['start', request]);
        if (opts.refuse) return { started: false as const, reason: opts.refuse };
        current = { id: `run-${++runs}` };
        return { started: true as const, id: current.id };
      },
      stop: async () => {
        calls.push(['stop']);
        current = null;
      },
      answer: (id: string, approved: boolean) => {
        calls.push(['answer', id, approved]);
        return 'accepted' as const;
      },
      hold: (id: string, holding: boolean) => {
        calls.push(['hold', id, holding]);
      },
      steer: (id: string, text: unknown) => {
        calls.push(['steer', id, text]);
        return { ok: true as const };
      },
      dispose: async () => {
        calls.push(['dispose']);
      },
    },
  };
}

describe('the Flex Pilot host', () => {
  it('passes on only the known fields of a start request', async () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    await host.start({ task: 'open mail', mode: 'background', app: 'Mail', driveConsent: false, pace: 'fast', owner: 'chat-1', limits: { maxTurns: 999 } });
    expect(fake.calls).toEqual([['start', { task: 'open mail', mode: 'background', app: 'Mail', driveConsent: false, pace: 'fast' }]]);
  });

  it('uses the speed from Settings when the request names none', async () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never, { pace: () => 'deliberate' });
    await host.start({ task: 'open mail', mode: 'background', app: null });
    expect(fake.calls).toEqual([['start', { task: 'open mail', mode: 'background', app: null, driveConsent: undefined, pace: 'deliberate' }]]);
  });

  it('refuses a request that is not an object', async () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    for (const bad of [null, 'open mail', 7, ['open mail']]) expect(await host.start(bad)).toEqual({ started: false, reason: 'invalid request' });
    expect(fake.calls).toEqual([]);
  });

  it('asks whether spoken words were meant for Flex Pilot before starting them, and never about typed ones', async () => {
    const fake = fakeController();
    const asked: string[] = [];
    const host = createFlexPilotHost(fake.controller as never, {
      spokenProblem: async (text) => (asked.push(text), text.includes('call you') ? 'not meant for Flex Pilot' : null),
    });
    expect(await host.start({ task: 'I will call you back', mode: 'background', spoken: true })).toEqual({ started: false, reason: 'not meant for Flex Pilot' });
    expect(fake.calls).toEqual([]);
    expect(await host.start({ task: ' open mail ', mode: 'background', spoken: true })).toMatchObject({ started: true });
    // Typed, or `spoken` anything but true: no question.
    await host.stop();
    await host.start({ task: 'I will call you back', mode: 'background' });
    await host.stop();
    await host.start({ task: 'I will call you back', mode: 'background', spoken: 'yes' });
    expect(asked).toEqual(['I will call you back', 'open mail']);
    expect(fake.calls.filter((c) => c[0] === 'start')).toHaveLength(3);
  });

  it('asks nothing about a request that cannot start anyway', async () => {
    const asked: string[] = [];
    const host = createFlexPilotHost(fakeController().controller as never, { spokenProblem: async (text) => (asked.push(text), null) });
    expect(await host.start({ task: ' ', mode: 'background', spoken: true })).toMatchObject({ started: false });
    expect(await host.start({ task: 'go', mode: 'drive', spoken: true })).toMatchObject({ started: false });
    expect(asked).toEqual([]);
  });

  it('passes on added words only with a host-sized string id', () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    expect(host.steer(7, 'other file')).toEqual({ ok: false, reason: 'invalid request' });
    expect(host.steer('x'.repeat(129), 'other file')).toEqual({ ok: false, reason: 'invalid request' });
    expect(fake.calls).toEqual([]);
    expect(host.steer('run-1', 'other file')).toEqual({ ok: true });
    expect(fake.calls).toEqual([['steer', 'run-1', 'other file']]);
  });

  it('takes only a string id and a real boolean as an answer', () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    expect(host.answer('c-1', 'true')).toBe('invalid');
    expect(host.answer('c-1', 1)).toBe('invalid');
    expect(host.answer(7, true)).toBe('invalid');
    expect(host.answer('', true)).toBe('invalid');
    expect(host.answer('x'.repeat(129), true)).toBe('invalid');
    expect(fake.calls).toEqual([]);
    expect(host.answer('c-1', true)).toBe('accepted');
    expect(fake.calls).toEqual([['answer', 'c-1', true]]);
  });

  it('holds a question only for a string id and a real boolean', () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    host.hold('c-1', 'true');
    host.hold(7, true);
    host.hold('', true);
    host.hold('x'.repeat(129), false);
    expect(fake.calls).toEqual([]);
    host.hold('c-1', true);
    host.hold('c-1', false);
    expect(fake.calls).toEqual([['hold', 'c-1', true], ['hold', 'c-1', false]]);
  });

  it('stops and disposes through the controller', async () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    await host.stop();
    await host.dispose();
    expect(fake.calls).toEqual([['stop'], ['dispose']]);
  });

  it('runs a call\'s task with only the checked fields and answers when it ends', async () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    const answer = host.callTask(' open the File menu ', 'guide', 'Notes');
    await Promise.resolve();
    expect(fake.calls).toEqual([['start', { task: 'open the File menu', mode: 'guide', app: 'Notes' }]]);
    fake.end('Opened it\n# done'); // one line for the model to read out
    expect(JSON.parse(await answer)).toEqual({ ok: true, status: 'done', summary: 'Opened it # done', steps: 2 });
  });

  it('never starts Drive from a call, and passes on a refusal', async () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    expect(JSON.parse(await host.callTask('x', 'drive', null))).toEqual({ ok: false, error: 'mode must be one of background, guide, dry-run' });
    expect(JSON.parse(await host.callTask('', 'background', null))).toEqual({ ok: false, error: 'empty task' });
    expect(fake.calls).toEqual([]);
    const refusing = fakeController({ refuse: 'Flex Pilot is already working; stop it first' });
    expect(JSON.parse(await createFlexPilotHost(refusing.controller as never).callTask('x', undefined, undefined))).toEqual({ ok: false, error: 'Flex Pilot is already working; stop it first' });
  });

  it('stops on the call\'s word, and when the call ends stops only the run the call started', async () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    // A run started in the app goes on when a call ends.
    await host.start({ task: 'from the app', mode: 'background' });
    await host.callEnded();
    expect(fake.calls.filter((c) => c[0] === 'stop')).toEqual([]);
    await host.stop();
    void host.callTask('from the call', 'background', null);
    await Promise.resolve();
    await host.callEnded();
    expect(fake.calls.filter((c) => c[0] === 'stop')).toHaveLength(2);
    expect(JSON.parse(await host.callStop())).toEqual({ ok: true });
  });

  it('plans a past task again only in Dry-run, whatever the run was allowed', () => {
    const fake = fakeController();
    const record = { id: 'h1', task: 'send the report', mode: 'drive' as const, app: 'Mail', startedAt: 0, endedAt: 1, status: 'done' as const, summary: '', actions: 2, lines: [] };
    let cleared = false;
    const host = createFlexPilotHost(fake.controller as never, { history: { list: () => [record], find: (id) => (id === 'h1' ? record : null), clear: () => void (cleared = true) } });
    expect(host.history()).toEqual([record]);
    expect(host.replay(7)).toEqual({ started: false, reason: 'invalid request' });
    expect(host.replay('gone')).toEqual({ started: false, reason: 'that task is no longer in the history' });
    expect(host.replay('h1')).toMatchObject({ started: true });
    expect(fake.calls).toEqual([['start', { task: 'send the report', mode: 'dry-run', app: 'Mail' }]]);
    host.clearHistory();
    expect(cleared).toBe(true);
  });

  it('changes notes only through the core rules, and says what a reset cleared', () => {
    let stored = { instructions: '', apps: [] as { app: string; notes: string[] }[] };
    const writes: unknown[] = [];
    const host = createFlexPilotHost(fakeController().controller as never, { notes: { read: () => stored, write: (n) => { writes.push(n); stored = n; } } });
    expect(host.setInstructions('password: hunter2hunter2')).toMatchObject({ ok: false });
    expect(writes).toEqual([]);
    expect(host.setInstructions('be brief')).toMatchObject({ ok: true });
    expect(host.addAppNote('Mail', 'sign as Sam')).toMatchObject({ ok: true });
    expect(host.removeAppNote('Mail', '0')).toMatchObject({ ok: false });
    expect(host.notes()).toEqual({ instructions: 'be brief', apps: [{ app: 'Mail', notes: ['sign as Sam'] }] });
    expect(host.resetNotes()).toEqual({ notes: { instructions: '', apps: [] }, summary: 'Cleared your instructions and 1 app note.' });
    expect(host.notes()).toEqual({ instructions: '', apps: [] });
  });

  describe('memory', () => {
    const memoryHost = (opts: { on: boolean; refuse?: string }) => {
      let stored = { tasks: [] as { text: string; at: number }[], preferences: [] as { text: string; at: number }[] };
      const fake = fakeController({ refuse: opts.refuse });
      const host = createFlexPilotHost(fake.controller as never, {
        memory: { read: () => stored, write: (m) => { stored = m; } },
        memoryOn: () => opts.on,
        now: () => 42,
        history: { list: () => [], find: () => ({ task: 'old task', app: null }) as never, clear: () => undefined },
      });
      return { host, fake, stored: () => stored };
    };

    it('remembers a task the user started, and the preference it states', async () => {
      const { host, stored } = memoryHost({ on: true });
      await host.start({ task: 'Remember that I use Arc', mode: 'background', app: null });
      expect(stored()).toEqual({ tasks: [{ text: 'Remember that I use Arc', at: 42 }], preferences: [{ text: 'I use Arc', at: 42 }] });
      expect(host.memory()).toEqual(stored());
    });

    it('remembers nothing while memory is off, or for a task that did not start', async () => {
      const off = memoryHost({ on: false });
      await off.host.start({ task: 'Open Notes', mode: 'background', app: null });
      expect(off.stored().tasks).toEqual([]);
      const refused = memoryHost({ on: true, refuse: 'busy' });
      await refused.host.start({ task: 'Open Notes', mode: 'background', app: null });
      expect(refused.stored().tasks).toEqual([]);
    });

    it('never remembers a live call\'s task or a replay', async () => {
      const { host, fake, stored } = memoryHost({ on: true });
      const call = host.callTask('always use Safari', 'background', null);
      fake.end('ok');
      await call;
      host.replay('run-1');
      expect(stored()).toEqual({ tasks: [], preferences: [] });
    });

    it('forgets one entry or everything, through the core rules', async () => {
      const { host } = memoryHost({ on: true });
      await host.start({ task: 'Open Notes', mode: 'background', app: null });
      await host.start({ task: 'Open Mail', mode: 'background', app: null });
      expect(host.forgetMemory('tasks', 9)).toEqual({ ok: false, reason: 'that entry is gone' });
      expect(host.forgetMemory('tasks', 0)).toMatchObject({ ok: true });
      expect(host.memory().tasks.map((e) => e.text)).toEqual(['Open Notes']);
      expect(host.clearMemory().summary).toBe('Flex Pilot forgot your recent tasks and preferences.');
      expect(host.clearMemory().summary).toBe('There was nothing to forget.');
    });
  });

  describe('routines', () => {
    const plan = { request: 'make a note', app: 'Notes', steps: [{ action: 'press' as const, role: 'AXButton', label: 'New Note' }] };
    const routineHost = () => {
      let stored: { name: string; plan: typeof plan; savedAt: number }[] = [];
      const fake = fakeController();
      const host = createFlexPilotHost(fake.controller as never, {
        routines: { list: () => stored, write: (r) => { stored = [...r] as never; } },
        candidate: (id) => (id === 'run-1' ? plan : null),
        now: () => 7,
      });
      return { host, fake, stored: () => stored };
    };

    it('saves only the host\'s own record of a finished run, under a checked name', () => {
      const { host, stored } = routineHost();
      expect(host.saveRoutine('run-2', 'Note')).toEqual({ ok: false, reason: 'that task can no longer be saved as a routine' });
      expect(host.saveRoutine({ steps: [] }, 'Note')).toEqual({ ok: false, reason: 'invalid request' });
      expect(host.saveRoutine('run-1', '')).toEqual({ ok: false, reason: 'give the routine a name' });
      expect(host.saveRoutine('run-1', 'New note')).toMatchObject({ ok: true });
      expect(stored()).toEqual([{ name: 'New note', plan, savedAt: 7 }]);
      expect(host.routines()).toEqual(stored());
    });

    it('runs "run <name>" as the routine, with its own request and app', async () => {
      const { host, fake } = routineHost();
      host.saveRoutine('run-1', 'New note');
      await host.start({ task: 'run new note', mode: 'background', app: null });
      expect(fake.calls).toEqual([['start', { task: 'make a note', mode: 'background', app: 'Notes', driveConsent: undefined, pace: undefined, routine: plan }]]);
    });

    it('refuses a routine in a mode that does not act, or in Take over aimed at another app', async () => {
      const { host, fake } = routineHost();
      host.saveRoutine('run-1', 'New note');
      expect(await host.start({ task: 'run new note', mode: 'guide', app: null })).toEqual({ started: false, reason: 'a routine acts: choose In the background or Take over to run it' });
      expect(await host.start({ task: 'run new note', mode: 'drive', app: 'Mail', driveConsent: true })).toEqual({ started: false, reason: 'aim the bar at Notes to run this routine in Take over' });
      expect(fake.calls).toEqual([]);
      await host.start({ task: 'run new note', mode: 'drive', app: 'notes', driveConsent: true });
      expect(fake.calls).toHaveLength(1);
    });

    it('treats a name that is not saved, or no "run", as an ordinary task', async () => {
      const { host, fake } = routineHost();
      host.saveRoutine('run-1', 'New note');
      await host.start({ task: 'run something else', mode: 'background', app: null });
      await host.start({ task: 'new note', mode: 'background', app: null });
      expect(fake.calls.map((c) => (c[1] as { routine?: unknown }).routine)).toEqual([undefined, undefined]);
    });

    it('renames a routine through the core rules', () => {
      const { host, stored } = routineHost();
      host.saveRoutine('run-1', 'New note');
      expect(host.renameRoutine('new note', '')).toEqual({ ok: false, reason: 'give the routine a name' });
      expect(host.renameRoutine('new note', 'Quick note')).toMatchObject({ ok: true });
      expect(stored().map((r) => r.name)).toEqual(['Quick note']);
    });

    it('removes a routine by name', () => {
      const { host } = routineHost();
      host.saveRoutine('run-1', 'New note');
      expect(host.removeRoutine('other')).toEqual({ ok: false, reason: 'that routine is gone' });
      expect(host.removeRoutine('NEW NOTE')).toEqual({ ok: true, routines: [] });
    });
  });

  describe('the local connection for other programs', () => {
    it('starts a task like a call does: never Take over, never remembered', async () => {
      const fake = fakeController();
      let remembered = 0;
      const host = createFlexPilotHost(fake.controller as never, { memory: { read: () => ({ tasks: [], preferences: [] }), write: () => void remembered++ }, memoryOn: () => true, pace: () => 'fast' });
      expect(await host.remote.run('open Notes', 'drive' as never, 'Notes')).toEqual({ started: false, reason: 'mode must be one of background, guide, dry-run' });
      expect(await host.remote.run('  open Notes ', 'guide', 'Notes')).toEqual({ started: true, id: 'run-1' });
      expect(fake.calls).toEqual([['start', { task: 'open Notes', mode: 'guide', app: 'Notes', pace: 'fast' }]]);
      expect(remembered).toBe(0);
    });

    it('says how a task is going, waits for it, and reads a finished one from the history', async () => {
      const fake = fakeController();
      const record = { id: 'run-1', task: 'open Notes', status: 'done', summary: 'opened', actions: 2 };
      let ended = false;
      const host = createFlexPilotHost(fake.controller as never, { history: { list: () => [], find: (id) => (ended && id === 'run-1' ? record : null) as never, clear: () => undefined } });
      await host.remote.run('open Notes', 'background', null);
      expect(host.remote.status('run-9')).toEqual({ state: 'unknown', id: 'run-9' });
      const waiting = host.remote.wait('run-1', 60_000, new AbortController().signal);
      ended = true;
      fake.end('opened');
      await fake.controller.stop();
      expect(await waiting).toEqual({ state: 'finished', id: 'run-1', task: 'open Notes', status: 'done', summary: 'opened', steps: 2 });
    });

    it('stops waiting at the time limit or when the program goes away', async () => {
      const fake = fakeController();
      const host = createFlexPilotHost(fake.controller as never);
      await host.remote.run('open Notes', 'background', null);
      expect(await host.remote.wait('run-1', 5, new AbortController().signal)).toMatchObject({ state: 'running', id: 'run-1' });
      const gone = new AbortController();
      const waiting = host.remote.wait('run-1', 60_000, gone.signal);
      gone.abort();
      await expect(waiting).resolves.toBeDefined();
    });
  });

  describe('the task book', () => {
    const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

    it('starts a task at once when nothing runs, otherwise queues it and starts it when the run ends', async () => {
      const fake = fakeController();
      const host = createFlexPilotHost(fake.controller as never);
      expect(await host.queueTask({ task: 'open Notes', mode: 'background', app: null })).toMatchObject({ started: true, id: 'run-1' });
      expect(await host.queueTask({ task: 'open Mail', mode: 'guide', app: 'Mail' })).toMatchObject({ ok: true });
      expect(host.tasks().map((t) => [t.title, t.origin])).toEqual([['open Mail', 'user']]);
      fake.end('done');
      await fake.controller.stop();
      await tick();
      expect(fake.calls.filter((c) => c[0] === 'start').map((c) => (c[1] as { task: string; mode: string }).task)).toEqual(['open Notes', 'open Mail']);
      expect(host.tasks()).toEqual([]);
    });

    it('never queues Take over or a task that would be refused', async () => {
      const fake = fakeController();
      const host = createFlexPilotHost(fake.controller as never);
      await host.queueTask({ task: 'open Notes', mode: 'background', app: null });
      expect(await host.queueTask({ task: 'x', mode: 'drive', app: 'Notes', driveConsent: true })).toMatchObject({ ok: false });
      expect(await host.queueTask({ task: '', mode: 'background', app: null })).toMatchObject({ ok: false });
      expect(await host.queueTask(null)).toEqual({ ok: false, reason: 'invalid request' });
      expect(host.tasks()).toEqual([]);
    });

    it('lists a planner\'s suggestion and starts it only from the user\'s Start, with the bar\'s choice', async () => {
      const fake = fakeController();
      const host = createFlexPilotHost(fake.controller as never);
      host.taskSuggested('archive the newsletter');
      expect(host.tasks()).toMatchObject([{ title: 'archive the newsletter', origin: 'model' }]);
      await host.queueTask({ task: 'open Notes', mode: 'background', app: null });
      fake.end('done');
      await fake.controller.stop();
      await tick();
      // The run ended, but a suggestion never starts by itself.
      expect(fake.calls.filter((c) => c[0] === 'start')).toHaveLength(1);
      const id = host.tasks()[0]!.id;
      expect(await host.startTask(99, { mode: 'background', app: null })).toEqual({ started: false, reason: 'that task is no longer in the list' });
      expect(await host.startTask(id, { mode: 'guide', app: 'Mail' })).toMatchObject({ started: true });
      expect(fake.calls.at(-1)).toEqual(['start', { task: 'archive the newsletter', mode: 'guide', app: 'Mail', driveConsent: undefined, pace: undefined }]);
      expect(host.tasks()).toEqual([]);
    });

    it('removes a waiting task', () => {
      const host = createFlexPilotHost(fakeController().controller as never);
      host.taskSuggested('archive it');
      expect(host.removeTask(1)).toMatchObject({ ok: true });
      expect(host.removeTask(1)).toMatchObject({ ok: false });
    });
  });

  it('reports what Flex Pilot spent, or nothing without a source', () => {
    const usage = { todayUsd: 0.5, dailyLimitUsd: 5, lastTask: { id: 'run-1', usd: 0.1 } };
    expect(createFlexPilotHost(fakeController().controller as never, { usage: () => usage }).usage()).toEqual(usage);
    expect(createFlexPilotHost(fakeController().controller as never).usage()).toEqual({ todayUsd: 0, dailyLimitUsd: null, lastTask: null });
  });

  it('shows and deletes the record of flagged steps', () => {
    let steps = [{ at: 1, app: 'Mail', line: 'press #3', reason: 'sends', outcome: 'allowed' as const }];
    const host = createFlexPilotHost(fakeController().controller as never, { flagged: { list: () => steps, clear: () => void (steps = []) } });
    expect(host.flaggedSteps()).toHaveLength(1);
    host.clearFlaggedSteps();
    expect(host.flaggedSteps()).toEqual([]);
    expect(createFlexPilotHost(fakeController().controller as never).flaggedSteps()).toEqual([]);
  });

  it('decides readiness from what the probe found', async () => {
    const host = createFlexPilotHost(fakeController().controller as never, {
      probe: async () => ({ platform: 'darwin', privateMode: false, helper: true, permissions: { screenRecording: 'denied', accessibility: 'granted' }, model: { name: 'openai:gpt-5', vision: true } }),
    });
    const readiness = await host.readiness();
    expect(readiness.ready).toBe(false);
    expect(readiness.items.filter((i) => !i.ok).map((i) => i.id)).toEqual(['screen']);
    expect((await createFlexPilotHost(fakeController().controller as never).readiness()).ready).toBe(false);
  });
});
