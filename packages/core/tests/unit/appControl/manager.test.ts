import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppControlError, StaleRefError } from '../../../src/services/appControl/errors.js';
import { waitForDebugEndpoint } from '../../../src/services/appControl/readiness.js';
import { createFakeWorld, launchApp, launchRequest } from './fakes.js';

afterEach(() => vi.useRealTimers());

describe('AppControlManager launch', () => {
  it('starts the approved command with an allowlisted environment and connects', async () => {
    const world = createFakeWorld();
    const info = await launchApp(world);
    expect(info).toMatchObject({ id: 'app_1', kind: 'launched', owner: 'chat-a', pid: 4242 });
    expect(world.launched[0].command).toContain(`--remote-debugging-port=${info.port}`);
    expect(world.launched[0].cwd).toBe('/work');
    expect(world.launched[0].env.PATH).toBe('/usr/bin');
    expect(world.launched[0].env.FLEXCREW_HOME).toContain('flexcrew-app-control-1');
    expect(world.manager.list('chat-a')).toHaveLength(1);
  });

  it('kills the process and removes the profile when the port never opens', async () => {
    const world = createFakeWorld({ launchTimeoutMs: 2_000 });
    world.behaviour.opensPort = false;
    world.behaviour.output = 'error: cannot find module';
    await expect(launchApp(world)).rejects.toThrow(/did not open its debugging port[\s\S]*cannot find module/);
    expect(world.processes[0].killed).toBe(1);
    expect(world.removed).toEqual(['/tmp/flexcrew-app-control-1']);
    expect(world.manager.list('chat-a')).toHaveLength(0);
  });

  it('fails fast when the app exits before opening the port', async () => {
    const world = createFakeWorld();
    world.behaviour.exitsEarly = true;
    await expect(launchApp(world)).rejects.toThrow(/exited before/);
    expect(world.clock.now).toBe(1_000);
  });

  it('cleans up when the connection fails', async () => {
    const world = createFakeWorld();
    world.behaviour.connectFails = true;
    await expect(launchApp(world)).rejects.toThrow(AppControlError);
    expect(world.processes[0].killed).toBe(1);
    expect(world.removed).toHaveLength(1);
  });

  it('refuses to connect when another program already answers on the chosen port', async () => {
    const world = createFakeWorld();
    const plan = await world.manager.planLaunch('chat-a', launchRequest);
    world.listening.add(plan.port);
    await expect(world.manager.launch('chat-a', plan)).rejects.toThrow(/took the chosen debugging port/);
    expect(world.launched).toHaveLength(0);
    expect(world.clients).toHaveLength(0);
  });

  it('reports an unsupported host before anything is reserved or approved', async () => {
    const world = createFakeWorld();
    world.behaviour.unsupported = 'not supported on this host';
    await expect(world.manager.planLaunch('chat-a', launchRequest)).rejects.toThrow('not supported on this host');
    expect(world.removed).toHaveLength(0);
  });

  it('stops a launch whose turn was stopped', async () => {
    const world = createFakeWorld();
    world.behaviour.opensPort = false;
    const controller = new AbortController();
    controller.abort();
    const plan = await world.manager.planLaunch('chat-a', launchRequest);
    await expect(world.manager.launch('chat-a', plan, { signal: controller.signal })).rejects.toThrow(/stopped/);
    expect(world.processes[0].killed).toBe(1);
  });

  it('caps sessions per chat and in total, and discards rejected plans', async () => {
    const world = createFakeWorld({ maxSessionsPerOwner: 1, maxSessions: 2 });
    await launchApp(world, 'chat-a');
    await expect(world.manager.planLaunch('chat-a', launchRequest)).rejects.toThrow(/already controls 1 apps/);
    await launchApp(world, 'chat-b');
    await expect(world.manager.planLaunch('chat-c', launchRequest)).rejects.toThrow(/Too many apps/);

    const plan = await createFakeWorld().manager.planLaunch('x', launchRequest);
    const other = createFakeWorld();
    other.manager.discardPlan(plan);
    expect(other.removed).toEqual([plan.profileDir]);
  });
});

describe('AppControlManager ownership and lifetime', () => {
  it('hides sessions of other chats', async () => {
    const world = createFakeWorld();
    const info = await launchApp(world, 'chat-a');
    expect(() => world.manager.get('chat-b', info.id)).toThrow(/No running app/);
    expect(() => world.manager.get('chat-b')).toThrow(/No app is running/);
    await expect(world.manager.close('chat-b', info.id)).rejects.toThrow(AppControlError);
    expect(world.manager.get('chat-a').info.id).toBe(info.id);
  });

  it('close kills the tree, removes the profile, disconnects and notifies once', async () => {
    const world = createFakeWorld();
    const events: string[] = [];
    world.manager.subscribe({ started: (info) => events.push(`start ${info.id}`), ended: (info, reason) => events.push(`end ${info.id} ${reason}`) });
    const info = await launchApp(world);
    await world.manager.close('chat-a');
    // A late disconnect or exit event must not end the session twice.
    world.clients[0].events.onDisconnected();
    world.processes[0].exit();
    await Promise.resolve();
    expect(world.processes[0].killed).toBe(1);
    expect(world.clients[0].closed).toBe(true);
    expect(world.removed).toEqual(['/tmp/flexcrew-app-control-1']);
    expect(events).toEqual([`start ${info.id}`, `end ${info.id} closed`]);
    await expect(world.manager.get.bind(world.manager, 'chat-a')).toThrow();
  });

  it('ends the session when the app exits or the connection drops', async () => {
    const world = createFakeWorld();
    const reasons: string[] = [];
    world.manager.subscribe({ started: () => undefined, ended: (_info, reason) => reasons.push(reason) });
    await launchApp(world);
    world.processes[0].exit();
    await new Promise((resolve) => setImmediate(resolve));
    await launchApp(world);
    world.clients[1].events.onDisconnected();
    await new Promise((resolve) => setImmediate(resolve));
    expect(reasons).toEqual(['exited', 'disconnected']);
    expect(world.processes[1].killed).toBe(1);
    expect(world.manager.list('chat-a')).toHaveLength(0);
  });

  it('kills a chat\'s apps when its turn is stopped, and only that chat\'s', async () => {
    const world = createFakeWorld();
    await launchApp(world, 'chat-a');
    await launchApp(world, 'chat-b');
    const controller = new AbortController();
    world.manager.bindStopSignal('chat-a', controller.signal);
    world.manager.bindStopSignal('chat-a', controller.signal);
    controller.abort();
    await new Promise((resolve) => setImmediate(resolve));
    expect(world.processes[0].killed).toBe(1);
    expect(world.processes[1].killed).toBe(0);
    expect(world.manager.list('chat-b')).toHaveLength(1);
  });

  it('closes an app after the runtime cap', async () => {
    vi.useFakeTimers();
    const world = createFakeWorld({ maxRuntimeMs: 5_000 });
    await launchApp(world);
    await vi.advanceTimersByTimeAsync(5_001);
    expect(world.processes[0].killed).toBe(1);
    expect(world.manager.list('chat-a')).toHaveLength(0);
  });

  it('shutdownSync kills everything without awaiting', async () => {
    const world = createFakeWorld();
    await launchApp(world, 'chat-a');
    await launchApp(world, 'chat-b');
    world.manager.shutdownSync();
    expect(world.processes.map((process) => process.killed)).toEqual([1, 1]);
    expect(world.removed).toHaveLength(2);
  });
});

describe('attached apps', () => {
  it('attaches only to a loopback port that answers, never kills the app, and refuses evaluate', async () => {
    const world = createFakeWorld();
    await expect(world.manager.attach('chat-a', 80)).rejects.toThrow(/between 1024 and 65535/);
    await expect(world.manager.attach('chat-a', 9222)).rejects.toThrow(/Nothing answers/);
    world.listening.add(9222);
    const info = await world.manager.attach('chat-a', 9222);
    expect(info.kind).toBe('attached');
    await expect(world.manager.attach('chat-a', 9222)).rejects.toThrow(/already controlled/);
    const session = world.manager.get('chat-a');
    await expect(session.evaluate(undefined, 'document.cookie')).rejects.toThrow(/only available for apps launched/);
    expect(world.clients[0].calls).toEqual([]);
    await world.manager.close('chat-a');
    expect(world.clients[0].closed).toBe(true);
    expect(world.processes).toHaveLength(0);
  });
});

describe('element refs', () => {
  it('accepts refs only from the latest snapshot of the page', async () => {
    const world = createFakeWorld();
    await launchApp(world);
    const session = world.manager.get('chat-a');
    const client = world.clients[0];

    await expect(session.click(undefined, { ref: 'e1' }, { double: false })).rejects.toThrow(StaleRefError);
    await session.snapshot();
    await session.click(undefined, { ref: 'e1' }, { double: false });
    await expect(session.click(undefined, { ref: 'e9' }, { double: false })).rejects.toThrow(/not in the latest snapshot/);

    client.nextSnapshot = { ...client.nextSnapshot, tree: '- link "Home" [ref=e2]', refs: ['e2'] };
    await session.snapshot();
    await expect(session.click(undefined, { ref: 'e1' }, { double: false })).rejects.toThrow(StaleRefError);
    await session.type(undefined, { ref: 'e2' }, 'hi', { clear: true });
    expect(client.calls.filter((call) => call.startsWith('click'))).toEqual(['click {"ref":"e1"}']);
  });

  it('rejects every ref after the page navigates, until a new snapshot', async () => {
    const world = createFakeWorld();
    await launchApp(world);
    const session = world.manager.get('chat-a');
    await session.snapshot();
    world.clients[0].events.onNavigated('page_1');
    await expect(session.select(undefined, { ref: 'e1' }, ['a'])).rejects.toThrow(/navigated after the snapshot/);
    await expect(session.press(undefined, { ref: 'e1' }, 'Enter')).rejects.toThrow(StaleRefError);
    // Role + name targets and untargeted keys do not depend on a snapshot.
    await session.click(undefined, { role: 'button', name: 'Save' }, { double: false });
    await session.press(undefined, undefined, 'Enter');
    await session.snapshot();
    await session.click(undefined, { ref: 'e1' }, { double: false });
  });

  it('validates the page id and bounds results and logs', async () => {
    const world = createFakeWorld({ maxLogEntries: 3, maxLogEntryChars: 10, maxEvaluateResultChars: 5 });
    await launchApp(world);
    const session = world.manager.get('chat-a');
    await expect(session.snapshot('page_9')).rejects.toThrow(/Unknown page_id/);
    await expect(session.waitFor(undefined, {})).rejects.toThrow(/needs "text" or "selector"/);
    expect(await session.evaluate(undefined, '1+1')).toContain('truncated');

    const { events } = world.clients[0];
    for (let index = 0; index < 5; index += 1) {
      events.onLog({ kind: 'console', pageId: 'page_1', level: 'log', text: `message number ${index}` });
    }
    events.onLog({ kind: 'network', pageId: 'page_1', level: '200', text: 'GET /' });
    const consoleEntries = session.logs('console');
    expect(consoleEntries.length).toBeLessThanOrEqual(3);
    expect(consoleEntries.every((entry) => entry.text.startsWith('message nu') && entry.text.includes('truncated'))).toBe(true);
    expect(session.logs('network')).toHaveLength(1);
    session.clearLogs('network');
    expect(session.logs('network')).toHaveLength(0);
    expect(session.logs('console').length).toBeGreaterThan(0);
  });

  it('fails clearly once the app is closed', async () => {
    const world = createFakeWorld();
    await launchApp(world);
    const session = world.manager.get('chat-a');
    await world.manager.close('chat-a');
    await expect(session.snapshot()).rejects.toThrow(/no longer running/);
  });
});

describe('waitForDebugEndpoint', () => {
  it('returns as soon as the endpoint answers', async () => {
    let probes = 0;
    let now = 0;
    await waitForDebugEndpoint({
      port: 1, timeoutMs: 10_000, hasExited: () => false, now: () => now,
      probe: async () => ++probes === 3,
      sleep: async (ms) => { now += ms; },
    });
    expect(probes).toBe(3);
  });
});
