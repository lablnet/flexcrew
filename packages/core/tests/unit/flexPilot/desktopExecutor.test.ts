import { describe, expect, it } from 'vitest';
import type { DesktopActRequest, DesktopCaptureResult, DesktopControlBridge, DesktopObserveRequest } from '../../../src/types/desktopControl.js';
import {
  PilotSessionMachine,
  PlanRunner,
  SafetyGate,
  TaskRunner,
  createPilotSession,
  parseAll,
  type PilotCommand,
  type PilotElementTable,
  type PlannerPort,
} from '../../../src/services/flexPilot/index.js';
import {
  DesktopExecutor,
  AppBinding,
  CHANGE_WAIT,
  DesktopObserver,
  WINDOW_WAIT,
  PilotScreen,
  desktopStepFor,
  helperCombo,
  rectToLogical,
  scrollLines,
  type DesktopExecutorDeps,
  type StepContext,
} from '../../../src/services/flexPilot/desktop/index.js';

const signal = new AbortController().signal;
const table: PilotElementTable = {
  get: (id) => (id === 1 ? { role: 'AXTextField', title: 'To', ref: 'ax-1' } : id === 2 ? { role: 'AXButton', title: 'Go' } : undefined),
};

function command(line: string): PilotCommand {
  const [parsed] = parseAll(`${line}\n`, { width: 800, height: 600, elements: table, platform: 'darwin' });
  if (!parsed || parsed.kind === 'rejected') throw new Error(`${line}: ${parsed?.reason}`);
  return parsed;
}

function capture(id: string, image = id, bounds = { x: 100, y: 50, width: 400, height: 300 }): DesktopCaptureResult {
  return {
    kind: 'desktop_screenshot',
    screenshot_id: id,
    mimeType: 'image/png',
    dataUrl: `data:image/png;base64,${image}`,
    imageWidth: 800,
    imageHeight: 600,
    logicalBounds: bounds,
    scaleFactor: 2,
    targetType: 'window',
    capturedAt: 0,
  };
}

/** A bridge that records calls; `act` answers `actResult` (or throws it). */
function fakeBridge(opts: { act?: (req: DesktopActRequest) => { ok: boolean; message?: string } | Error; images?: string[] } = {}) {
  const acts: DesktopActRequest[] = [];
  const ax: unknown[] = [];
  const looks: unknown[] = [];
  let shot = 0;
  const bridge: Pick<DesktopControlBridge, 'act' | 'accessibility' | 'observe'> = {
    async act(owner, req) {
      expect(owner).toBe('pilot-1');
      acts.push(req);
      const answer = opts.act?.(req) ?? { ok: true };
      if (answer instanceof Error) throw answer;
      return { kind: 'desktop_action_result', ok: answer.ok, appliedMode: 'background', message: answer.message ?? 'done' };
    },
    async accessibility(_owner, req) {
      ax.push(req);
      return { kind: 'desktop_action_result', ok: req.refId !== 'ax-broken', appliedMode: 'ax', message: 'ax failed' };
    },
    async observe(_owner, req) {
      looks.push(req);
      if (req.target === 'region') return capture('zoom');
      const image = opts.images?.[shot] ?? `img${shot}`;
      shot++;
      return capture(`shot-${shot}`, image);
    },
  };
  return { bridge, acts, ax, looks };
}

function executor(fake: ReturnType<typeof fakeBridge>, extra: Partial<DesktopExecutorDeps> = {}) {
  const screen = new PilotScreen();
  screen.observed(capture('shot-0'));
  const slept: number[] = [];
  const exec = new DesktopExecutor({
    bridge: fake.bridge,
    owner: 'pilot-1',
    screen,
    focusMode: 'background',
    target: { appName: 'Mail', pid: 42 },
    sleep: async (ms) => void slept.push(ms),
    ...extra,
  });
  return { exec, screen, slept, run: (line: string) => exec.execute(command(line), signal) };
}

const idle: StepContext = { held: [], mouseHeld: false, pointer: null };

describe('Flex Pilot desktop steps', () => {
  it('maps pointer lines to helper actions in screenshot pixels', () => {
    expect(desktopStepFor(command('click 10 20'), idle)).toEqual({ kind: 'act', request: { action: 'click', x: 10, y: 20 } });
    expect(desktopStepFor(command('click 10 20 x2'), idle)).toMatchObject({ request: { action: 'double_click' } });
    expect(desktopStepFor(command('click 10 20 x3'), idle)).toMatchObject({ request: { action: 'triple_click' } });
    expect(desktopStepFor(command('click 10 20 right'), idle)).toMatchObject({ request: { action: 'right_click' } });
    expect(desktopStepFor(command('click 10 20 middle'), idle)).toMatchObject({ request: { action: 'middle_click' } });
    expect(desktopStepFor(command('click 10 20 right x2'), idle)).toMatchObject({ kind: 'refused' });
    expect(desktopStepFor(command('double 5 6'), idle)).toMatchObject({ request: { action: 'double_click', x: 5, y: 6 } });
    expect(desktopStepFor(command('drag 1 2 3 4'), idle)).toMatchObject({ request: { action: 'mouse_drag', x: 1, y: 2, end_x: 3, end_y: 4 } });
    expect(desktopStepFor(command('move 7 8'), idle)).toMatchObject({ request: { action: 'mouse_move', x: 7, y: 8 } });
  });

  it('turns scroll pixels into wheel lines, positive up', () => {
    expect(scrollLines(100)).toBe(5);
    expect(scrollLines(3)).toBe(1);
    expect(scrollLines(-3)).toBe(-1);
    expect(scrollLines(0)).toBe(0);
    expect(scrollLines(100_000)).toBe(30);
    expect(desktopStepFor(command('scroll 10 10 0 100'), idle)).toMatchObject({ request: { action: 'scroll', delta_x: 0, delta_y: -5 } });
    expect(desktopStepFor(command('scroll 10 10 -40 -40'), idle)).toMatchObject({ request: { delta_x: 2, delta_y: 2 } });
  });

  it('presses keys by the helper\'s names, with held modifiers', () => {
    expect(helperCombo(['cmd', 'shift', 't'])).toEqual({ key: 't', modifiers: ['Meta', 'Shift'] });
    expect(helperCombo(['return'], ['option'])).toEqual({ key: 'Return', modifiers: ['Alt'] });
    expect(helperCombo(['delete'])).toEqual({ key: 'Backspace', modifiers: [] });
    expect(helperCombo(['forwarddelete'])).toEqual({ key: 'Delete', modifiers: [] });
    expect(helperCombo(['f5'])).toEqual({ key: 'F5', modifiers: [] });
    expect(helperCombo(['cmd'])).toEqual({ error: expect.stringContaining('cannot be pressed alone') });
    expect(helperCombo(['+'])).toEqual({ error: expect.stringContaining("'+'") });
    expect(helperCombo(['mute'])).toEqual({ error: expect.stringContaining("'mute'") });
    expect(desktopStepFor(command('press cmd+l'), { ...idle, held: ['shift'] })).toEqual({
      kind: 'act',
      request: { action: 'press_key', key: 'l', modifiers: ['Shift', 'Meta'] },
    });
  });

  it('refuses a pointer action while a key is held, rather than dropping the key', () => {
    expect(desktopStepFor(command('click 1 1'), { ...idle, held: ['cmd'] })).toMatchObject({ kind: 'refused', reason: expect.stringContaining('release cmd') });
  });

  it('draws with the held button as drag segments from the last point', () => {
    expect(desktopStepFor(command('move 30 40'), { held: [], mouseHeld: true, pointer: { x: 10, y: 20 } })).toEqual({
      kind: 'act',
      request: { action: 'mouse_drag', x: 10, y: 20, end_x: 30, end_y: 40 },
    });
    expect(desktopStepFor(command('move 30 40'), { held: [], mouseHeld: true, pointer: null })).toMatchObject({ kind: 'refused' });
  });

  it('holds only modifiers and the left button', () => {
    expect(desktopStepFor(command('hold shift'), idle)).toEqual({ kind: 'hold_key', key: 'shift' });
    expect(desktopStepFor(command('hold mouse'), idle)).toEqual({ kind: 'hold_mouse' });
    expect(desktopStepFor(command('hold mouse right'), idle)).toMatchObject({ kind: 'refused' });
    expect(desktopStepFor(command('release mouse'), idle)).toEqual({ kind: 'release_mouse' });
  });

  it('acts on elements by their accessibility ref, typing as keystrokes', () => {
    expect(desktopStepFor(command('press #1'), idle)).toEqual({ kind: 'ax', refId: 'ax-1', action: 'press' });
    expect(desktopStepFor(command('focus #1'), idle)).toEqual({ kind: 'ax', refId: 'ax-1', action: 'focus' });
    expect(desktopStepFor(command('type #1 "jev@example.com"'), idle)).toEqual({ kind: 'ax', refId: 'ax-1', action: 'focus', typeAfter: 'jev@example.com' });
    expect(desktopStepFor(command('press #2'), idle)).toMatchObject({ kind: 'refused', reason: expect.stringContaining('coordinates') });
  });

  it('never acts by an identifier the app set, only by the host\'s own ref', () => {
    // An app can name its button "ax-1"; that is not a ref the host made.
    const forged: PilotElementTable = { get: () => ({ role: 'AXButton', title: 'OK', id: 'ax-1' }) };
    const [cmd] = parseAll('press #1\n', { elements: forged });
    expect(desktopStepFor(cmd as PilotCommand, idle)).toMatchObject({ kind: 'refused' });
  });

  it('sends drawings to the overlay, copies regions and refuses what the desktop cannot do yet', () => {
    expect(desktopStepFor(command('box 1 1 5 5 "here"'), idle)).toMatchObject({ kind: 'show' });
    expect(desktopStepFor(command('point 1 1 "here"'), idle)).toMatchObject({ kind: 'show' });
    expect(desktopStepFor(command('copy 1 1 50 50'), idle)).toMatchObject({ kind: 'copy', region: { w: 50, h: 50 } });
    expect(desktopStepFor(command('point "the blue button"'), idle)).toMatchObject({ kind: 'refused' });
    expect(desktopStepFor(command('open "Safari"'), idle)).toEqual({ kind: 'open', target: 'Safari' });
    expect(desktopStepFor(command('wait 250'), idle)).toEqual({ kind: 'sleep', ms: 250 });
  });
});

describe('Flex Pilot desktop executor', () => {
  it('posts through the bridge on the latest screenshot, in the session\'s app and focus mode', async () => {
    const fake = fakeBridge();
    const { run } = executor(fake);
    expect(await run('click 10 20')).toEqual({ ok: true });
    expect(fake.acts[0]).toEqual({ action: 'click', x: 10, y: 20, screenshot_id: 'shot-0', focusMode: 'background', pid: 42, appName: 'Mail', windowId: undefined });
  });

  it('refuses to aim before the first look, but may type', async () => {
    const fake = fakeBridge();
    const { exec } = executor(fake, { screen: new PilotScreen() });
    expect(await exec.execute(command('click 1 1'), signal)).toEqual({ ok: false, error: 'no screenshot to aim at yet' });
    expect(await exec.execute(command('type "hi"'), signal)).toEqual({ ok: true });
    expect(fake.acts).toHaveLength(1);
  });

  it('reports the bridge\'s refusal or error as the command\'s failure', async () => {
    const refusing = executor(fakeBridge({ act: () => ({ ok: false, message: 'stale screenshot' }) }));
    expect(await refusing.run('click 1 1')).toEqual({ ok: false, error: 'stale screenshot' });
    const busy = executor(fakeBridge({ act: () => new Error('The desktop is in use by another chat.') }));
    expect(await busy.run('type "x"')).toEqual({ ok: false, error: 'The desktop is in use by another chat.' });
  });

  it('keeps held keys between lines and adds them to presses', async () => {
    const fake = fakeBridge();
    const { run, screen } = executor(fake);
    expect(await run('hold cmd')).toEqual({ ok: true });
    await run('press c');
    expect(fake.acts[0]).toMatchObject({ action: 'press_key', key: 'c', modifiers: ['Meta'] });
    expect(await run('release cmd')).toEqual({ ok: true });
    expect(await run('release cmd')).toEqual({ ok: false, error: 'cmd is not held' });
    expect(screen.held).toEqual([]);
  });

  it('draws a freehand path as segments, following the pointer', async () => {
    const fake = fakeBridge();
    const { run } = executor(fake);
    expect(await run('hold mouse left')).toEqual({ ok: false, error: 'move the pointer before holding the mouse button' });
    await run('move 10 10');
    await run('hold mouse left');
    await run('move 20 10');
    await run('move 20 30');
    await run('release mouse');
    await run('move 50 50');
    expect(fake.acts.map((a) => [a.action, a.x, a.y, a.end_x, a.end_y])).toEqual([
      ['mouse_move', 10, 10, undefined, undefined],
      ['mouse_drag', 10, 10, 20, 10],
      ['mouse_drag', 20, 10, 20, 30],
      ['mouse_move', 50, 50, undefined, undefined],
    ]);
  });

  it('types into an element after focusing it, and stops when focusing fails', async () => {
    const fake = fakeBridge();
    const { run } = executor(fake);
    expect(await run('type #1 "hello"')).toEqual({ ok: true });
    expect(fake.ax[0]).toMatchObject({ action: 'ax_action', refId: 'ax-1', axAction: 'focus', pid: 42 });
    expect(fake.acts[0]).toMatchObject({ action: 'type_text', text: 'hello' });
    const broken = fakeBridge();
    const table2: PilotElementTable = { get: () => ({ role: 'AXTextField', ref: 'ax-broken' }) };
    const [cmd] = parseAll('type #3 "x"\n', { elements: table2 });
    const { exec } = executor(broken);
    expect(await exec.execute(cmd as PilotCommand, signal)).toEqual({ ok: false, error: 'ax failed' });
    expect(broken.acts).toHaveLength(0);
  });

  it('waits, zooms, opens and draws only through what it was given', async () => {
    const fake = fakeBridge();
    const shown: string[] = [];
    const opened: string[] = [];
    const { run, slept, screen } = executor(fake, {
      overlay: async (c) => (shown.push(c.raw), { ok: true }),
      open: async (t) => (opened.push(t), { ok: true }),
    });
    await run('wait 300');
    await run('inspect 10 10 100 50');
    await run('box 1 1 5 5 "here"');
    await run('open "Safari"');
    expect(slept).toEqual([300]);
    expect(screen.takeZoom()).toEqual({ x: 10, y: 10, w: 100, h: 50 });
    expect(shown).toEqual(['box 1 1 5 5 "here"']);
    expect(opened).toEqual(['Safari']);
    const bare = executor(fakeBridge());
    expect(await bare.run('box 1 1 5 5')).toEqual({ ok: false, error: 'this session cannot draw on the screen' });
    expect(await bare.run('open "Safari"')).toEqual({ ok: false, error: 'opening apps and links is not available here' });
  });

  it('copies a region of the latest screenshot, after the app policy, only through what it was given', async () => {
    const copied: unknown[] = [];
    const { run } = executor(fakeBridge(), { copy: async (shot, region) => (copied.push([shot.screenshot_id, region]), { ok: true }) });
    expect(await run('copy 10 10 100 50')).toEqual({ ok: true });
    expect(copied).toEqual([['shot-0', { x: 10, y: 10, w: 100, h: 50 }]]);
    const refused = executor(fakeBridge(), {
      copy: async () => ({ ok: true }),
      access: { refusal: async () => 'Keychain Access is protected' } as never,
    });
    expect(await refused.run('copy 10 10 100 50')).toEqual({ ok: false, error: 'Keychain Access is protected', denied: true });
    expect(await executor(fakeBridge()).run('copy 10 10 100 50')).toEqual({ ok: false, error: 'copying part of the screen is not available here' });
  });

  it('stops a wait when the turn is stopped', async () => {
    const fake = fakeBridge();
    const exec = new DesktopExecutor({ bridge: fake.bridge, owner: 'pilot-1', screen: new PilotScreen(), focusMode: 'background' });
    const stop = new AbortController();
    const waiting = exec.execute(command('wait 10000'), stop.signal);
    stop.abort(new Error('stopped'));
    expect(await waiting).toEqual({ ok: false, error: 'stopped' });
  });
});

describe('Flex Pilot desktop observer', () => {
  it('looks at the session\'s app, records the screenshot and counts real changes', async () => {
    const fake = fakeBridge({ images: ['a', 'a', 'b', 'c'] });
    const screen = new PilotScreen();
    const observer = new DesktopObserver({ bridge: fake.bridge, owner: 'pilot-1', screen, target: { appName: 'Mail' } });
    const changes: number[] = [];
    for (let i = 0; i < 4; i++) changes.push((await observer.observe(signal))!.changes);
    expect(changes).toEqual([0, 0, 1, 2]);
    expect(screen.latest?.screenshot_id).toBe('shot-4');
    expect(fake.looks[0]).toMatchObject({ action: 'capture', appName: 'Mail' });
  });

  it('adds the zoom an inspect asked for, once, in OS points', async () => {
    const fake = fakeBridge();
    const screen = new PilotScreen();
    const observer = new DesktopObserver({ bridge: fake.bridge, owner: 'pilot-1', screen });
    screen.requestZoom({ x: 400, y: 300, w: 200, h: 100 });
    const look = await observer.observe(signal);
    expect(look?.frame.zoom?.screenshot_id).toBe('zoom');
    expect(fake.looks[1]).toMatchObject({ target: 'region', region: { x: 300, y: 200, width: 100, height: 50 } });
    expect((await observer.observe(signal))?.frame.zoom).toBeUndefined();
  });

  /** A grid per fake image: same letter, same picture; `~` marks noise that keeps the picture. */
  const grids = (capture: DesktopCaptureResult) => {
    const name = capture.dataUrl.split(',')[1].replace(/~+$/, '');
    return { cols: 2, rows: 1, luma: new Uint8Array([(name.charCodeAt(0) * 10) % 256, 0]) };
  };

  it('after input, looks again until the screen changes, then counts it', async () => {
    const fake = fakeBridge({ images: ['a', 'a', 'a~', 'b'] });
    const waits: number[] = [];
    const observer = new DesktopObserver({ bridge: fake.bridge, owner: 'pilot-1', screen: new PilotScreen(), signature: grids, wait: async (ms) => void waits.push(ms) });
    await observer.observe(signal);
    const look = await observer.observe(signal, { afterInput: true });
    expect(look).toMatchObject({ changes: 1 });
    expect(look?.unchanged).toBeUndefined();
    expect(look?.frame.capture.screenshot_id).toBe('shot-4');
    // The noisy copy (another digest, the same picture) did not count as a change.
    expect(waits).toEqual([CHANGE_WAIT.pauseMs, CHANGE_WAIT.pauseMs]);
  });

  it('says when input left the screen as it was, after a bounded wait', async () => {
    const fake = fakeBridge({ images: Array(10).fill('a') });
    const waits: number[] = [];
    const observer = new DesktopObserver({ bridge: fake.bridge, owner: 'pilot-1', screen: new PilotScreen(), signature: grids, wait: async (ms) => void waits.push(ms) });
    await observer.observe(signal);
    expect(await observer.observe(signal, { afterInput: true })).toMatchObject({ changes: 0, unchanged: true });
    expect(waits).toHaveLength(CHANGE_WAIT.tries);
    // Without input there is nothing to wait for.
    expect(await observer.observe(signal)).not.toHaveProperty('unchanged');
    expect(waits).toHaveLength(CHANGE_WAIT.tries);
  });

  it('keeps the look it has when a later look fails while waiting', async () => {
    let n = 0;
    const bridge = { async observe() { n++; if (n > 2) throw new Error('gone'); return capture(`shot-${n}`, 'a'); } };
    const observer = new DesktopObserver({ bridge, owner: 'pilot-1', screen: new PilotScreen(), signature: grids, wait: async () => undefined });
    await observer.observe(signal);
    expect(await observer.observe(signal, { afterInput: true })).toMatchObject({ unchanged: true, frame: { capture: { screenshot_id: 'shot-2' } } });
  });

  it('converts a screenshot rectangle to the points it covers', () => {
    expect(rectToLogical({ x: 0, y: 0, w: 800, h: 600 }, capture('c'))).toEqual({ x: 100, y: 50, width: 400, height: 300 });
  });

  it('gives no look when the bridge returns something else', async () => {
    const observer = new DesktopObserver({
      bridge: { observe: async () => [] },
      owner: 'pilot-1',
      screen: new PilotScreen(),
    });
    expect(await observer.observe(signal)).toBeNull();
  });

  const missing = () => Object.assign(new Error('Notes has no window on screen.'), { code: 'app_window_missing' });
  const withWindow = (id: string, pid: number): DesktopCaptureResult => ({
    ...capture(id),
    window: { windowId: `w-${pid}`, pid, appName: 'Notes', appId: 'com.apple.Notes', title: '', bounds: { x: 100, y: 50, width: 400, height: 300 }, displayId: '1', isFocused: false, isMinimized: false },
  });

  it('waits a little for a window the app is still opening, then looks at it', async () => {
    let tries = 0;
    const waits: number[] = [];
    const observer = new DesktopObserver({
      bridge: {
        observe: async () => {
          if (++tries < 3) throw missing();
          return capture('late');
        },
      },
      owner: 'pilot-1',
      screen: new PilotScreen(),
      target: { appName: 'Notes' },
      wait: async (ms) => void waits.push(ms),
    });
    expect((await observer.observe(signal))?.frame.capture.screenshot_id).toBe('late');
    expect(waits).toEqual([WINDOW_WAIT.pauseMs, WINDOW_WAIT.pauseMs]);
  });

  it('gives up after a bounded wait and never asks for the whole screen instead', async () => {
    const requests: DesktopObserveRequest[] = [];
    const observer = new DesktopObserver({
      bridge: {
        observe: async (_owner, req) => {
          requests.push(req);
          throw missing();
        },
      },
      owner: 'pilot-1',
      screen: new PilotScreen(),
      target: { appName: 'Notes' },
      wait: async () => {},
    });
    await expect(observer.observe(signal)).rejects.toThrow('has no window on screen');
    expect(requests).toHaveLength(WINDOW_WAIT.tries);
    expect(requests.every((r) => r.appName === 'Notes' && r.target === undefined)).toBe(true);
  });

  it('does not retry other failures', async () => {
    let tries = 0;
    const observer = new DesktopObserver({
      bridge: {
        observe: async () => {
          tries++;
          throw new Error('Screen Recording is off');
        },
      },
      owner: 'pilot-1',
      screen: new PilotScreen(),
      target: { appName: 'Notes' },
      wait: async () => {},
    });
    await expect(observer.observe(signal)).rejects.toThrow('Screen Recording');
    expect(tries).toBe(1);
  });

  it('tells the run which process each look of its app came from', async () => {
    const seen: (number | undefined)[] = [];
    const observer = new DesktopObserver({
      bridge: { observe: async () => withWindow('a', 7) },
      owner: 'pilot-1',
      screen: new PilotScreen(),
      target: { appName: 'Notes' },
      seen: (c) => void seen.push(c.window?.pid),
    });
    await observer.observe(signal);
    expect(seen).toEqual([7]);
  });

  it('zooms inside the app window for a run aimed at an app, never into a slice of the screen', async () => {
    const requests: DesktopObserveRequest[] = [];
    const screen = new PilotScreen();
    const observer = new DesktopObserver({
      bridge: {
        observe: async (_owner, req) => {
          requests.push(req);
          return req.region ? capture('zoom') : withWindow('a', 7);
        },
      },
      owner: 'pilot-1',
      screen,
      target: { appName: 'Notes', pid: 7 },
    });
    screen.requestZoom({ x: 400, y: 300, w: 200, h: 100 });
    expect((await observer.observe(signal))?.frame.zoom?.screenshot_id).toBe('zoom');
    expect(requests[1]).toMatchObject({ windowId: 'w-7', pid: 7, appName: 'Notes', region: { x: 300, y: 200, width: 100, height: 50 } });
    expect(requests[1].target).toBeUndefined();
  });

  it('takes no zoom for an app run whose screenshot names no window', async () => {
    const requests: DesktopObserveRequest[] = [];
    const screen = new PilotScreen();
    const observer = new DesktopObserver({
      bridge: { observe: async (_owner, req) => (requests.push(req), capture('a')) },
      owner: 'pilot-1',
      screen,
      target: { appName: 'Notes' },
    });
    screen.requestZoom({ x: 400, y: 300, w: 200, h: 100 });
    expect((await observer.observe(signal))?.frame.zoom).toBeUndefined();
    expect(requests).toHaveLength(1);
  });
});

describe('AppBinding', () => {
  it('names the first process the run saw, and nothing for the whole screen', () => {
    const binding = new AppBinding();
    expect(binding.target(null)).toBeUndefined();
    expect(binding.target('Notes')).toEqual({ appName: 'Notes' });
    binding.saw('Notes', 7);
    binding.saw('Notes', 9);
    expect(binding.target('Notes')).toEqual({ appName: 'Notes', pid: 7 });
  });

  it('starts again for another app and ignores looks without a valid process', () => {
    const binding = new AppBinding();
    binding.saw('Notes', undefined);
    binding.saw(null, 7);
    binding.saw('Notes', -1);
    expect(binding.target('Notes')).toEqual({ appName: 'Notes' });
    binding.saw('Notes', 7);
    binding.saw('Mail', 8);
    expect(binding.target('Mail')).toEqual({ appName: 'Mail', pid: 8 });
    expect(binding.target('Notes')).toEqual({ appName: 'Notes' });
  });
});

describe('a Flex Pilot task on the desktop bridge', () => {
  it('looks, plans, posts through the bridge and finishes', async () => {
    const fake = fakeBridge({ images: ['a', 'b'] });
    const screen = new PilotScreen();
    const session = new PilotSessionMachine(createPilotSession('pilot-1', 'background', 'com.apple.mail'));
    const replies = ['click 400 300\ntype "Jev"\n', 'done "searched for Jev"\n'];
    const frames: unknown[] = [];
    const planner: PlannerPort = {
      async *plan(request) {
        frames.push(request.frame);
        yield replies[frames.length - 1];
      },
    };
    const runner = new PlanRunner({
      planner,
      executor: new DesktopExecutor({ bridge: fake.bridge, owner: 'pilot-1', screen, focusMode: 'background', target: { appName: 'Mail' } }),
      session,
      gate: new SafetyGate({ platform: 'darwin', textRules: () => null }),
      confirm: async () => true,
      parser: { width: 800, height: 600 },
      assessContext: () => ({ targets: [{ role: 'AXSearchField', title: 'Search' }] }),
    });
    const task = new TaskRunner({ session, planner: runner, observer: new DesktopObserver({ bridge: fake.bridge, owner: 'pilot-1', screen, target: { appName: 'Mail' } }) });
    const result = await task.run('search for Jev', 'user', signal);
    expect(result).toMatchObject({ status: 'done', commands: 2 });
    expect(fake.acts.map((a) => [a.action, a.screenshot_id])).toEqual([
      ['click', 'shot-1'],
      ['type_text', 'shot-1'],
    ]);
    expect((frames[1] as { capture: DesktopCaptureResult }).capture.screenshot_id).toBe('shot-2');
  });
});

describe('pacing', () => {
  it('pauses after each action that reached the OS, and only then', async () => {
    const t = executor(fakeBridge(), { pauseAfterMs: 900 });
    expect(await t.run('click 10 10')).toMatchObject({ ok: true });
    expect(t.slept).toEqual([900]);
    expect(await t.run('hold shift')).toMatchObject({ ok: true });
    expect(await t.run('release shift')).toMatchObject({ ok: true });
    expect(t.slept).toEqual([900]);
    await t.run('wait 100');
    expect(t.slept).toEqual([900, 100]);
  });

  it('does not pause when the pace is fast', async () => {
    const t = executor(fakeBridge(), { pauseAfterMs: 0 });
    await t.run('click 10 10');
    expect(t.slept).toEqual([]);
  });
});
