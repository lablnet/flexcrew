import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SkillRecorder } from '@flexcrew/core/services/skills/recording/skillRecorder.js';
import { SkillRecorderHost, type SkillRecorderHostDeps } from './skillRecorderHost.js';

const GOOD = `---
name: weekly-report
description: Builds the weekly report.
---
1. Open the sheet.
2. Send it.`;

function setup(over: Partial<SkillRecorderHostDeps> = {}) {
  let now = 0;
  let tick: (() => void) | null = null;
  const log: string[] = [];
  const results: unknown[] = [];
  const views: string[] = [];
  let onStop: (() => void) | null = null;
  const userSkillsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-'));
  const deps: SkillRecorderHostDeps = {
    createRecorder: () =>
      new SkillRecorder({
        capture: {
          focusedWindow: async () => ({ windowId: 'w', appName: 'Sheets', appId: 'sheets', title: 'Budget' }),
          captureWindow: async () => 'data:image/png;base64,AAAA',
        },
        timers: { now: () => now, every: (_ms, run) => { tick = run; return () => { tick = null; }; } },
        isBlockedApp: () => false,
        newId: () => 'f',
      }),
    readiness: async () => ({ ok: true }),
    ask: async () => GOOD,
    userSkillsDir,
    indicator: { show: stop => { log.push('show'); onStop = stop; }, hide: () => { log.push('hide'); } },
    publish: view => views.push(view.phase),
    publishResult: result => results.push(result),
    ...over,
  };
  return { host: new SkillRecorderHost(deps), log, results, views, userSkillsDir, advance: (ms: number) => { now += ms; tick?.(); }, stopFromIndicator: () => onStop?.() };
}

const flush = () => new Promise(r => setTimeout(r, 0));

describe('SkillRecorderHost', () => {
  it('records, drafts, drops the capture and writes nothing until Save', async () => {
    const t = setup();
    expect(await t.host.start()).toEqual({ ok: true });
    await flush();
    t.host.narrate('I open the budget');
    const result = await t.host.stop();
    expect(result).toMatchObject({ ok: true, draft: { name: 'weekly-report' } });
    expect(t.host.view().phase).toBe('idle');
    expect(t.log).toEqual(['show', 'hide', 'hide']);
    expect(fs.readdirSync(t.userSkillsDir)).toEqual([]);
    const saved = t.host.save('weekly-report', (result as { draft: { content: string } }).draft.content);
    expect(saved).toMatchObject({ saved: true });
    expect(t.host.save('weekly-report', GOOD)).toMatchObject({ saved: false, reason: 'exists' });
  });

  it('shows the indicator while recording and refuses a second recording', async () => {
    const t = setup();
    await t.host.start();
    expect(t.log).toEqual(['show']);
    expect(await t.host.start()).toMatchObject({ ok: false, reason: 'busy' });
  });

  it('claims the slot before the readiness check so two quick starts make one recording', async () => {
    const t = setup({ readiness: async () => { await flush(); return { ok: true }; } });
    const [a, b] = await Promise.all([t.host.start(), t.host.start()]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
  });

  it('does not start without screen access and says why', async () => {
    const t = setup({ readiness: async () => ({ ok: false, reason: 'permission', message: 'Allow it.' }) });
    expect(await t.host.start()).toEqual({ ok: false, reason: 'permission', message: 'Allow it.' });
    expect(t.host.view().phase).toBe('idle');
    expect(t.log).toEqual([]);
  });

  it('cancel drops everything and hides the indicator', async () => {
    const ask = vi.fn(async () => GOOD);
    const t = setup({ ask });
    await t.host.start();
    t.host.cancel();
    expect(t.host.view().phase).toBe('idle');
    expect(t.log.at(-1)).toBe('hide');
    expect(ask).not.toHaveBeenCalled();
    expect(await t.host.stop()).toMatchObject({ ok: false });
  });

  it('a stop from the indicator drafts and publishes the result to the window', async () => {
    const t = setup();
    await t.host.start();
    await flush();
    t.stopFromIndicator();
    await flush();
    await flush();
    expect(t.results).toHaveLength(1);
    expect(t.results[0]).toMatchObject({ ok: true });
    expect(t.host.view().phase).toBe('idle');
  });

  it('reports a failed draft and still drops the capture', async () => {
    const t = setup({ ask: async () => 'not a skill' });
    await t.host.start();
    await flush();
    const result = await t.host.stop();
    expect(result).toMatchObject({ ok: false });
    expect(t.host.view().phase).toBe('idle');
  });

  it('refuses to save an invalid name or non-text input', () => {
    const t = setup();
    expect(t.host.save('../x', GOOD)).toMatchObject({ saved: false, reason: 'invalid' });
    expect(t.host.save(1, 2)).toMatchObject({ saved: false });
  });

  it('only takes notes while recording', async () => {
    const t = setup();
    expect(t.host.narrate('early')).toBe(false);
    await t.host.start();
    expect(t.host.narrate('ok')).toBe(true);
    expect(t.host.narrate(5)).toBe(false);
  });

  it('a cancel while the readiness check runs ends that start: no recording and no indicator appear afterwards', async () => {
    let release: () => void = () => undefined;
    const t = setup({ readiness: () => new Promise(resolve => { release = () => resolve({ ok: true }); }) });
    const starting = t.host.start();
    t.host.cancel();
    release();
    expect(await starting).toMatchObject({ ok: false });
    expect(t.host.view().phase).toBe('idle');
    expect(t.log).not.toContain('show');
  });

  it('a cancel while the draft is written drops the draft, and does not tear down a recording started since', async () => {
    let answer: (text: string) => void = () => undefined;
    const t = setup({ ask: () => new Promise<string>(resolve => { answer = resolve; }) });
    await t.host.start();
    const stopping = t.host.stop();
    await flush();
    t.host.cancel();
    expect(await t.host.start()).toEqual({ ok: true });
    answer(GOOD);
    expect(await stopping).toMatchObject({ ok: false, message: expect.stringContaining('cancelled') });
    // Nothing is published for a recording that was cancelled.
    expect(t.results).toEqual([]);
    expect(t.host.view().phase).toBe('recording');
  });
});
