import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { closeAllProjectDatabases } from '../../../src/services/session/projectDatabase.js';
import { isSqliteAvailable } from '../../../src/db/sqliteDatabase.js';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  listSchedules,
  saveSchedule,
  deleteSchedule,
  updateScheduleRun,
} from '../../../src/services/schedule/scheduleStore.js';
import {
  listScheduleRuns,
  appendScheduleRun,
  updateScheduleRunRecord,
} from '../../../src/services/schedule/scheduleRunStore.js';
import type { ScheduledTask, ScheduleRun } from '../../../src/types/schedule.js';
import { getFlexCrewDbPath } from '../../../src/paths/flexcrewPaths.js';

// SQLite itself is under test. After a desktop build the native driver is built for Electron (see AGENTS.md), so plain Node may not load it.
describe.runIf(isSqliteAvailable())('schedule stores (SQLite)', () => {
  let tmpDir: string;
  let projectRoot: string;
  const prevHome = process.env.FLEXCREW_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-schedule-'));
    process.env.FLEXCREW_HOME = tmpDir;
    projectRoot = path.join(tmpDir, 'project');
    fs.mkdirSync(projectRoot, { recursive: true });
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.FLEXCREW_HOME;
    else process.env.FLEXCREW_HOME = prevHome;
    // Windows cannot delete an open SQLite file.
    closeAllProjectDatabases();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const sampleTask = (): ScheduledTask => ({
    id: 'sched-test-1',
    name: 'Daily report',
    prompt: 'Summarize git activity',
    frequency: 'daily',
    cron: '0 9 * * *',
    agentMode: 'cowork',
    enabled: true,
    createdAt: '2026-06-29T10:00:00.000Z',
    workDir: '/tmp/workspace',
  });

  it('saves and lists schedules in SQLite', () => {
    saveSchedule(projectRoot, sampleTask());
    expect(fs.existsSync(getFlexCrewDbPath(projectRoot))).toBe(true);

    const list = listSchedules(projectRoot);
    expect(list).toHaveLength(1);
    expect(list[0]?.name).toBe('Daily report');
    expect(list[0]?.workDir).toBe('/tmp/workspace');
  });

  it('deletes a schedule', () => {
    saveSchedule(projectRoot, sampleTask());
    expect(deleteSchedule(projectRoot, 'sched-test-1')).toBe(true);
    expect(listSchedules(projectRoot)).toHaveLength(0);
  });

  it('updates last-run metadata', () => {
    saveSchedule(projectRoot, sampleTask());
    const updated = updateScheduleRun(projectRoot, 'sched-test-1', {
      lastRunAt: '2026-06-29T11:00:00.000Z',
      lastRunStatus: 'success',
      lastRunSummary: 'Done',
      lastRunDurationMs: 1200,
    });
    expect(updated?.lastRunStatus).toBe('success');
    expect(updated?.lastRunSummary).toBe('Done');
  });

  it('appends and updates schedule runs', () => {
    saveSchedule(projectRoot, sampleTask());
    const run: ScheduleRun = {
      id: 'run-1',
      scheduleId: 'sched-test-1',
      startedAt: '2026-06-29T11:00:00.000Z',
      status: 'running',
      prompt: 'Summarize git activity',
      sessionName: 'cowork-sched-test-1',
    };
    appendScheduleRun(projectRoot, run);

    let runs = listScheduleRuns(projectRoot, 'sched-test-1');
    expect(runs).toHaveLength(1);
    expect(runs[0]?.status).toBe('running');

    const patched = updateScheduleRunRecord(projectRoot, 'sched-test-1', 'run-1', {
      status: 'success',
      finishedAt: '2026-06-29T11:01:00.000Z',
      output: 'All good',
      durationMs: 60000,
    });
    expect(patched?.status).toBe('success');
    expect(patched?.output).toBe('All good');

    runs = listScheduleRuns(projectRoot, 'sched-test-1');
    expect(runs[0]?.status).toBe('success');
  });
});