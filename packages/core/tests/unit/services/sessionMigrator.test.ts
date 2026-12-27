import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { closeAllProjectDatabases } from '../../../src/services/session/projectDatabase.js';
import { isSqliteAvailable } from '../../../src/db/sqliteDatabase.js';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { SessionStore } from '../../../src/services/session/sessionStore.js';
import { migrateProjectDataToSqlite } from '../../../src/services/session/sessionMigrator.js';
import { getFlexCrewDbPath, getSessionsDir } from '../../../src/paths/flexcrewPaths.js';

// SQLite itself is under test. After a desktop build the native driver is built for Electron (see AGENTS.md), so plain Node may not load it.
describe.runIf(isSqliteAvailable())('sessionMigrator', () => {
  let tmpDir: string;
  let projectRoot: string;
  const prevHome = process.env.FLEXCREW_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-migrate-'));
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

  it('imports legacy JSON sessions into SQLite', () => {
    const sessionsDir = getSessionsDir(projectRoot);
    const payload = {
      name: 'code-legacy-test',
      updatedAt: '2026-06-29T10:00:00.000Z',
      messages: [
        { type: 'human', content: 'hello' },
        { type: 'ai', content: 'world' },
      ],
    };
    fs.writeFileSync(path.join(sessionsDir, 'code-legacy-test.json'), JSON.stringify(payload));

    const result = migrateProjectDataToSqlite(projectRoot);
    expect(result.sessionsImported).toBe(1);
    expect(result.messagesImported).toBe(2);
    expect(fs.existsSync(getFlexCrewDbPath(projectRoot))).toBe(true);

    const store = new SessionStore(projectRoot);
    const loaded = store.load('code-legacy-test');
    expect(loaded).toHaveLength(2);
    expect(loaded![0].getType()).toBe('human');
    expect(loaded![1].getType()).toBe('ai');
    store.close();
  });

  it('skips migration when SQLite already has sessions', () => {
    const store = new SessionStore(projectRoot);
    store.save('existing', [new HumanMessage('x'), new AIMessage('y')]);
    store.close();

    const sessionsDir = getSessionsDir(projectRoot);
    fs.writeFileSync(
      path.join(sessionsDir, 'other.json'),
      JSON.stringify({ name: 'other', messages: [{ type: 'human', content: 'z' }] })
    );

    const result = migrateProjectDataToSqlite(projectRoot);
    expect(result.skipped).toBe(true);
    expect(result.sessionsImported).toBe(0);
  });
});