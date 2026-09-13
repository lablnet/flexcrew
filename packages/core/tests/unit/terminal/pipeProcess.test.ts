import { describe, expect, it } from 'vitest';
import { tmpdir } from 'node:os';
import { pipeProcessFactory } from '../../../src/services/terminal/adapters/pipeProcess.js';
import { terminalEnvironment } from '../../../src/services/terminal/terminalEnvironment.js';

const posix = process.platform !== 'win32';

function run(command: string, act?: (child: ReturnType<typeof pipeProcessFactory.spawn>) => void) {
  return new Promise<{ output: string; code: number | null }>(resolve => {
    const child = pipeProcessFactory.spawn({ command, cwd: tmpdir(), env: terminalEnvironment() });
    let output = '';
    child.onData(data => { output += data; });
    child.onExit(code => resolve({ output, code }));
    act?.(child);
  });
}

describe.runIf(posix)('pipeProcessFactory (real shell)', () => {
  it('runs a command and reports output and exit code', async () => {
    expect(await run('echo hello && exit 3')).toEqual({ output: 'hello\n', code: 3 });
  });

  it('captures stderr and passes typed input', async () => {
    const result = await run('read line; echo "got $line" 1>&2', child => child.write('typed\n'));
    expect(result).toEqual({ output: 'got typed\n', code: 0 });
  });

  it('does not expose host secrets to the command', async () => {
    process.env.FLEXCREW_TEST_SECRET = 'leak';
    try {
      expect((await run('echo "[${FLEXCREW_TEST_SECRET}]"')).output).toBe('[]\n');
    } finally {
      delete process.env.FLEXCREW_TEST_SECRET;
    }
  });

  it('kill stops the whole process tree', async () => {
    const started = Date.now();
    const result = await run('sleep 30 & sleep 30; echo never', child => setTimeout(() => child.kill(), 200));
    expect(result.code).toBeNull();
    expect(result.output).not.toContain('never');
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
