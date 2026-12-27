import { describe, it, expect, vi } from 'vitest';
import { MAX_EDIT_LENGTH, canEditMessage, canSendEdit, neighborVersion, userMessageAfterReplies, validateEditedText, versionLabel } from './messageEditing.js';

const on = { available: true, busy: false };

describe('canEditMessage', () => {
  it('allows your own persisted messages when nothing is running', () => {
    expect(canEditMessage({ role: 'user', sourceId: 'm1' }, on)).toBe(true);
  });
  it('refuses assistant messages, messages without an id, a running agent and a missing capability', () => {
    expect(canEditMessage({ role: 'assistant', sourceId: 'm1' }, on)).toBe(false);
    expect(canEditMessage({ role: 'user' }, on)).toBe(false);
    expect(canEditMessage({ role: 'user', sourceId: 'm1' }, { available: true, busy: true })).toBe(false);
    expect(canEditMessage({ role: 'user', sourceId: 'm1' }, { available: false, busy: false })).toBe(false);
  });
});

describe('validateEditedText / canSendEdit', () => {
  it('rejects empty, whitespace-only, command and oversized drafts', () => {
    expect(validateEditedText('')).toMatch(/empty/);
    expect(validateEditedText('   \n ')).toMatch(/empty/);
    expect(validateEditedText('/compact')).toMatch(/Commands/);
    expect(validateEditedText('  /x')).toMatch(/Commands/);
    expect(validateEditedText('a'.repeat(MAX_EDIT_LENGTH + 1))).toMatch(/too long/);
  });
  it('accepts normal text, including a slash that is not the first character', () => {
    expect(validateEditedText('use a/b paths')).toBeNull();
  });
  it('only allows sending when the text really changed', () => {
    expect(canSendEdit('hello', 'hello')).toBe(false);
    expect(canSendEdit('hello', '  hello  ')).toBe(false);
    expect(canSendEdit('hello', 'hello there')).toBe(true);
    expect(canSendEdit('hello', '')).toBe(false);
    expect(canSendEdit('hello', '/run')).toBe(false);
  });
});

describe('version switcher', () => {
  const at = (position: number, count: number) => ({ forkId: 'f', position, count });
  it('labels the position', () => {
    expect(versionLabel(at(2, 3))).toBe('2 / 3');
  });
  it('moves one step and disables at the ends', () => {
    expect(neighborVersion(at(2, 3), 'previous')).toBe(0);
    expect(neighborVersion(at(2, 3), 'next')).toBe(2);
    expect(neighborVersion(at(1, 3), 'previous')).toBeNull();
    expect(neighborVersion(at(3, 3), 'next')).toBeNull();
    expect(neighborVersion(at(1, 2), 'next')).toBe(1);
  });
});

import { findRetryTarget, runRetry } from './messageEditing.js';

describe('retry', () => {
  const m = (role: string, id: string, content = id, sourceId?: string) => ({ id, role, content, kind: 'text', timestamp: '', sourceId }) as never;

  it('targets the latest reply and its prompt', () => {
    const t = findRetryTarget([m('user', 'u1', 'q1', 'h1'), m('assistant', 'a1'), m('user', 'u2', 'q2', 'h2'), m('activity', 'x'), m('assistant', 'a2')]);
    expect(t).toEqual({ reply: 'a2', prompt: 'q2', sourceId: 'h2' });
    expect(findRetryTarget([m('user', 'u1')])).toBeNull();
    expect(findRetryTarget([m('assistant', 'a1')])).toBeNull();
  });

  it('retries as a new version when the prompt has an id, without resending', async () => {
    const edit = vi.fn().mockResolvedValue(null); const resend = vi.fn();
    await runRetry({ reply: 'a', prompt: 'q', sourceId: 'h1' }, { edit, resend });
    expect(edit).toHaveBeenCalledWith('h1', 'q');
    expect(resend).not.toHaveBeenCalled();
  });

  it('falls back to resending for commands, missing ids, or a failed edit', async () => {
    const resend = vi.fn();
    await runRetry({ reply: 'a', prompt: '/x' }, { edit: vi.fn(), resend });
    await runRetry({ reply: 'a', prompt: 'q', sourceId: 'h' }, { edit: vi.fn().mockResolvedValue('boom'), resend });
    await runRetry({ reply: 'a', prompt: 'q', sourceId: 'h' }, { resend });
    expect(resend).toHaveBeenCalledTimes(3);
  });
});

describe('userMessageAfterReplies', () => {
  const msg = (id: string, role: 'user' | 'assistant' | 'system', sourceId?: string) =>
    ({ id, role, content: id, kind: 'markdown', timestamp: '2026-12-16T10:00:00.000Z', ...(sourceId ? { sourceId } : {}) }) as never;

  it('maps each reply to your next message, and leaves out the reply that ends the chat', () => {
    const after = userMessageAfterReplies([
      msg('u1', 'user', 'h1'), msg('a1', 'assistant'), msg('note', 'assistant'),
      msg('wake', 'system'), msg('u2', 'user', 'h2'), msg('a2', 'assistant'),
    ]);
    expect([...after.entries()]).toEqual([['note', 'h2'], ['a1', 'h2']]);
  });

  it('skips your messages that cannot be named (no id), using the next one that can', () => {
    const after = userMessageAfterReplies([msg('a1', 'assistant'), msg('u-cmd', 'user'), msg('a2', 'assistant'), msg('u2', 'user', 'h2')]);
    expect(after.get('a1')).toBe('h2');
    expect(after.get('a2')).toBe('h2');
  });
});
