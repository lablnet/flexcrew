import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOG_WATCH_LIMITS, isDue, newLogWatch, parseStoredAlert, parseStoredWatch, sourceLabel, type LogWatch,
} from '../../../src/services/server/logWatch/watchRules.js';
import { cursorLost, matchLines, readCheck, watchCheckLine } from '../../../src/services/server/logWatch/watchCheck.js';
import { LogWatchStore } from '../../../src/services/server/logWatch/watchStore.js';
import { LogWatchRunner } from '../../../src/services/server/logWatch/watchRunner.js';
import type { ServerShell, ServerShellResult } from '../../../src/services/server/serverShell.js';
import { ServerWatchLogsTool } from '../../../src/tools/server/watchTool.js';
import { setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';

const MACHINE = { id: 'conn-0000000a', name: 'Web box' };
const NOW = new Date('2026-12-02T10:00:00Z');
const watch = (source: LogWatch['source'], extra: Partial<LogWatch> = {}): LogWatch => ({
  ...newLogWatch({ service: 'unit' in source ? source.unit : undefined, file: 'file' in source ? source.file : undefined, phrases: ['out of memory', 'Segfault'] }, MACHINE, 'watch-00000001', NOW),
  ...extra,
});

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log-watch-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('log watch rules', () => {
  it('makes an enabled watch from checked input', () => {
    const made = watch({ unit: 'api.service' });
    expect(made).toMatchObject({ machineId: MACHINE.id, machine: 'Web box', source: { unit: 'api.service' }, phrases: ['out of memory', 'Segfault'], everyMinutes: 15, enabled: true, sudo: false });
  });

  it('refuses unclear sources, secrets, bad phrases and intervals', () => {
    const make = (input: Record<string, unknown>) => () => newLogWatch({ phrases: ['x'], ...input }, MACHINE, 'watch-00000001', NOW);
    expect(make({})).toThrow(/either service or file/);
    expect(make({ service: 'a', file: '/var/log/a' })).toThrow(/either service or file/);
    expect(make({ file: '/etc/shadow' })).toThrow(/secrets/);
    expect(make({ service: 'a', phrases: [] })).toThrow(/at least one phrase/);
    expect(make({ service: 'a', phrases: ['a\nb'] })).toThrow(/one line/);
    expect(make({ service: 'a', phrases: Array.from({ length: 11 }, (_, i) => `p${i}`) })).toThrow(/at most 10/);
    expect(make({ service: 'a', everyMinutes: 1 })).toThrow(/5 to 1440/);
    expect(make({ service: 'a', everyMinutes: 2.5 })).toThrow(/whole number/);
    expect(() => newLogWatch({ service: 'a', phrases: ['x'] }, { id: 'bad', name: 'x' }, 'watch-00000001', NOW)).toThrow(/not connected/);
  });

  it('reads stored watches and alerts back, dropping what no longer passes', () => {
    const stored = { ...watch({ file: '/var/log/app.log' }), cursor: { kind: 'file', inode: '42', size: 10 }, lastCheckedAt: NOW.toISOString(), enabled: false };
    expect(parseStoredWatch(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
    expect(parseStoredWatch({ ...stored, source: { file: '/etc/shadow' } })).toBeNull();
    expect(parseStoredWatch({ ...stored, cursor: { kind: 'file', inode: '1; rm', size: 1 } })?.cursor).toBeUndefined();
    expect(parseStoredAlert({ id: 'alert-00000001', watchId: 'watch-00000001', machine: 'm', source: 's', at: NOW.toISOString(), matches: 2, lines: ['a', 5] })?.lines).toEqual(['a']);
    expect(parseStoredAlert({ id: 'nope' })).toBeNull();
  });

  it('is due when never checked, or once its interval has passed (with half a minute of slack)', () => {
    const w = watch({ unit: 'api' }, { everyMinutes: 10 });
    expect(isDue(w, NOW)).toBe(true);
    const checked = { ...w, lastCheckedAt: NOW.toISOString() };
    expect(isDue(checked, new Date(NOW.getTime() + 9 * 60_000))).toBe(false);
    expect(isDue(checked, new Date(NOW.getTime() + 9.6 * 60_000))).toBe(true);
    expect(isDue({ ...checked, enabled: false }, new Date(NOW.getTime() + 3_600_000))).toBe(false);
  });
});

describe('one check', () => {
  it('reads journald from the saved cursor, or only learns the end on the first check', () => {
    expect(watchCheckLine(watch({ unit: 'api' }))).toMatch(/journalctl -u 'api' --no-pager -o short-iso --show-cursor -n 1$/);
    expect(watchCheckLine(watch({ unit: 'api' }, { cursor: { kind: 'journal', cursor: "s=ab;i=1'x" } }))).toContain(`--after-cursor 's=ab;i=1'\\''x') || exit $?; printf '%s\\n' "$out" | tail -c ${LOG_WATCH_LIMITS.bytesPerCheck}`);
    expect(watchCheckLine(watch({ unit: 'api' }, { lastCheckedAt: NOW.toISOString() }))).toContain(`--since @${NOW.getTime() / 1000}`);
  });

  it('takes new journal lines and the new cursor, and keeps the old cursor when nothing is new', () => {
    const first = readCheck(watch({ unit: 'api' }), '2026-12-02T09:00:00 host api[1]: Out of memory\n-- cursor: s=1\n');
    expect(first).toEqual({ lines: [], cursor: { kind: 'journal', cursor: 's=1' }, skipped: false });
    const known = watch({ unit: 'api' }, { cursor: { kind: 'journal', cursor: 's=1' } });
    expect(readCheck(known, 'line a\n-- Boot 1 --\nline b\n-- cursor: s=2\n')).toEqual({ lines: ['line a', 'line b'], cursor: { kind: 'journal', cursor: 's=2' }, skipped: false });
    expect(readCheck(known, '')).toEqual({ lines: [], cursor: { kind: 'journal', cursor: 's=1' }, skipped: false });
    expect(readCheck(known, '-- No entries --\n')).toEqual({ lines: [], cursor: { kind: 'journal', cursor: 's=1' }, skipped: false });
  });

  it('matches phrases without case, masks secrets and keeps at most 20 lines', () => {
    const lines = ['ok', 'OUT OF MEMORY: killed process 12 password=hunter2', ...Array.from({ length: 30 }, (_, i) => `segfault ${i}`)];
    const found = matchLines(lines, ['out of memory', 'Segfault']);
    expect(found.matches).toBe(31);
    expect(found.lines).toHaveLength(20);
    expect(found.lines[0]).toContain('password=[hidden]');
    expect(matchLines(['all fine'], ['error'])).toEqual({ matches: 0, lines: [] });
  });

  it('knows a lost journald cursor', () => {
    expect(cursorLost('Failed to seek to cursor: Invalid argument')).toBe(true);
    expect(cursorLost('Permission denied')).toBe(false);
  });
});

const hasSh = spawnSync('sh', ['-c', "stat -c '%i %s' / >/dev/null"], { encoding: 'utf8' }).status === 0;
const posixPath = (file: string) => file.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`);
const sh = (line: string): ServerShellResult => {
  const result = spawnSync('sh', ['-c', line], { encoding: 'utf8' });
  return { code: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
};

describe.skipIf(!hasSh)('a file watch in a real shell', () => {
  it('starts at the end, reads only new lines, and starts over when the file is truncated', () => {
    const local = path.join(dir, 'app.log');
    fs.writeFileSync(local, 'old out of memory line\n');
    let w = watch({ file: posixPath(local) });

    const baseline = readCheck(w, sh(watchCheckLine(w)).stdout)!;
    expect(baseline.lines).toEqual([]);
    expect(baseline.cursor).toMatchObject({ kind: 'file', size: 23 });
    w = { ...w, cursor: baseline.cursor };

    fs.appendFileSync(local, 'fine\nout of memory again\n');
    const next = readCheck(w, sh(watchCheckLine(w)).stdout)!;
    expect(next.lines).toEqual(['fine', 'out of memory again']);
    w = { ...w, cursor: next.cursor };

    expect(readCheck(w, sh(watchCheckLine(w)).stdout)!.lines).toEqual([]);

    fs.writeFileSync(local, 'after rotation\n');
    expect(readCheck(w, sh(watchCheckLine(w)).stdout)!.lines).toEqual(['after rotation']);
  });

  it('fails in words when the file is gone', () => {
    const result = sh(watchCheckLine(watch({ file: posixPath(path.join(dir, 'missing.log')) })));
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('not there any more');
  });
});

describe('the watch store', () => {
  const store = () => new LogWatchStore(path.join(dir, 'server-watches.json'));

  it('adds, refuses duplicates and the 21st watch, and keeps the file private', () => {
    const s = store();
    s.add(watch({ unit: 'api' }));
    expect(() => s.add({ ...watch({ unit: 'api' }), id: 'watch-00000002' })).toThrow(/already exists/);
    for (let i = 2; i <= LOG_WATCH_LIMITS.watches; i += 1) s.add({ ...watch({ unit: `u${i}` }), id: `watch-${String(i).padStart(8, '0')}` });
    expect(() => s.add({ ...watch({ unit: 'one-more' }), id: 'watch-000000ff' })).toThrow(/Remove one first/);
    if (process.platform !== 'win32') expect(fs.statSync(path.join(dir, 'server-watches.json')).mode & 0o777).toBe(0o600);
  });

  it('updates and clears fields, and removing a watch removes its alerts', () => {
    const s = store();
    s.add(watch({ unit: 'api' }, { lastError: 'old' }));
    expect(s.update('watch-00000001', { lastError: undefined, lastCheckedAt: NOW.toISOString() })).toBe(true);
    expect(s.read().watches[0]!.lastError).toBeUndefined();
    expect(s.update('watch-0000dead', { enabled: false })).toBe(false);
    s.addAlert({ id: 'alert-00000001', watchId: 'watch-00000001', machine: 'Web box', source: 'api', at: NOW.toISOString(), matches: 1, lines: ['x'] });
    s.addAlert({ id: 'alert-00000002', watchId: 'watch-0000dead', machine: 'Web box', source: 'api', at: NOW.toISOString(), matches: 1, lines: ['x'] });
    expect(s.read().alerts.map(a => a.id)).toEqual(['alert-00000001']);
    s.dismissAlert('alert-00000001');
    expect(s.read().alerts[0]!.dismissed).toBe(true);
    expect(s.remove('watch-00000001')).toBe(true);
    expect(s.read()).toEqual({ watches: [], alerts: [] });
  });

  it('keeps only the newest 50 alerts', () => {
    const s = store();
    s.add(watch({ unit: 'api' }));
    for (let i = 0; i < 55; i += 1) s.addAlert({ id: `alert-${String(i).padStart(8, '0')}`, watchId: 'watch-00000001', machine: 'm', source: 'api', at: NOW.toISOString(), matches: 1, lines: [] });
    const alerts = s.read().alerts;
    expect(alerts).toHaveLength(50);
    expect(alerts[0]!.id).toBe('alert-00000005');
  });

  it('reads a damaged file as empty', () => {
    fs.writeFileSync(path.join(dir, 'server-watches.json'), '{ not json');
    expect(store().read()).toEqual({ watches: [], alerts: [] });
  });
});

function fakeShell(answer: (line: string) => Partial<ServerShellResult>): ServerShell & { lines: string[] } {
  const lines: string[] = [];
  return {
    machine: 'Web box', machineId: MACHINE.id, address: 'deploy@web', lines,
    async run(line) { lines.push(line); return { code: 0, stdout: '', stderr: '', ...answer(line) }; },
  };
}

describe('the watch runner', () => {
  let now = NOW;
  const setup = (answer: (line: string) => Partial<ServerShellResult>) => {
    const store = new LogWatchStore(path.join(dir, 'server-watches.json'));
    const shell = fakeShell(answer);
    const alerts: string[] = [];
    let changed = 0;
    let n = 0;
    const runner = new LogWatchRunner({
      store,
      shellFor: async id => { if (id !== MACHINE.id) throw new Error('That machine is no longer saved.'); return shell; },
      now: () => now,
      newAlertId: () => `alert-${String(++n).padStart(8, '0')}`,
      onAlert: alert => alerts.push(`${alert.source}: ${alert.lines.join(' | ')}`),
      onChanged: () => { changed += 1; },
    });
    return { store, shell, alerts, runner, changed: () => changed };
  };
  beforeEach(() => { now = NOW; });

  it('starts quietly, then alerts once for new matching lines and moves the cursor', async () => {
    let output = 'old segfault\n-- cursor: s=1\n';
    const { store, alerts, runner, changed } = setup(() => ({ stdout: output }));
    store.add(watch({ unit: 'api' }));
    await runner.runDue();
    expect(alerts).toEqual([]);
    expect(store.read().watches[0]!.cursor).toEqual({ kind: 'journal', cursor: 's=1' });

    now = new Date(NOW.getTime() + 15 * 60_000);
    output = 'api[1]: Segfault at 0x0\napi[1]: ok\n-- cursor: s=2\n';
    await runner.runDue();
    expect(alerts).toEqual(['api: api[1]: Segfault at 0x0']);
    expect(store.read().alerts).toHaveLength(1);
    expect(store.read().watches[0]!.cursor).toEqual({ kind: 'journal', cursor: 's=2' });
    expect(changed()).toBe(2);
  });

  it('skips watches that are not due or paused', async () => {
    const { store, shell, runner } = setup(() => ({ stdout: '-- cursor: s=1\n' }));
    store.add(watch({ unit: 'api' }, { lastCheckedAt: NOW.toISOString() }));
    store.add({ ...watch({ unit: 'paused' }), id: 'watch-00000002', enabled: false });
    await runner.runDue();
    expect(shell.lines).toEqual([]);
  });

  it('keeps the cursor and says why when a check fails, and starts over when the journal lost the cursor', async () => {
    let answer: Partial<ServerShellResult> = { code: 255, stderr: 'ssh: connect to host web port 22: Connection refused' };
    const { store, alerts, runner } = setup(() => answer);
    store.add(watch({ unit: 'api' }, { cursor: { kind: 'journal', cursor: 's=1' } }));
    await runner.runDue();
    expect(store.read().watches[0]).toMatchObject({ cursor: { kind: 'journal', cursor: 's=1' }, lastError: expect.stringContaining('could not be reached') });

    now = new Date(NOW.getTime() + 60 * 60_000);
    answer = { code: 1, stderr: 'Failed to seek to cursor: Invalid argument' };
    await runner.runDue();
    const reset = store.read().watches[0]!;
    expect(reset.cursor).toBeUndefined();
    expect(reset.lastCheckedAt).toBeUndefined();
    expect(alerts).toEqual([]);
  });

  it('records a machine that is no longer saved, and never runs two rounds at once', async () => {
    const { store, runner, shell } = setup(() => ({ stdout: '-- cursor: s=1\n' }));
    store.add({ ...watch({ unit: 'api' }), machineId: 'conn-000000ff' });
    await Promise.all([runner.runDue(), runner.runDue()]);
    expect(store.read().watches[0]!.lastError).toBe('That machine is no longer saved.');
    expect(shell.lines).toEqual([]);
  });

  it('uses sudo when the watch asks for it', async () => {
    const { store, shell, runner } = setup(() => ({ stdout: '-- cursor: s=1\n' }));
    store.add({ ...watch({ unit: 'api' }), sudo: true });
    await runner.runDue();
    expect(shell.lines[0]).toMatch(/^sudo -n sh -c /);
  });
});

describe('server_watch_logs', () => {
  const approvals: string[] = [];
  let answer = true;
  beforeEach(() => {
    approvals.length = 0;
    answer = true;
    setGlobalApprovalHandler(async (type, details) => { approvals.push(`${type}: ${details}`); return [answer, answer ? 'ok' : 'no', false]; });
  });
  afterEach(() => setGlobalApprovalHandler(null));

  const tool = (answerLine: (line: string) => Partial<ServerShellResult> = () => ({ stdout: '-- cursor: s=9\n' })) => {
    const store = new LogWatchStore(path.join(dir, 'server-watches.json'));
    const shell = fakeShell(answerLine);
    return { store, shell, tool: new ServerWatchLogsTool(async () => shell, () => store, () => NOW) };
  };

  it('adds a watch only after approval, starting from the end of the log', async () => {
    const { store, tool: watchTool } = tool();
    const result = await watchTool.invoke({ machine: 'Web box',  action: 'add', service: 'api', phrases: ['out of memory'], every_minutes: 10 });
    expect(approvals[0]).toMatch(/^server_change: Watch api every 10 minutes for "out of memory".*on Web box \(deploy@web\)/);
    expect(result).toMatch(/^Added watch-[0-9a-f]{8}: FlexCrew checks api on Web box every 10 minutes/);
    expect(store.read().watches[0]).toMatchObject({ source: { unit: 'api' }, cursor: { kind: 'journal', cursor: 's=9' }, lastCheckedAt: NOW.toISOString() });
  });

  it('adds nothing when denied or when the log cannot be read', async () => {
    answer = false;
    const denied = tool();
    expect(await denied.tool.invoke({ machine: 'Web box',  action: 'add', service: 'api', phrases: ['x'] })).toMatch(/DENIED BY USER/);
    expect(denied.shell.lines).toEqual([]);
    answer = true;
    const failing = tool(() => ({ code: 1, stderr: 'Permission denied' }));
    expect(await failing.tool.invoke({ machine: 'Web box',  action: 'add', service: 'api', phrases: ['x'] })).toMatch(/sudo: true[\s\S]*not added/);
    expect(failing.store.read().watches).toEqual([]);
  });

  it("lists and removes only this machine's watches, fencing alert lines", async () => {
    const { store, tool: watchTool } = tool();
    store.add(watch({ unit: 'api' }));
    store.add({ ...watch({ unit: 'other' }), id: 'watch-00000002', machineId: 'conn-0000000b', machine: 'DB box' });
    store.addAlert({ id: 'alert-00000001', watchId: 'watch-00000001', machine: 'Web box', source: 'api', at: NOW.toISOString(), matches: 1, lines: ['out of memory'] });
    const list = await watchTool.invoke({ machine: 'Web box',  action: 'list' });
    expect(list).toContain('watch-00000001: api for "out of memory", "Segfault", every 15 min');
    expect(list).not.toContain('other');
    expect(list).toMatch(/Recent alerts \(from Web box\)/);
    expect(await watchTool.invoke({ machine: 'Web box',  action: 'remove', id: 'watch-00000002' })).toMatch(/no watch watch-00000002 on Web box/);
    expect(await watchTool.invoke({ machine: 'Web box',  action: 'remove', id: 'watch-00000001' })).toMatch(/Removed the watch on api/);
    expect(approvals).toHaveLength(1);
    expect(store.read().watches.map(w => w.id)).toEqual(['watch-00000002']);
    expect(sourceLabel({ file: '/var/log/x' })).toBe('/var/log/x');
  });

  it('refuses a duplicate before asking', async () => {
    const { store, tool: watchTool } = tool();
    store.add(watch({ unit: 'api' }));
    expect(await watchTool.invoke({ machine: 'Web box',  action: 'add', service: 'api', phrases: ['out of memory', 'Segfault'] })).toMatch(/already exists/);
    expect(approvals).toEqual([]);
  });
});

vi.setConfig({ testTimeout: 20_000 });

describe.skipIf(!hasSh)('a journal check in a real shell', () => {
  /** A fake `journalctl` first on PATH that prints `out` and exits with `code`. */
  const withJournal = (out: string, code: number) => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-journal-'));
    fs.writeFileSync(path.join(bin, 'journalctl'), `#!/bin/sh\nprintf '%b' ${JSON.stringify(out)}\n[ ${code} = 0 ] || echo 'Failed to seek to cursor: Invalid argument' >&2\nexit ${code}\n`, { mode: 0o755 });
    return (line: string) => {
      const result = spawnSync('sh', ['-c', `PATH=${JSON.stringify(posixPath(bin))}:"$PATH"; ${line}`], { encoding: 'utf8' });
      return { code: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
    };
  };
  const known = watch({ unit: 'api' }, { cursor: { kind: 'journal', cursor: 's=1' } });

  it('passes on journalctl\'s exit code, not tail\'s, so a lost cursor is noticed', () => {
    const lost = withJournal('', 1)(watchCheckLine(known));
    expect(lost.code).toBe(1);
    expect(cursorLost(lost.stderr)).toBe(true);
  });

  it('reads new entries and the cursor through the pipeline', () => {
    const ok = withJournal('2026-12-02 api: out of memory\n-- cursor: s=2', 0)(watchCheckLine(known));
    expect(ok.code).toBe(0);
    expect(readCheck(known, ok.stdout)).toEqual({ lines: ['2026-12-02 api: out of memory'], cursor: { kind: 'journal', cursor: 's=2' }, skipped: false });
  });
});

describe('the watch store when reading fails', () => {
  it('never overwrites watches it could not read, and keeps a damaged file aside', () => {
    const file = path.join(dir, 'server-watches.json');
    // A folder where the file should be: reading fails with something other than "not there".
    fs.mkdirSync(file);
    const blocked = new LogWatchStore(file);
    expect(() => blocked.read()).toThrow(/could not be read/);
    expect(() => blocked.add(watch({ unit: 'api' }))).toThrow(/could not be read/);
    fs.rmdirSync(file);

    fs.writeFileSync(file, '{ not json');
    const damaged = new LogWatchStore(file);
    expect(damaged.read()).toEqual({ watches: [], alerts: [] });
    damaged.add(watch({ unit: 'api' }));
    expect(fs.readdirSync(dir).some(name => name.startsWith('server-watches.json.damaged-'))).toBe(true);
    expect(damaged.read().watches).toHaveLength(1);
  });
});

describe('the watch runner, after the review', () => {
  it('keeps the last good check time when a check fails, and is due again by the attempt time', async () => {
    const store = new LogWatchStore(path.join(dir, 'w.json'));
    let now = NOW;
    const failing: ServerShell = { machine: 'Web box', machineId: MACHINE.id, address: 'web', run: async () => ({ code: 255, stdout: '', stderr: 'ssh: connect to host web port 22: Connection refused' }) };
    const runner = new LogWatchRunner({ store, shellFor: async () => failing, now: () => now, newAlertId: () => 'alert-00000001', onAlert: () => {}, onChanged: () => {} });
    store.add(watch({ unit: 'api' }, { lastCheckedAt: '2026-12-02T09:00:00.000Z' }));
    now = new Date('2026-12-02T09:20:00Z');
    await runner.runDue();
    const after = store.read().watches[0]!;
    expect(after.lastCheckedAt).toBe('2026-12-02T09:00:00.000Z');
    expect(after.lastAttemptAt).toBe('2026-12-02T09:20:00.000Z');
    expect(isDue(after, new Date('2026-12-02T09:25:00Z'))).toBe(false);
  });

  it('does not alert for a watch paused while its check ran, and checks a resumed one at once', async () => {
    const store = new LogWatchStore(path.join(dir, 'w.json'));
    const alerts: string[] = [];
    const shell: ServerShell = {
      machine: 'Web box', machineId: MACHINE.id, address: 'web',
      run: async () => { store.update('watch-00000001', { enabled: false }); return { code: 0, stdout: 'segfault\n-- cursor: s=2\n', stderr: '' }; },
    };
    const runner = new LogWatchRunner({ store, shellFor: async () => shell, now: () => NOW, newAlertId: () => 'alert-00000001', onAlert: a => alerts.push(a.id), onChanged: () => {} });
    store.add(watch({ unit: 'api' }, { cursor: { kind: 'journal', cursor: 's=1' } }));
    await runner.runDue();
    expect(alerts).toEqual([]);
    expect(store.read().watches[0]!.cursor).toEqual({ kind: 'journal', cursor: 's=2' });

    store.update('watch-00000001', { enabled: true, lastAttemptAt: NOW.toISOString() });
    let runs = 0;
    const counting = new LogWatchRunner({ store, shellFor: async () => ({ ...shell, run: async () => { runs += 1; return { code: 0, stdout: '', stderr: '' }; } }), now: () => NOW, newAlertId: () => 'x', onAlert: () => {}, onChanged: () => {} });
    await counting.runDue();
    expect(runs).toBe(0);
    await counting.runDue(new Set(['watch-00000001']));
    expect(runs).toBe(1);
  });
});
