import { describe, expect, it } from 'vitest';
import { isReadOnlyCommand, mayRunWithoutAsking } from '../../src/apps/runs/service/autoApproval.js';

describe('isReadOnlyCommand', () => {
  it.each(['ls -la', 'cat a.txt | grep foo | wc -l', 'git status', 'git log --oneline', 'find . -name "*.ts"', 'pwd && ls', 'sed -n 1,5p file'])('allows %s', (c) => expect(isReadOnlyCommand(c)).toBe(true));
  it.each([
    'rm -rf x', 'echo hi > out.txt', 'cat a >> b', 'ls; rm x', 'ls $(rm x)', 'ls `id`', 'find . -delete', 'find . -exec rm {} +',
    'sed -i s/a/b/ f', 'git push', 'git commit -m x', 'npm install', 'curl http://x', 'ls &', 'cat <(ls)', 'ls\nrm x', '', 'git diff --output=x',
  ])('asks for %s', (c) => expect(isReadOnlyCommand(c)).toBe(false));
});

describe('mayRunWithoutAsking', () => {
  it('passes file writes and read-only commands only', () => {
    expect(mayRunWithoutAsking('write_file', { path: 'a' })).toBe(true);
    expect(mayRunWithoutAsking('run_command', { command: 'ls' })).toBe(true);
    expect(mayRunWithoutAsking('run_command', { command: 'rm a' })).toBe(false);
    expect(mayRunWithoutAsking('run_command', {})).toBe(false);
    for (const t of ['delete_file', 'remove_holding', 'mcp_x']) expect(mayRunWithoutAsking(t, { command: 'ls' })).toBe(false);
  });
});
