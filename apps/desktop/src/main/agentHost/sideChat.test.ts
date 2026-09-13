import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }));
const { createSideChat } = await import('./sideChat.js');

function setup() {
  const sendSideMessage = vi.fn(async () => true);
  const agent = { sessionName: 'code-chat-1', agentMode: 'build', forkConversation: () => ({ sessionName: 'side-1' }) };
  const session = { initializing: false, boot: { agent }, config: { projectRoot: '/p' } };
  const turns = { processing: false, sendSideMessage, interruptAgent: vi.fn(), sideTurnActive: false };
  const sideChat = createSideChat(session as never, turns as never);
  const request = (extra: Record<string, unknown>) => ({ id: 'tab-1', sessionName: 'code-chat-1', projectRoot: '/p', text: '', ...extra }) as never;
  return { sideChat, sendSideMessage, request };
}

describe('Side Chat attachments', () => {
  it('still sends a plain message, with no attachments', async () => {
    const { sideChat, sendSideMessage, request } = setup();
    await sideChat.send(1, request({ text: 'hello' }), () => undefined);
    expect(sendSideMessage).toHaveBeenCalledWith('hello', expect.anything(), undefined);
  });

  it('refuses an empty message with nothing attached', async () => {
    const { sideChat, sendSideMessage, request } = setup();
    await expect(sideChat.send(1, request({ text: '  ' }), () => undefined)).rejects.toThrow(/attach a file/);
    await expect(sideChat.send(1, request({ text: '  ', attachments: [] }), () => undefined)).rejects.toThrow(/attach a file/);
    expect(sendSideMessage).not.toHaveBeenCalled();
  });

  it('refuses files that were not staged for the conversation, and malformed lists', async () => {
    const { sideChat, sendSideMessage, request } = setup();
    const stranger = { id: 'x', kind: 'file', name: 'secret.txt', path: '/etc/passwd', mimeType: 'text/plain', size: 1 };
    await expect(sideChat.send(1, request({ text: 'look', attachments: [stranger] }), () => undefined)).rejects.toThrow();
    await expect(sideChat.send(1, request({ text: 'look', attachments: 'nope' }), () => undefined)).rejects.toThrow(/list/);
    expect(sendSideMessage).not.toHaveBeenCalled();
  });
});

describe('Side Chat knows what the main chat is', () => {
  it('tells the agent on the first turn only, without changing the visible question', async () => {
    const { sideChat, sendSideMessage, request } = setup();
    await sideChat.send(1, request({ text: 'Send Hi to main chat' }), () => undefined);
    const first = sendSideMessage.mock.calls[0]![1] as { input?: string };
    expect(first.input).toContain('"code-chat-1"');
    expect(first.input).toContain('send_session_message');
    expect(first.input).toContain('Send Hi to main chat');
    expect(sendSideMessage.mock.calls[0]![0]).toBe('Send Hi to main chat');
    await sideChat.send(1, request({ text: 'and again' }), () => undefined);
    expect((sendSideMessage.mock.calls[1]![1] as { input?: string }).input).toBeUndefined();
  });
});
