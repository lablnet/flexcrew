import { describe, expect, it } from 'vitest';
import { COMPACT_COMMAND, isSlashCommand } from './slashCommands.js';

describe('slash commands', () => {
  it('recognises a slash command, also after leading space', () => {
    expect(isSlashCommand('/compact')).toBe(true);
    expect(isSlashCommand('  /context')).toBe(true);
    expect(isSlashCommand('please /compact')).toBe(false);
  });

  it('runs compaction as a slash command', () => {
    expect(isSlashCommand(COMPACT_COMMAND)).toBe(true);
  });
});
