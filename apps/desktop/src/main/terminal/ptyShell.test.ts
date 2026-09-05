import { describe, expect, it } from 'vitest';
import { tmpdir } from 'node:os';
import { realpathSync } from 'node:fs';
import { terminalEnvironment } from '@flexcrew/core/services/terminal/terminalEnvironment.js';
import { interactiveShell, ptyShellFactory } from './ptyShell.js';

const posix = process.platform !== 'win32';

/** Start a shell and collect what it prints until `done` says enough was seen. */
function session(done: (output: string) => boolean, act: (shell: ReturnType<typeof ptyShellFactory.spawn>) => void, size?: { cols: number; rows: number }) {
  return new Promise<{ output: string; code: number | null | 'open' }>(resolve => {
    const shell = ptyShellFactory.spawn({ cwd: realpathSync(tmpdir()), env: terminalEnvironment(), ...size });
    let output = '';
    let settled = false;
    const finish = (code: number | null | 'open') => { if (!settled) { settled = true; shell.kill(); resolve({ output, code }); } };
    shell.onData(data => { output += data; if (done(output)) finish('open'); });
    shell.onExit(code => finish(code));
    setTimeout(() => finish('open'), 15_000);
    act(shell);
  });
}

describe('interactiveShell', () => {
  it('uses the login shell, or cmd on Windows', () => {
    expect(interactiveShell({ SHELL: '/bin/zsh' }, 'darwin')).toEqual({ file: '/bin/zsh', args: ['-l'] });
    expect(interactiveShell({}, 'linux')).toEqual({ file: '/bin/sh', args: ['-l'] });
    expect(interactiveShell({ ComSpec: 'C:\\Windows\\cmd.exe' }, 'win32')).toEqual({ file: 'C:\\Windows\\cmd.exe', args: [] });
  });
});

describe.runIf(posix)('ptyShellFactory (real pty)', () => {
  it('is a real terminal: commands typed into it run, and the program sees a tty', async () => {
    const result = await session(output => /is-a-tty-\d+-done/.test(output), shell => shell.write('test -t 0 && echo is-a-tty-$((6*7))-done\r'));
    expect(result.output).toContain('is-a-tty-42-done');
  }, 20_000);

  it('runs in the given folder with the allowlisted environment, not the app\'s', async () => {
    process.env.FLEXCREW_TEST_SECRET = 'leak';
    try {
      // The terminal echoes what is typed, so each marker ends in arithmetic only the shell's own output can contain.
      const result = await session(output => output.includes('end-42'), shell => shell.write('echo "cwd=$(pwd) secret=[${FLEXCREW_TEST_SECRET}] end-$((6*7))"\r'));
      expect(result.output).toContain(`cwd=${realpathSync(tmpdir())} secret=[] end-42`);
    } finally {
      delete process.env.FLEXCREW_TEST_SECRET;
    }
  }, 20_000);

  it('reports its size and follows a resize', async () => {
    // Resize only once the first size has been printed: the shell may take a moment to start.
    let shellRef: ReturnType<typeof ptyShellFactory.spawn> | undefined;
    let resized = false;
    const result = await session(output => {
      if (!resized && /size1=\d+x\d+-42/.test(output)) {
        resized = true;
        shellRef!.resize!(132, 43);
        shellRef!.write('echo size2=$(tput cols)x$(tput lines)-$((6*7))\r');
      }
      return /size2=\d+x\d+-42/.test(output);
    }, shell => {
      shellRef = shell;
      shell.write('echo size1=$(tput cols)x$(tput lines)-$((6*7))\r');
    }, { cols: 90, rows: 20 });
    expect(result.output).toContain('size1=90x20-42');
    expect(result.output).toContain('size2=132x43-42');
  }, 20_000);

  it('Ctrl+C stops the running command and keeps the shell', async () => {
    let stage: 'start' | 'sleeping' | 'interrupted' = 'start';
    let shellRef: ReturnType<typeof ptyShellFactory.spawn> | undefined;
    const result = await session(output => {
      // Each step waits for the shell to show the one before it, so nothing depends on how fast the shell starts.
      if (stage === 'start' && output.includes('ready-42')) {
        stage = 'sleeping';
        shellRef!.write('sleep 60\r');
        setTimeout(() => {
          shellRef!.write('\u0003');
          stage = 'interrupted';
          setTimeout(() => shellRef!.write('echo still-here-$((6*7))\r'), 400);
        }, 500);
      }
      return output.includes('still-here-42');
    }, shell => {
      shellRef = shell;
      shell.write('echo ready-$((6*7))\r');
    });
    expect(result.output).toContain('still-here-42');
    expect(result.code).toBe('open');
  }, 20_000);

  it('reports the exit code when the shell ends, and ignores writes afterwards', async () => {
    const shell = ptyShellFactory.spawn({ cwd: realpathSync(tmpdir()), env: terminalEnvironment() });
    const code = await new Promise<number | null>(resolve => { shell.onData(() => {}); shell.onExit(resolve); shell.write('exit 3\r'); });
    expect(code).toBe(3);
    shell.write('ignored');
    shell.resize!(80, 24);
    shell.kill();
  }, 20_000);
});
