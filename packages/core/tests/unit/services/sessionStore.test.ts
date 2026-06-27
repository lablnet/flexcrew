import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { SessionStore } from '../../../src/services/session/sessionStore.js';

describe('SessionStore', () => {
  let tmpDir: string;
  let projectRoot: string;
  const prevHome = process.env.FLEXCREW_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-session-'));
    process.env.FLEXCREW_HOME = tmpDir;
    projectRoot = path.join(tmpDir, 'project');
    fs.mkdirSync(projectRoot, { recursive: true });
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.FLEXCREW_HOME;
    else process.env.FLEXCREW_HOME = prevHome;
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

  describe('titles', () => {
    it('lists no title by default', () => {
      const store = new SessionStore(projectRoot);
      store.save('chat-a', [new HumanMessage({ content: 'x' })]);
      expect(store.list()[0]!.title).toBeNull();
    });

    it('sets a title without changing the session identity or history', () => {
      const store = new SessionStore(projectRoot);
      store.save('chat-a', [new HumanMessage({ content: 'hello' }), new AIMessage({ content: 'hi' })]);

      expect(store.setTitle('chat-a', '  Launch   plan  ')).toBe(true);

      const [meta] = store.list();
      expect(meta!.name).toBe('chat-a');
      expect(meta!.title).toBe('Launch plan');
      expect(store.load('chat-a')).toHaveLength(2);
    });

    it('keeps the title when the conversation is saved again', () => {
      const store = new SessionStore(projectRoot);
      store.save('chat-a', [new HumanMessage({ content: 'one' })]);
      store.setTitle('chat-a', 'Keep me');
      store.save('chat-a', [new HumanMessage({ content: 'one' }), new AIMessage({ content: 'two' })]);
      expect(store.list()[0]!.title).toBe('Keep me');
      expect(store.list()[0]!.messageCount).toBe(2);
    });

    it('clears the title when blank and bounds its length', () => {
      const store = new SessionStore(projectRoot);
      store.save('chat-a', [new HumanMessage({ content: 'x' })]);
      store.setTitle('chat-a', 'x'.repeat(500));
      expect(store.list()[0]!.title).toHaveLength(80);
      store.setTitle('chat-a', '   ');
      expect(store.list()[0]!.title).toBeNull();
    });

    it('can title a brand-new chat that has no saved messages yet', () => {
      const store = new SessionStore(projectRoot);
      expect(store.setTitle('chat-new', 'Named before first message')).toBe(true);
      expect(store.list().map(m => [m.name, m.title, m.messageCount])).toEqual([['chat-new', 'Named before first message', 0]]);

      // The first real save keeps the title and fills in the history.
      store.save('chat-new', [new HumanMessage({ content: 'hi' })]);
      expect(store.list()[0]).toMatchObject({ name: 'chat-new', title: 'Named before first message', messageCount: 1 });
    });

    it('rejects an empty session name', () => {
      expect(new SessionStore(projectRoot).setTitle('  ', 'x')).toBe(false);
    });

    it('persists across store instances', () => {
      const first = new SessionStore(projectRoot);
      first.save('chat-a', [new HumanMessage({ content: 'x' })]);
      first.setTitle('chat-a', 'Durable');
      first.close();
      expect(new SessionStore(projectRoot).list()[0]!.title).toBe('Durable');
    });
  });
});