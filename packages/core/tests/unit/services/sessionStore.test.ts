import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { closeAllProjectDatabases } from '../../../src/services/session/projectDatabase.js';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { SessionStore } from '../../../src/services/session/sessionStore.js';
import { emptyBranchStore, startEdit } from '../../../src/services/session/conversationBranches.js';

describe('SessionStore', () => {
  let tmpDir: string;
  let projectRoot: string;
  const prevHome = process.env.FLEXCREW_HOME;
  const opened: SessionStore[] = [];
  const open = (root: string) => { const store = new SessionStore(root); opened.push(store); return store; };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-session-'));
    process.env.FLEXCREW_HOME = tmpDir;
    projectRoot = path.join(tmpDir, 'project');
    fs.mkdirSync(projectRoot, { recursive: true });
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.FLEXCREW_HOME;
    else process.env.FLEXCREW_HOME = prevHome;
    // Windows cannot delete an open SQLite file.
    for (const store of opened.splice(0)) store.close();
    closeAllProjectDatabases();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('saves and loads a session', () => {
    const store = open(projectRoot);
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
    const store = open(projectRoot);
    store.save('alpha', [new HumanMessage({ content: 'a' })]);
    expect(store.getLastSessionName()).toBe('alpha');
  });

  it('lists sessions with metadata', () => {
    const store = open(projectRoot);
    store.save('one', [new HumanMessage({ content: 'x' })]);
    store.save('two', [new HumanMessage({ content: 'y' }), new AIMessage({ content: 'z' })]);

    const list = store.list();
    expect(list).toHaveLength(2);
    expect(list.find(s => s.name === 'two')?.messageCount).toBe(2);
  });

  describe('titles', () => {
    it('lists no title by default', () => {
      const store = open(projectRoot);
      store.save('chat-a', [new HumanMessage({ content: 'x' })]);
      expect(store.list()[0]!.title).toBeNull();
    });

    it('sets a title without changing the session identity or history', () => {
      const store = open(projectRoot);
      store.save('chat-a', [new HumanMessage({ content: 'hello' }), new AIMessage({ content: 'hi' })]);

      expect(store.setTitle('chat-a', '  Launch   plan  ')).toBe(true);

      const [meta] = store.list();
      expect(meta!.name).toBe('chat-a');
      expect(meta!.title).toBe('Launch plan');
      expect(store.load('chat-a')).toHaveLength(2);
    });

    it('keeps the title when the conversation is saved again', () => {
      const store = open(projectRoot);
      store.save('chat-a', [new HumanMessage({ content: 'one' })]);
      store.setTitle('chat-a', 'Keep me');
      store.save('chat-a', [new HumanMessage({ content: 'one' }), new AIMessage({ content: 'two' })]);
      expect(store.list()[0]!.title).toBe('Keep me');
      expect(store.list()[0]!.messageCount).toBe(2);
    });

    it('clears the title when blank and bounds its length', () => {
      const store = open(projectRoot);
      store.save('chat-a', [new HumanMessage({ content: 'x' })]);
      store.setTitle('chat-a', 'x'.repeat(500));
      expect(store.list()[0]!.title).toHaveLength(80);
      store.setTitle('chat-a', '   ');
      expect(store.list()[0]!.title).toBeNull();
    });

    it('can title a brand-new chat that has no saved messages yet', () => {
      const store = open(projectRoot);
      expect(store.setTitle('chat-new', 'Named before first message')).toBe(true);
      expect(store.list().map(m => [m.name, m.title, m.messageCount])).toEqual([['chat-new', 'Named before first message', 0]]);

      // The first real save keeps the title and fills in the history.
      store.save('chat-new', [new HumanMessage({ content: 'hi' })]);
      expect(store.list()[0]).toMatchObject({ name: 'chat-new', title: 'Named before first message', messageCount: 1 });
    });

    it('rejects an empty session name', () => {
      expect(open(projectRoot).setTitle('  ', 'x')).toBe(false);
    });

    it('persists across store instances', () => {
      const first = open(projectRoot);
      first.save('chat-a', [new HumanMessage({ content: 'x' })]);
      first.setTitle('chat-a', 'Durable');
      first.close();
      expect(open(projectRoot).list()[0]!.title).toBe('Durable');
    });
  });

  describe('pin, archive, search and delete', () => {
    const save = (store: SessionStore, name: string, ...texts: string[]) =>
      store.save(name, texts.map((t, i) => (i % 2 === 0 ? new HumanMessage({ content: t }) : new AIMessage({ content: t }))));

    it('lists chats unpinned and unarchived by default', () => {
      const store = open(projectRoot);
      save(store, 'chat-a', 'hello');
      expect(store.list()[0]).toMatchObject({ pinned: false, archived: false });
    });

    it('pins and archives an existing chat without touching its history or title', () => {
      const store = open(projectRoot);
      save(store, 'chat-a', 'hello', 'hi');
      store.setTitle('chat-a', 'Keep me');
      expect(store.setPinned('chat-a', true)).toBe(true);
      expect(store.setArchived('chat-a', true)).toBe(true);
      expect(store.list()[0]).toMatchObject({ name: 'chat-a', title: 'Keep me', pinned: true, archived: true, messageCount: 2 });
      expect(store.load('chat-a')).toHaveLength(2);

      store.setPinned('chat-a', false);
      store.setArchived('chat-a', false);
      expect(store.list()[0]).toMatchObject({ pinned: false, archived: false });
    });

    it('keeps pin and archive flags when the conversation is saved again', () => {
      const store = open(projectRoot);
      save(store, 'chat-a', 'one');
      store.setPinned('chat-a', true);
      store.setArchived('chat-a', true);
      save(store, 'chat-a', 'one', 'two');
      expect(store.list()[0]).toMatchObject({ pinned: true, archived: true, messageCount: 2 });
    });

    it('returns false when flagging a chat that does not exist', () => {
      const store = open(projectRoot);
      expect(store.setPinned('missing', true)).toBe(false);
      expect(store.setArchived('missing', true)).toBe(false);
    });

    it('finds chats by message content with an excerpt, one hit per chat', () => {
      const store = open(projectRoot);
      save(store, 'chat-a', 'Please plan the Launch checklist', 'Sure, here is the launch plan');
      save(store, 'chat-b', 'Something about databases');
      const hits = store.search('launch');
      expect(hits.map(h => h.name)).toEqual(['chat-a']);
      expect(hits[0]!.snippet.toLowerCase()).toContain('launch');
      expect(store.search('zzzz')).toEqual([]);
    });

    it('treats wildcards and quotes in the query literally', () => {
      const store = open(projectRoot);
      save(store, 'chat-a', 'discount is 50% today');
      save(store, 'chat-b', 'she said "hello there"');
      save(store, 'chat-c', 'plain text');
      expect(store.search('50%').map(h => h.name)).toEqual(['chat-a']);
      expect(store.search('"hello').map(h => h.name)).toEqual(['chat-b']);
      expect(store.search('%%')).toEqual([]);
    });

    it('finds a phrase even when the words are separated by a line break', () => {
      const store = open(projectRoot);
      save(store, 'chat-a', 'please finalise the\nlaunch checklist');
      expect(store.search('the launch').map(h => h.name)).toEqual(['chat-a']);
    });

    it('matches non-ASCII text regardless of case', () => {
      const store = open(projectRoot);
      save(store, 'chat-a', 'Rendez-vous à l’ÉCOLE');
      expect(store.search('école').map(h => h.name)).toEqual(['chat-a']);
    });

    it('ignores queries that are too short', () => {
      const store = open(projectRoot);
      save(store, 'chat-a', 'abc');
      expect(store.search('a')).toEqual([]);
    });

    it('delete removes the chat, its messages and the last-session pointer', () => {
      const store = open(projectRoot);
      save(store, 'chat-a', 'hello');
      save(store, 'chat-b', 'world');
      expect(store.getLastSessionName()).toBe('chat-b');
      expect(store.delete('chat-b')).toBe(true);
      expect(store.load('chat-b')).toBeNull();
      expect(store.list().map(s => s.name)).toEqual(['chat-a']);
      expect(store.getLastSessionName()).toBeNull();
      expect(store.search('world')).toEqual([]);
      expect(store.delete('chat-b')).toBe(false);
    });
  });

  describe('branches (edited-message versions)', () => {
    const conversation = () => [
      new HumanMessage({ content: 'one', id: 'h1' }), new AIMessage({ content: 'r1', id: 'a1' }),
      new HumanMessage({ content: 'two', id: 'h2' }), new AIMessage({ content: 'r2', id: 'a2' }),
    ];

    it('has no branches by default, for unknown chats too', () => {
      const store = open(projectRoot);
      store.save('chat-a', conversation());
      expect(store.getBranches('chat-a')).toEqual(emptyBranchStore());
      expect(store.getBranches('missing')).toEqual(emptyBranchStore());
    });

    it('saves the transcript and its branch store together and reads both back', () => {
      const store = open(projectRoot);
      store.save('chat-a', conversation());
      const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
      store.saveBranched('chat-a', edit.messages, edit.store);

      expect(store.load('chat-a')!.map(m => m.id)).toEqual(['h1', 'a1']);
      expect(store.getBranches('chat-a')).toEqual(edit.store);
    });

    it('keeps the branches when the conversation is saved again (new messages are appended)', () => {
      const store = open(projectRoot);
      store.save('chat-a', conversation());
      const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
      store.saveBranched('chat-a', edit.messages, edit.store);
      store.save('chat-a', [...edit.messages, new HumanMessage({ content: 'two edited', id: 'h2b' }), new AIMessage({ content: 'r2b', id: 'a2b' })]);
      expect(store.getBranches('chat-a')).toEqual(edit.store);
      expect(store.load('chat-a')).toHaveLength(4);
    });

    it('keeps title, pin and archive flags when branches are saved', () => {
      const store = open(projectRoot);
      store.save('chat-a', conversation());
      store.setTitle('chat-a', 'Named'); store.setPinned('chat-a', true); store.setArchived('chat-a', true);
      const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
      store.saveBranched('chat-a', edit.messages, edit.store);
      expect(store.list()[0]).toMatchObject({ title: 'Named', pinned: true, archived: true });
    });

    it('clears the stored branches when given an empty store', () => {
      const store = open(projectRoot);
      store.save('chat-a', conversation());
      const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
      store.saveBranched('chat-a', edit.messages, edit.store);
      store.saveBranched('chat-a', conversation(), emptyBranchStore());
      expect(store.getBranches('chat-a')).toEqual(emptyBranchStore());
    });

    it('does not leak branches into another chat, and delete removes them', () => {
      const store = open(projectRoot);
      store.save('chat-a', conversation()); store.save('chat-b', conversation());
      const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
      store.saveBranched('chat-a', edit.messages, edit.store);
      expect(store.getBranches('chat-b')).toEqual(emptyBranchStore());
      store.delete('chat-a');
      expect(store.getBranches('chat-a')).toEqual(emptyBranchStore());
    });

    it('survives a new store instance (persisted, not cached)', () => {
      const first = open(projectRoot);
      first.save('chat-a', conversation());
      const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
      first.saveBranched('chat-a', edit.messages, edit.store);
      first.close();
      expect(open(projectRoot).getBranches('chat-a')).toEqual(edit.store);
    });
  });
});