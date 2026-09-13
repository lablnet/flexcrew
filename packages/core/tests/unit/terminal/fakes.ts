import type { TerminalProcess, TerminalProcessFactory, TerminalSpawnRequest } from '../../../src/services/terminal/ports.js';
import { TerminalManager } from '../../../src/services/terminal/TerminalManager.js';

export class FakeProcess implements TerminalProcess {
  written: string[] = [];
  size: [number, number] | null = null;
  killed = 0;
  private data?: (data: string) => void;
  private exit?: (code: number | null) => void;

  constructor(readonly request: TerminalSpawnRequest) {}

  write(data: string): void { this.written.push(data); }
  resize(cols: number, rows: number): void { this.size = [cols, rows]; }
  kill(): void { this.killed += 1; this.finish(null); }
  onData(listener: (data: string) => void): void { this.data = listener; }
  onExit(listener: (code: number | null) => void): void { this.exit = listener; }

  emit(data: string): void { this.data?.(data); }
  finish(code: number | null): void {
    const exit = this.exit;
    this.exit = undefined;
    exit?.(code);
  }
}

export function fakeTerminal(options: { failSpawn?: boolean; vm?: boolean; shells?: boolean } = {}) {
  const processes: FakeProcess[] = [];
  const factory: TerminalProcessFactory = {
    spawn(request) {
      if (options.failSpawn) throw new Error('spawn ENOENT');
      const child = new FakeProcess(request);
      processes.push(child);
      return child;
    },
  };
  let id = 0;
  const manager = new TerminalManager({
    processes: factory,
    vmProcesses: options.vm ? factory : undefined,
    shells: options.shells ? factory : undefined,
    environment: () => ({ PATH: '/usr/bin' }),
    newId: () => `tab-${++id}`,
  });
  return { manager, processes };
}
