/** Ports of the dev-server service; adapters live in `adapters/`, chosen only by `runtime.ts`. */

export interface DevServerProcess {
  readonly pid?: number;
  hasExited(): boolean;
  /** Kill the whole process tree. Synchronous so it can run from an exit handler. */
  kill(): void;
  /** Tail of combined stdout and stderr (bounded by the adapter). */
  output(): string;
}

export interface DevServerLauncher {
  /** Allowlisted base environment; never `process.env`. */
  baseEnvironment(): NodeJS.ProcessEnv;
  start(launch: { command: string; cwd: string; env: NodeJS.ProcessEnv }): Promise<DevServerProcess>;
}

export interface PreviewPorts {
  pickFreePort(): Promise<number>;
  /** True when something accepts connections on the loopback port. */
  isListening(port: number): Promise<boolean>;
}

export interface PreviewClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}
