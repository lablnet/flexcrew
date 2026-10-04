import { describe, expect, it } from 'vitest';
import { COMPACT_COMMAND, isSlashCommand, shouldPrefill } from './slashCommands.js';

describe('slash commands', () => {
  it('recognises a slash command, also after leading space', () => {
    expect(isSlashCommand('/compact')).toBe(true);
    expect(isSlashCommand('  /context')).toBe(true);
    expect(isSlashCommand('please /compact')).toBe(false);
  });

  it('offers the compact command as a slash command', () => {
    expect(isSlashCommand(COMPACT_COMMAND)).toBe(true);
  });
});

describe('shouldPrefill', () => {
  it('lets an ordinary prefill replace what is in the box', () => {
    expect(shouldPrefill('half a message')).toBe(true);
    expect(shouldPrefill('')).toBe(true);
  });

  it('never replaces a message being written when asked to keep the draft', () => {
    expect(shouldPrefill('half a message', true)).toBe(false);
    expect(shouldPrefill('', true)).toBe(true);
    expect(shouldPrefill('  \n', true)).toBe(true);
  });
});
