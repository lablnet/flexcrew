/**
 * Ports the terminal manager depends on. The manager never imports `child_process` or a pty
 * library: `runtime.ts` picks the adapter, and tests use fakes.
 */

/** One running command (or, with a pty adapter, one shell). */
export interface TerminalProcess {
  write(data: string): void;
  /** Tell the program the size of the terminal it is shown in (interactive shells only). */
  resize?(cols: number, rows: number): void;
  /** Stop the whole process tree. Safe to call more than once. */
  kill(): void;
  onData(listener: (data: string) => void): void;
  /** Called exactly once; `code` is null when the process was killed or failed to start. */
  onExit(listener: (code: number | null) => void): void;
}

export interface TerminalSpawnRequest {
  /** A single shell command line, run by the user's shell. Absent for an interactive shell. */
  command?: string;
  /** Initial terminal size of an interactive shell. */
  cols?: number;
  rows?: number;
  cwd: string;
  env: NodeJS.ProcessEnv;
}

export interface TerminalProcessFactory {
  spawn(request: TerminalSpawnRequest): TerminalProcess;
}

export interface TerminalManagerDeps {
  processes: TerminalProcessFactory;
  /**
   * Starts an interactive shell on this computer (a pty). When present, host tabs are live shells
   * the user types into; without it they run one command at a time over pipes.
   */
  shells?: TerminalProcessFactory;
  /** Runs commands inside the VM (Cowork). Absent on hosts without one. */
  vmProcesses?: TerminalProcessFactory;
  /** Allowlisted environment for the user's shell; never `process.env` itself. */
  environment(): NodeJS.ProcessEnv;
  /** Unique id for a new tab. */
  newId(): string;
}
