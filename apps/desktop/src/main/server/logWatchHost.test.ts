import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeConnection } from '@flexcrew/core/services/remote/connection.js';
import { LogWatchStore } from '@flexcrew/core/services/server/logWatch/watchStore.js';
import { newLogWatch, type LogWatchAlert } from '@flexcrew/core/services/server/logWatch/watchRules.js';
import type { ServerShell } from '@flexcrew/core/services/server/serverShell.js';
import { LOG_WATCH_TICK_MS, createLogWatchHost } from './logWatchHost.js';

const connection = normalizeConnection({ kind: 'ssh', name: 'Web box', host: 'web.example.com' }, () => 'conn-0000000a');
const NOW = new Date('2026-12-02T10:00:00Z');

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-host-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function setup(output: () => string) {
  const store = new LogWatchStore(path.join(dir, 'w.json'));
  const notified: LogWatchAlert[] = [];
  const timers: Array<{ ms: number; tick: () => void; stopped: boolean }> = [];
  let changes = 0;
  let saved = true;
  const shell: ServerShell = { machine: 'Web box', machineId: connection.id, address: 'web', run: async () => ({ code: 0, stdout: output(), stderr: '' }) };
  const host = createLogWatchHost({
    store,
    connectionOf: async id => (saved && id === connection.id ? connection : null),
    notify: alert => notified.push(alert),
    changed: () => { changes += 1; },
    every: (ms, tick) => { const timer = { ms, tick, stopped: false }; timers.push(timer); return () => { timer.stopped = true; }; },
    now: () => NOW,
    shellFor: () => shell,
  });
  return { store, host, notified, timers, changes: () => changes, unsave: () => { saved = false; } };
}

const flush = () => new Promise(resolve => setTimeout(resolve, 10));
const watch = () => ({ ...newLogWatch({ service: 'api', phrases: ['oom'] }, { id: connection.id, name: 'Web box' }, 'watch-00000001', NOW), cursor: { kind: 'journal' as const, cursor: 's=1' } });

describe('log watch host', () => {
  it('checks at once and then every minute, notifies new alerts, and stops on quit', async () => {
    const { store, host, notified, timers } = setup(() => 'api: OOM killer\n-- cursor: s=2\n');
    store.add(watch());
    host.start();
    host.start();
    await flush();
    expect(timers).toHaveLength(1);
    expect(timers[0]!.ms).toBe(LOG_WATCH_TICK_MS);
    expect(notified.map(alert => alert.lines)).toEqual([['api: OOM killer']]);
    host.stop();
    expect(timers[0]!.stopped).toBe(true);
  });

  it('shows the renderer no cursors, newest alert first', async () => {
    const { store, host } = setup(() => '');
    store.add(watch());
    for (const id of ['alert-00000001', 'alert-00000002']) store.addAlert({ id, watchId: 'watch-00000001', machine: 'Web box', source: 'api', at: NOW.toISOString(), matches: 1, lines: [] });
    const view = host.list();
    expect(view.watches[0]).toEqual({ id: 'watch-00000001', machineId: connection.id, machine: 'Web box', source: 'api', kind: 'service', phrases: ['oom'], everyMinutes: 15, enabled: true });
    expect(JSON.stringify(view)).not.toContain('s=1');
    expect(view.alerts.map(alert => alert.id)).toEqual(['alert-00000002', 'alert-00000001']);
  });

  it('pauses, resumes, removes and dismisses only valid ids', async () => {
    const { store, host, changes } = setup(() => '');
    store.add({ ...watch(), lastCheckedAt: NOW.toISOString() });
    store.addAlert({ id: 'alert-00000001', watchId: 'watch-00000001', machine: 'Web box', source: 'api', at: NOW.toISOString(), matches: 1, lines: [] });
    expect(host.setEnabled('watch-00000001', false).watches[0]!.enabled).toBe(false);
    const resumed = host.setEnabled('watch-00000001', true).watches[0]!;
    expect(resumed.enabled).toBe(true);
    expect(resumed.lastCheckedAt).toBe(NOW.toISOString()); // kept: the resumed check starts where the last good one stopped
    expect(host.dismiss('alert-00000001').alerts[0]!.dismissed).toBe(true);
    expect(() => host.setEnabled('../x', true)).toThrow(/Invalid watch/);
    expect(() => host.setEnabled('watch-00000001', 'yes')).toThrow(/Invalid watch/);
    expect(() => host.dismiss({})).toThrow(/Invalid alert/);
    expect(host.remove('watch-00000001')).toEqual({ watches: [], alerts: [] });
    expect(changes()).toBe(4);
    await flush();
  });

  it('records a machine that is no longer saved instead of checking it', async () => {
    const { store, host, notified, unsave } = setup(() => 'oom\n-- cursor: s=2\n');
    store.add(watch());
    unsave();
    host.start();
    await flush();
    host.stop();
    expect(notified).toEqual([]);
    expect(host.list().watches[0]!.lastError).toMatch(/no longer saved/);
  });
});
