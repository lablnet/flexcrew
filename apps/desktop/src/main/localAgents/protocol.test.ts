import { describe, expect, it } from 'vitest';
import { cliInvocation } from './protocol.js';

describe('cliInvocation: effort', () => {
  it('passes the chosen effort to Claude Code', () => {
    const { args } = cliInvocation('claude-cli', 'hi', [], undefined, 'sonnet', 'xhigh');
    expect(args.slice(args.indexOf('--effort'), args.indexOf('--effort') + 2)).toEqual(['--effort', 'xhigh']);
  });

  it('adds nothing without a chosen effort, or for a CLI without the flag', () => {
    expect(cliInvocation('claude-cli', 'hi', [], undefined, 'sonnet').args).not.toContain('--effort');
    expect(cliInvocation('codex-cli', 'hi', [], undefined, 'default', 'high').args).not.toContain('--effort');
  });
});
