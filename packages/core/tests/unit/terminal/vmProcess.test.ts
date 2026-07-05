import { describe, expect, it } from 'vitest';
import { createVmProcessFactory, VM_COMMAND_TIMEOUT_SEC, type RunInVm } from '../../../src/services/terminal/adapters/vmProcess.js';

function start(runInVm: RunInVm) {
  const child = createVmProcessFactory(runInVm).spawn({ command: 'python3 x.py', cwd: '/work', env: {} });
  let output = '';
  child.onData(data => { output += data; });
  const exit = new Promise<number | null>(resolve => child.onExit(resolve));
  return { child, exit, output: () => output };
}

describe('VM terminal process', () => {
  it('runs the command in the VM and reports output and exit code', async () => {
    const calls: unknown[] = [];
    const run = start(async (command, cwd, timeout) => {
      calls.push([command, cwd, timeout]);
      return { exitCode: 2, stdout: 'out', stderr: 'err\n' };
    });
    expect(await run.exit).toBe(2);
    expect(calls).toEqual([['python3 x.py', '/work', VM_COMMAND_TIMEOUT_SEC]]);
    expect(run.output()).toBe('Running in the VM (it starts first if it is not running)…\nout\nerr\n');
  });

  it('shows why the VM could not start', async () => {
    const run = start(async () => { throw new Error('No native hypervisor available'); });
    expect(await run.exit).toBeNull();
    expect(run.output()).toContain('No native hypervisor available');
  });

  it('also reports a synchronous failure', async () => {
    const run = start(() => { throw new Error('The VM is not available on this computer.'); });
    expect(await run.exit).toBeNull();
    expect(run.output()).toContain('not available');
  });

  it('Stop aborts the command and discards late output', async () => {
    let signal!: AbortSignal;
    let release!: (value: { exitCode: number; stdout: string; stderr: string }) => void;
    const run = start((_c, _d, _t, s) => { signal = s; return new Promise(resolve => { release = resolve; }); });
    await Promise.resolve();
    await Promise.resolve();
    run.child.kill();
    expect(await run.exit).toBeNull();
    expect(signal.aborted).toBe(true);
    release({ exitCode: 0, stdout: 'late', stderr: '' });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(run.output()).not.toContain('late');
  });

  it('says typed input is not supported', async () => {
    const run = start(async () => ({ exitCode: 0, stdout: '', stderr: '' }));
    run.child.write('x');
    await run.exit;
    expect(run.output()).toContain('does not accept typed input');
  });
});
