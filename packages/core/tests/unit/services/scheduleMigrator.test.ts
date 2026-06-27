import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { closeAllProjectDatabases } from '../../../src/services/session/projectDatabase.js';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { migrateProjectDataToSqlite } from '../../../src/services/session/sessionMigrator.js';
import { listSchedules } from '../../../src/services/schedule/scheduleStore.js';
import { listScheduleRuns } from '../../../src/services/schedule/scheduleRunStore.js';
import { getProjectStoreDir } from '../../../src/paths/flexcrewPaths.js';

describe('schedule migration', () => {
  let tmpDir: string;
  let projectRoot: string;
  const prevHome = process.env.FLEXCREW_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-sched-migrate-'));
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

  it('imports schedules.json and schedule-runs into SQLite', () => {
    const store = getProjectStoreDir(projectRoot);
    fs.writeFileSync(
      path.join(store, 'schedules.json'),
      JSON.stringify([
        {
          id: 'sched-legacy',
          name: 'Legacy task',
          prompt: 'run tests',
          frequency: 'daily',
          cron: '0 8 * * *',
          agentMode: 'build',
          enabled: true,
          createdAt: '2026-06-01T00:00:00.000Z',
        },
      ])
    );

    const runsDir = path.join(store, 'schedule-runs');
    fs.mkdirSync(runsDir, { recursive: true });
    fs.writeFileSync(
      path.join(runsDir, 'sched-legacy.json'),
      JSON.stringify([
        {
          id: 'run-legacy-1',
          scheduleId: 'sched-legacy',
          startedAt: '2026-06-02T08:00:00.000Z',
          status: 'success',
          prompt: 'run tests',
          output: 'passed',
        },
      ])
    );

    const result = migrateProjectDataToSqlite(projectRoot);
    expect(result.schedulesImported).toBe(1);
    expect(result.scheduleRunsImported).toBe(1);

    expect(listSchedules(projectRoot)).toHaveLength(1);
    expect(listScheduleRuns(projectRoot, 'sched-legacy')).toHaveLength(1);
  });
});