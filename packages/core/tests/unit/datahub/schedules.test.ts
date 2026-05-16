import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as storage from '../../../src/services/datahub/datasetStore.js';
import { StepWrightRunner } from '../../../src/services/datahub/stepwrightRunner.js';
import { runSavedTemplate } from '../../../src/services/datahub/templateRunService.js';
import { compareScheduledRecords } from '../../../src/services/datahub/schedules/comparison.js';
import {
  saveDataHubSchedule,
  scheduledAlertChanges,
} from '../../../src/services/datahub/schedules/service.js';
import { DataHubScheduledExecution } from '../../../src/services/datahub/schedules/execution.js';
import {
  dataHubScheduleCron,
  dataHubScheduleSlot,
} from '../../../src/services/datahub/schedules/timing.js';
import {
  getDataHubBrowserContext,
  withDataHubBrowserContext,
} from '../../../src/services/datahub/browserBridge.js';
import type { DataHubBrowserBridge } from '../../../src/types/datahubBrowser.js';
const template = {
  id: 'template',
  name: 'Companies',
  sourceUrl: 'https://example.com',
  templates: [
    {
      tab: 'companies',
      initSteps: [],
      perPageSteps: [{ id: 'name', action: 'data' as const, object: '.company', key: 'name' }],
    },
  ],
  schema: { name: 'string', url: 'string' },
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
};
const settings = {
  templateId: 'template',
  frequency: 'daily',
  time: '09:30',
  timezone: 'Asia/Karachi',
  weekday: 1,
  keyField: 'name',
  enabled: true,
};
let dir: string, store: storage.DatasetStore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'datahub-schedule-'));
  store = new storage.DatasetStore(join(dir, 'test.sqlite'));
  store.saveTemplate(template);
  vi.spyOn(storage, 'getDatasetStore').mockReturnValue(store);
});
afterEach(() => {
  vi.restoreAllMocks();
  store.close();
  rmSync(dir, { recursive: true, force: true });
});
/** Replace only external extraction; exercise the actual run and schedule persistence services. */
function fixture() {
  const extract = vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([{ name: 'Alpha' }]);
  const alert = vi.fn();
  const engine = new DataHubScheduledExecution(store, {
    run: (schedule, signal) =>
      withDataHubBrowserContext(schedule.sessionName, signal, () =>
        runSavedTemplate(schedule.templateId, schedule.datasetId)
      ),
    alert,
    changed: vi.fn(),
  });
  const schedule = saveDataHubSchedule(store, 'source-chat', settings);
  return {
    extract,
    alert,
    engine,
    schedule,
    run: () => engine.execute(schedule.id, new AbortController().signal),
  };
}
describe('scheduled comparison', () => {
  it('ignores row and nested property order', () => {
    expect(
      compareScheduledRecords(
        [{ id: 0, v: { a: 1, b: 2 } }, { id: 1 }],
        [{ id: 1 }, { v: { b: 2, a: 1 }, id: 0 }],
        'id'
      ).counts
    ).toEqual({ added: 0, removed: 0, updated: 0 });
    expect(
      compareScheduledRecords([{ id: 0, v: [1, 2] }], [{ id: 0, v: [2, 1] }], 'id').counts.updated
    ).toBe(1);
  });
  it('returns actual added, removed and updated records', () => {
    expect(
      compareScheduledRecords(
        [{ id: 'a', v: 1 }, { id: 'b' }],
        [{ id: 'a', v: 2 }, { id: 'c' }],
        'id'
      )
    ).toMatchObject({
      counts: { added: 1, removed: 1, updated: 1 },
      added: [{ id: 'c' }],
      removed: [{ id: 'b' }],
      updated: [{ key: 'a', before: { id: 'a', v: 1 }, after: { id: 'a', v: 2 } }],
    });
  });
  it.each([null, undefined, '', [], {}])('rejects unusable identities: %s', (value) => {
    expect(() => compareScheduledRecords([], [{ id: value }], 'id')).toThrow('unique');
  });
  it('rejects duplicates and distinguishes numeric/string keys', () => {
    expect(() => compareScheduledRecords([], [{ id: 'a' }, { id: 'a' }], 'id')).toThrow(
      'duplicate'
    );
    expect(compareScheduledRecords([], [{ id: 1 }, { id: '1' }], 'id').counts.added).toBe(2);
  });
});
describe('schedule execution and storage', () => {
  it('establishes a quiet baseline and alerts only on actual changes', async () => {
    const f = fixture();
    expect((await f.run())?.status).toBe('baseline');
    expect((await f.run())?.status).toBe('unchanged');
    expect(f.alert).not.toHaveBeenCalled();
    f.extract.mockResolvedValue([{ name: 'Alpha', url: 'changed' }, { name: 'Beta' }]);
    expect((await f.run())?.status).toBe('changed');
    expect(f.alert).toHaveBeenCalledTimes(1);
    expect(scheduledAlertChanges(store, store.schedules.alerts()[0].id).counts).toEqual({
      added: 1,
      removed: 0,
      updated: 1,
    });
    expect(store.listDatasets()).toHaveLength(1);
    expect(store.listTemplates()).toHaveLength(1);
    expect((await f.run())?.status).toBe('unchanged');
    expect(f.alert).toHaveBeenCalledTimes(1);
  });
  it('uses an existing successful extraction as the initial comparison baseline', async () => {
    const extract = vi
      .spyOn(StepWrightRunner, 'runTemplates')
      .mockResolvedValue([{ name: 'Alpha' }]);
    const first = await runSavedTemplate(template.id);
    const schedule = saveDataHubSchedule(store, 'source', settings);
    expect(schedule.baselineRunId).toBe(first.runId);
    const alert = vi.fn();
    const engine = new DataHubScheduledExecution(store, {
      run: (s) => runSavedTemplate(s.templateId, s.datasetId),
      alert,
      changed: () => {},
    });
    extract.mockResolvedValue([{ name: 'Beta' }]);
    expect((await engine.execute(schedule.id, new AbortController().signal))?.status).toBe(
      'changed'
    );
    expect(alert).toHaveBeenCalledTimes(1);
  });
  it('commits the run association atomically and rejects a duplicate existing baseline', async () => {
    const extract = vi
      .spyOn(StepWrightRunner, 'runTemplates')
      .mockResolvedValue([{ name: 'Alpha' }, { name: 'Alpha' }]);
    await expect(
      runSavedTemplate(template.id, undefined, {
        onStarted: () => {
          throw new Error('Association failed');
        },
      })
    ).rejects.toThrow('Association failed');
    expect(store.listDatasets()).toEqual([]);
    expect(extract).not.toHaveBeenCalled();
    await runSavedTemplate(template.id);
    expect(() => saveDataHubSchedule(store, 'source', settings)).toThrow('duplicate');
    expect(store.schedules.list()).toEqual([]);
  });
  it('preserves baseline after errors and deduplicates failures until recovery', async () => {
    const f = fixture();
    await f.run();
    const baseline = store.schedules.get(f.schedule.id)!.baselineRunId;
    f.extract.mockRejectedValue(new Error('Missing selector'));
    await f.run();
    await f.run();
    expect(f.alert).toHaveBeenCalledTimes(1);
    expect(store.schedules.get(f.schedule.id)?.baselineRunId).toBe(baseline);
    expect(store.getItems(store.listDatasets()[0].id)[0].data.name).toBe('Alpha');
    f.extract.mockResolvedValue([{ name: 'Alpha' }]);
    await f.run();
    f.extract.mockRejectedValue(new Error('Missing selector'));
    await f.run();
    expect(f.alert).toHaveBeenCalledTimes(2);
  });
  it('rejects empty and duplicate-key runs without advancing baseline', async () => {
    const f = fixture();
    await f.run();
    const baseline = store.schedules.get(f.schedule.id)!.baselineRunId;
    f.extract.mockResolvedValue([]);
    expect((await f.run())?.status).toBe('error');
    f.extract.mockResolvedValue([{ name: 'Alpha' }, { name: 'Alpha' }]);
    expect((await f.run())?.status).toBe('error');
    expect(store.schedules.get(f.schedule.id)?.baselineRunId).toBe(baseline);
  });
  it('holds one lease, prevents editing/deleting active work and cancels quietly', async () => {
    const f = fixture();
    let entered!: () => void;
    const ready = new Promise<void>((resolve) => (entered = resolve));
    f.extract.mockImplementation(async () => {
      entered();
      return new Promise((_, reject) =>
        getDataHubBrowserContext()!.signal!.addEventListener(
          'abort',
          () => reject(new Error('Stopped')),
          { once: true }
        )
      );
    });
    const controller = new AbortController();
    const active = f.engine.execute(f.schedule.id, controller.signal);
    await ready;
    expect(await f.run()).toBeNull();
    expect(() =>
      saveDataHubSchedule(store, 'chat', { ...settings, expectedUpdatedAt: f.schedule.updatedAt })
    ).toThrow('active');
    expect(() => store.deleteTemplate(template.id)).toThrow('Cancel');
    expect(() => store.schedules.delete(f.schedule.id)).toThrow('active');
    controller.abort();
    expect((await active)?.status).toBe('cancelled');
    expect(f.alert).not.toHaveBeenCalled();
    expect(store.schedules.get(f.schedule.id)?.activeToken).toBeUndefined();
  });
  it('deduplicates clock slots after restart and rejects disabled/stale ticks', async () => {
    const f = fixture();
    const slot = '2026-10-20T09:30';
    await f.engine.execute(f.schedule.id, new AbortController().signal, slot, f.schedule.updatedAt);
    store.close();
    store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    expect(store.schedules.claim(f.schedule.id, 'again', slot)).toBeNull();
    expect(store.schedules.claim(f.schedule.id, 'stale', 'later', 'old')).toBeNull();
    store.schedules.put({ ...store.schedules.get(f.schedule.id)!, enabled: false });
    expect(store.schedules.claim(f.schedule.id, 'disabled', 'later')).toBeNull();
    expect(store.schedules.claim(f.schedule.id, 'manual')).not.toBeNull();
  });
  it('recovers only its own interrupted run and persists read acknowledgements', async () => {
    const f = fixture();
    await f.run();
    const schedule = store.schedules.get(f.schedule.id)!;
    store.schedules.claim(schedule.id, 'crash');
    const prior = store.getRuns(schedule.datasetId!)[0];
    store.saveRun({ ...prior, id: 'scheduled-running', status: 'running' });
    store.saveRun({ ...prior, id: 'interactive-running', status: 'running' });
    store.schedules.put({ ...store.schedules.get(schedule.id)!, lastRunId: 'scheduled-running' });
    f.engine.recoverInterrupted();
    expect(
      store.getRuns(schedule.datasetId!).find((r) => r.id === 'scheduled-running')?.status
    ).toBe('cancelled');
    expect(
      store.getRuns(schedule.datasetId!).find((r) => r.id === 'interactive-running')?.status
    ).toBe('running');
    expect(store.schedules.get(schedule.id)?.baselineRunId).toBe(schedule.baselineRunId);
    f.engine.recoverInterrupted();
    expect(f.alert).toHaveBeenCalledTimes(1);
    const alert = store.schedules.alerts()[0];
    store.schedules.acknowledge(alert.id);
    store.close();
    store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    expect(store.schedules.unreadCount()).toBe(0);
    expect(store.schedules.alert(alert.id)?.readAt).toBeTruthy();
  });
  it('disables deleted datasets and removes deleted template schedules', async () => {
    const f = fixture();
    await f.run();
    store.deleteDataset(store.listDatasets()[0].id);
    expect(store.schedules.get(f.schedule.id)?.enabled).toBe(false);
    expect(store.schedules.get(f.schedule.id)?.baselineRunId).toBeUndefined();
    expect(store.schedules.get(f.schedule.id)?.datasetId).toBeUndefined();
    store.deleteTemplate(template.id);
    expect(store.schedules.list()).toEqual([]);
  });
  it('validates settings and protects source session and concurrent config edits', () => {
    expect(() => saveDataHubSchedule(store, 'chat', { ...settings, time: '25:00' })).toThrow(
      'HH:MM'
    );
    expect(() => saveDataHubSchedule(store, 'chat', { ...settings, timezone: 'wrong' })).toThrow(
      'timezone'
    );
    expect(() => saveDataHubSchedule(store, 'chat', { ...settings, keyField: 'unknown' })).toThrow(
      'identity'
    );
    const s = saveDataHubSchedule(store, 'original', settings);
    const u = saveDataHubSchedule(store, 'new', { ...settings, expectedUpdatedAt: s.updatedAt });
    expect(u.sessionName).toBe('original');
    expect(() =>
      saveDataHubSchedule(store, 'new', { ...settings, expectedUpdatedAt: s.updatedAt })
    ).toThrow('changed');
    expect(
      saveDataHubSchedule(store, 'new', {
        ...settings,
        expectedUpdatedAt: u.updatedAt,
        useCurrentSession: true,
      }).sessionName
    ).toBe('new');
  });
  it('retains success if native notification delivery fails', async () => {
    const f = fixture();
    await f.run();
    f.alert.mockImplementation(() => {
      throw new Error('Denied');
    });
    f.extract.mockResolvedValue([{ name: 'Beta' }]);
    expect((await f.run())?.status).toBe('changed');
    expect(store.schedules.unreadCount()).toBe(1);
    store.schedules.acknowledgeAll();
    expect(store.schedules.unreadCount()).toBe(0);
    expect(store.schedules.alerts()).toHaveLength(1);
  });
  it('deduplicates sign-in alerts in one run', async () => {
    const f = fixture();
    const engine = new DataHubScheduledExecution(store, {
      run: async (schedule, _signal, waiting) => {
        waiting();
        waiting();
        return runSavedTemplate(schedule.templateId);
      },
      alert: f.alert,
      changed: vi.fn(),
    });
    await engine.execute(f.schedule.id, new AbortController().signal);
    expect(f.alert).toHaveBeenCalledTimes(1);
    expect(store.schedules.alerts()[0].kind).toBe('attention');
  });
});
describe('timing and browser context', () => {
  it('builds cron expressions for each frequency', () => {
    expect(dataHubScheduleCron({ ...settings, frequency: 'daily' })).toBe('30 9 * * *');
    expect(dataHubScheduleCron({ ...settings, frequency: 'weekdays' })).toBe('30 9 * * 1-5');
    expect(dataHubScheduleCron({ ...settings, frequency: 'weekly', weekday: 0 })).toBe(
      '30 9 * * 0'
    );
  });
  it('deduplicates a repeated DST minute', () => {
    expect(dataHubScheduleSlot('America/New_York', new Date('2026-11-01T05:30:00Z'))).toBe(
      dataHubScheduleSlot('America/New_York', new Date('2026-11-01T06:30:00Z'))
    );
  });
  it('isolates overlapping browser scopes', async () => {
    const a = {} as DataHubBrowserBridge,
      b = {} as DataHubBrowserBridge;
    await Promise.all([
      withDataHubBrowserContext(
        'a',
        undefined,
        async () => {
          await Promise.resolve();
          expect(getDataHubBrowserContext()).toMatchObject({ sessionName: 'a', bridge: a });
        },
        a
      ),
      withDataHubBrowserContext(
        'b',
        undefined,
        async () => {
          await Promise.resolve();
          expect(getDataHubBrowserContext()).toMatchObject({ sessionName: 'b', bridge: b });
        },
        b
      ),
    ]);
    expect(getDataHubBrowserContext()).toBeUndefined();
  });
});
