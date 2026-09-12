import { describe, expect, it } from 'vitest';
import { isValidCommandLine, MAX_COMMAND_LENGTH, runnableCommand } from '../../../src/services/terminal/commandLine.js';
import { normalizeTerminalText, stripAnsi, TerminalOutputBuffer } from '../../../src/services/terminal/outputBuffer.js';
import { terminalEnvironment } from '../../../src/services/terminal/terminalEnvironment.js';
import { shellInvocation } from '../../../src/services/terminal/adapters/pipeProcess.js';

describe('runnableCommand', () => {
  it('offers Run for single-line shell blocks', () => {
    expect(runnableCommand('bash', 'npm test')).toBe('npm test');
    expect(runnableCommand('sh', 'npm test\n')).toBe('npm test');
    expect(runnableCommand('ZSH', '  git status  ')).toBe('git status');
    expect(runnableCommand('bash', '$ pnpm install')).toBe('pnpm install');
    expect(runnableCommand('bash', 'a && b | c')).toBe('a && b | c');
  });

  it('gives Copy only for everything else', () => {
    expect(runnableCommand('bash', 'cd app\nnpm test')).toBeNull();
    expect(runnableCommand('bash', 'echo a \\')).toBeNull();
    expect(runnableCommand('bash', '')).toBeNull();
    expect(runnableCommand('bash', '   \n  ')).toBeNull();
    expect(runnableCommand('ts', 'npm test')).toBeNull();
    expect(runnableCommand('text', 'npm test')).toBeNull();
    expect(runnableCommand(undefined, 'npm test')).toBeNull();
    expect(runnableCommand('bash', 'echo \u001b[31mred')).toBeNull();
    expect(runnableCommand('bash', 'a'.repeat(MAX_COMMAND_LENGTH + 1))).toBeNull();
  });
});

describe('isValidCommandLine', () => {
  it('accepts one printable line and rejects the rest', () => {
    expect(isValidCommandLine('ls -la\t/tmp')).toBe(true);
    expect(isValidCommandLine('ls\nrm x')).toBe(false);
    expect(isValidCommandLine('ls\r')).toBe(false);
    expect(isValidCommandLine('')).toBe(false);
    expect(isValidCommandLine(42)).toBe(false);
    expect(isValidCommandLine(null)).toBe(false);
  });
});

describe('terminal output', () => {
  it('strips colour, cursor and title sequences', () => {
    expect(stripAnsi('\u001b[1;31merror\u001b[0m')).toBe('error');
    expect(stripAnsi('\u001b]0;title\u0007text')).toBe('text');
    expect(stripAnsi('a\u001b[2Kb')).toBe('ab');
  });

  it('keeps only the last state of a rewritten line', () => {
    expect(normalizeTerminalText('10%\r50%\r100%\ndone\r\n')).toBe('100%\ndone\n');
  });

  it('keeps the newest output within its bound', () => {
    const buffer = new TerminalOutputBuffer(10);
    buffer.append('12345');
    expect(buffer.truncated).toBe(false);
    buffer.append('67890abc');
    expect(buffer.raw()).toBe('4567890abc');
    expect(buffer.truncated).toBe(true);
    buffer.clear();
    expect(buffer.raw()).toBe('');
    expect(buffer.truncated).toBe(false);
  });

  it('returns trailing lines', () => {
    const buffer = new TerminalOutputBuffer(1000);
    buffer.append('a\nb\nc\n');
    expect(buffer.tail(2)).toBe('b\nc');
    expect(buffer.tail(0)).toBe('c');
  });
});

describe('terminal environment and shell', () => {
  it('never passes secrets from the host environment', () => {
    const env = terminalEnvironment({
      PATH: '/bin', HOME: '/home/u', SHELL: '/bin/zsh', SSH_AUTH_SOCK: '/tmp/agent',
      OPENAI_API_KEY: 'sk-secret', ANTHROPIC_API_KEY: 'secret', FLEXCREW_HOME: '/x', AWS_SECRET_ACCESS_KEY: 's', GITHUB_TOKEN: 't',
    });
    expect(env).toEqual({ PATH: '/bin', HOME: '/home/u', SHELL: '/bin/zsh', SSH_AUTH_SOCK: '/tmp/agent' });
  });

  it('runs the line with the user\'s login shell, or cmd on Windows', () => {
    expect(shellInvocation('npm test', { SHELL: '/bin/zsh' }, 'darwin')).toEqual({ executable: '/bin/zsh', args: ['-l', '-c', 'npm test'] });
    expect(shellInvocation('npm test', {}, 'linux')).toEqual({ executable: '/bin/sh', args: ['-l', '-c', 'npm test'] });
    expect(shellInvocation('dir', { ComSpec: 'C:\\Windows\\cmd.exe' }, 'win32')).toEqual({ executable: 'C:\\Windows\\cmd.exe', args: ['/d', '/s', '/c', 'dir'] });
  });

  it('refuses commands with hidden or reordering characters, and still allows a tab', () => {
    for (const hidden of ['\u202e', '\u200b', '\u0085', '\u2028', '\u2066']) expect(isValidCommandLine(`ls ${hidden}-la`)).toBe(false);
    expect(isValidCommandLine('ls\t-la')).toBe(true);
  });
});
