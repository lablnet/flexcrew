import { describe, expect, it } from 'vitest';
import { matchSlashCommands, parseSlashCommand } from './slashCommands.js';
import { chatToMarkdown } from './exportChat.js';

describe('slashCommands', () => {
  it('matches prefix and aliases', () => {
    const all = matchSlashCommands('/');
    expect(all?.length).toBeGreaterThan(3);
    const exp = matchSlashCommands('/md');
    expect(exp?.map((c) => c.name)).toContain('export');
    expect(matchSlashCommands('hello')).toBeNull();
    expect(matchSlashCommands('/mode code')).toBeNull();
  });

  it('parses command name and arguments', () => {
    expect(parseSlashCommand('/mode code')).toEqual({ name: 'mode', args: 'code' });
    expect(parseSlashCommand('/clear')).toEqual({ name: 'new', args: '' });
    expect(parseSlashCommand('/unknown')).toBeNull();
  });
});

describe('chatToMarkdown', () => {
  it('formats user and assistant messages and skips tool rows', () => {
    const md = chatToMarkdown('My Chat', [
      { id: '1', role: 'user', content: 'Hi', timestamp: '2026-01-01T00:00:00Z' },
      { id: '2', role: 'tool', content: 'ls', timestamp: '2026-01-01T00:00:01Z' },
      { id: '3', role: 'assistant', content: 'Hello!', timestamp: '2026-01-01T00:00:02Z' },
    ]);
    expect(md).toContain('# My Chat');
    expect(md).toContain('## You\n\nHi');
    expect(md).toContain('## FlexCrew\n\nHello!');
    expect(md).not.toContain('ls');
  });
});
