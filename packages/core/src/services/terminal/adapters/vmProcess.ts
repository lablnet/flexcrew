import type { TerminalProcess, TerminalProcessFactory } from '../ports.js';

/** Longest a command started from chat may run in the VM. */
export const VM_COMMAND_TIMEOUT_SEC = 600;

export type RunInVm = (
  command: string,
  cwd: string,
  timeoutSec: number,
  signal: AbortSignal
) => Promise<{ exitCode: number; stdout: string; stderr: string }>;

/**
 * Runs a command line inside the VM. The VM is started on demand by `runInVm`; it returns output
 * only when the command ends, so the tab shows a waiting line first. Typed input is not supported
 * (VM commands get no stdin). Stop aborts the command and keeps the VM.
 */
export function createVmProcessFactory(runInVm: RunInVm): TerminalProcessFactory {
  return {
    spawn({ command, cwd }): TerminalProcess {
      if (!command) throw new Error('The VM terminal runs one command at a time.');
      const line = command;
      const controller = new AbortController();
      let onData: (data: string) => void = () => {};
      let onExit: ((code: number | null) => void) | undefined;
      let settled: { code: number | null } | undefined;
      const finish = (code: number | null) => {
        if (settled) return;
        settled = { code };
        onExit?.(code);
      };

      // Deferred one tick so the manager has attached its listeners before anything is emitted.
      queueMicrotask(() => {
        onData('Running in the VM (it starts first if it is not running)…\n');
        Promise.resolve()
          .then(() => runInVm(line, cwd, VM_COMMAND_TIMEOUT_SEC, controller.signal))
          .then(result => {
            if (controller.signal.aborted) return finish(null);
            if (result.stdout) onData(result.stdout.endsWith('\n') ? result.stdout : `${result.stdout}\n`);
            if (result.stderr) onData(result.stderr.endsWith('\n') ? result.stderr : `${result.stderr}\n`);
            finish(result.exitCode);
          })
          .catch(error => {
            if (!controller.signal.aborted) onData(`${error instanceof Error ? error.message : String(error)}\n`);
            finish(null);
          });
      });

      return {
        write() {
          onData('This VM command does not accept typed input.\n');
        },
        kill() {
          controller.abort();
          finish(null);
        },
        onData(listener) {
          onData = listener;
        },
        onExit(listener) {
          onExit = listener;
          if (settled) listener(settled.code);
        },
      };
    },
  };
}
