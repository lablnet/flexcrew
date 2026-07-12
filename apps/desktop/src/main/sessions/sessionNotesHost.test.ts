import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionInbox } from '@flexcrew/core/services/sessions/sessionDirectory.js';
import { createSessionNotesHost } from './sessionNotesHost.js';

const meta = (name: string, updatedAt: string, extra: object = {}) => ({ name, title: `Title ${name}`, updatedAt, messageCount: 2, pinned: false, archived: false, ...extra });
const message = (type: string, content: unknown) => ({ getType: () => type, content });

let dir: string;
let delivered: string[];
let host: ReturnType<typeof createSessionNotesHost>;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-notes-'));
  delivered = [];
  host = createSessionNotesHost({
    inbox: new SessionInbox(path.join(dir, 'inbox.json')),
    listSessions: async () => [meta('build-a', '1'), meta('build-b', '3'), meta('build-old', '2', { archived: true }), meta('chat-private', '9')] as never,
    loadMessages: async () => [message('human', 'hi'), message('tool', 'secret tool output'), message('ai', [{ type: 'text', text: 'hello' }, { type: 'tool_use' }]), message('ai', '')],
    running: () => ['build-b'],
    onDelivered: target => delivered.push(target),
  });
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('session notes host', () => {
  it('lists only chats of the same kind, without the caller or archived ones', async () => {
    expect(await host.directory.list('build-a')).toEqual([{ name: 'build-b', title: 'Title build-b', updatedAt: '3', messageCount: 2, working: true }]);
  });
  it('reads text messages of a visible chat and nothing of another kind', async () => {
    expect(await host.directory.read('build-a', 'build-b', 10)).toEqual([{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hello' }]);
    expect(await host.directory.read('build-a', 'chat-private', 10)).toBeNull();
    expect(await host.directory.read('build-a', 'build-old', 10)).toBeNull();
  });
  it('delivers a note to a visible chat only and names the sender', async () => {
    expect((await host.directory.send('build-a', 'chat-private', 'x')).status).toBe('refused');
    expect((await host.directory.send('build-a', 'build-b', 'tests pass')).status).toBe('delivered');
    expect(delivered).toEqual(['build-b']);
    const { notes } = host.state('build-b');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ fromSession: 'build-a', fromTitle: 'Title build-a', text: 'tests pass' });
  });
  it('lets the open chat dismiss its notes and refuse new ones', async () => {
    await host.directory.send('build-a', 'build-b', 'one');
    host.dismiss('build-b', host.state('build-b').notes[0]!.id);
    expect(host.state('build-b').notes).toEqual([]);
    host.setBlocked('build-b', true);
    expect(host.state('build-b').blocked).toBe(true);
    expect((await host.directory.send('build-a', 'build-b', 'two')).status).toBe('refused');
    expect(() => host.dismiss(undefined, 'x')).toThrow();
    expect(() => host.setBlocked('build-b', 'yes')).toThrow();
  });
});
