import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { SessionStore } from '../../../src/services/session/sessionStore.js';

describe('SessionStore', () => {
  let tmpDir: string;
  let projectRoot: string;
  const prevHome = process.env.AGENTBUILD_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-session-'));
    process.env.AGENTBUILD_HOME = tmpDir;
    projectRoot = path.join(tmpDir, 'project');
    fs.mkdirSync(projectRoot, { recursive: true });
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.AGENTBUILD_HOME;
    else process.env.AGENTBUILD_HOME = prevHome;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('saves and loads a session', () => {
    const store = new SessionStore(projectRoot);
    const messages = [
      new HumanMessage({ content: 'hello' }),
      new AIMessage({ content: 'hi there' }),
    ];

    store.save('test-session', messages);
    const loaded = store.load('test-session');

    expect(loaded).toHaveLength(2);
    expect(loaded![0].getType()).toBe('human');
    expect(loaded![1].getType()).toBe('ai');
  });

  it('tracks last session name', () => {
    const store = new SessionStore(projectRoot);
    store.save('alpha', [new HumanMessage({ content: 'a' })]);
    expect(store.getLastSessionName()).toBe('alpha');
  });

  it('lists sessions with metadata', () => {
    const store = new SessionStore(projectRoot);
    store.save('one', [new HumanMessage({ content: 'x' })]);
    store.save('two', [new HumanMessage({ content: 'y' }), new AIMessage({ content: 'z' })]);

    const list = store.list();
    expect(list).toHaveLength(2);
    expect(list.find(s => s.name === 'two')?.messageCount).toBe(2);
  });
});