import { describe, expect, it } from 'vitest';
import { CONTEXT_COMMAND, isSlashCommand } from './slashCommands.js';

describe('slash commands', () => {
  it('recognises a slash command, also after leading space', () => {
    expect(isSlashCommand('/compact')).toBe(true);
    expect(isSlashCommand('  /context')).toBe(true);
    expect(isSlashCommand('please /compact')).toBe(false);
  });

  it('shows the context as a slash command', () => {
    expect(isSlashCommand(CONTEXT_COMMAND)).toBe(true);
  });
});
