import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { SessionStore } from '../../../src/services/session/sessionStore.js';
import { migrateProjectDataToSqlite } from '../../../src/services/session/sessionMigrator.js';
import { getAgentbuildDbPath, getSessionsDir } from '../../../src/paths/agentbuildPaths.js';

describe('sessionMigrator', () => {
  let tmpDir: string;
  let projectRoot: string;
  const prevHome = process.env.AGENTBUILD_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-migrate-'));
    process.env.AGENTBUILD_HOME = tmpDir;
    projectRoot = path.join(tmpDir, 'project');
    fs.mkdirSync(projectRoot, { recursive: true });
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.AGENTBUILD_HOME;
    else process.env.AGENTBUILD_HOME = prevHome;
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
    expect(fs.existsSync(getAgentbuildDbPath(projectRoot))).toBe(true);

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