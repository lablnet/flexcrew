import type {
  AppElementTarget,
  AppLogEntry,
  AppPageInfo,
  AppScreenshot,
  AppSnapshot,
} from '../../types/appControl.js';

/**
 * Ports of the app-control service. The session manager depends only on these, so it can be tested
 * with fakes; the Playwright and Node implementations live in `adapters/`.
 */

/** Events a CDP client reports back to the session that owns it. */
export interface CdpClientEvents {
  /** The main frame of a page loaded a new document: element refs for that page are now stale. */
  onNavigated(pageId: string): void;
  onLog(entry: Omit<AppLogEntry, 'at'>): void;
  /** The debugging connection dropped (app quit or crashed). */
  onDisconnected(): void;
}

/** One live CDP connection to an app. Every method acts on the pages of that app only. */
export interface CdpClient {
  listPages(): Promise<AppPageInfo[]>;
  snapshot(pageId: string, options: { timeoutMs: number }): Promise<AppSnapshot>;
  screenshot(pageId: string, options: { fullPage: boolean; maxBytes: number }): Promise<AppScreenshot>;
  click(pageId: string, target: AppElementTarget, options: { timeoutMs: number; double: boolean }): Promise<void>;
  /** Type into `target`, or into the focused element when no target is given. */
  type(
    pageId: string,
    target: AppElementTarget | undefined,
    text: string,
    options: { timeoutMs: number; clear: boolean }
  ): Promise<void>;
  press(pageId: string, target: AppElementTarget | undefined, key: string, options: { timeoutMs: number }): Promise<void>;
  select(pageId: string, target: AppElementTarget, values: readonly string[], options: { timeoutMs: number }): Promise<void>;
  /** Evaluate a JavaScript expression in the page and return its JSON-serialisable result. */
  evaluate(pageId: string, expression: string): Promise<unknown>;
  waitFor(pageId: string, condition: { text?: string; selector?: string }, options: { timeoutMs: number }): Promise<void>;
  /** Drop the connection without closing the app. */
  close(): Promise<void>;
}

export interface CdpConnector {
  /** Connect to the CDP endpoint on the loopback `port`. */
  connect(port: number, events: CdpClientEvents, options: { timeoutMs: number }): Promise<CdpClient>;
}

/** A started app process (the whole tree is owned by the session). */
export interface AppProcess {
  readonly pid?: number;
  /** Resolves with the exit code once the process has ended. */
  readonly exited: Promise<number | null>;
  hasExited(): boolean;
  /** Kill the process tree. Synchronous so it can run from a process `exit` handler. */
  kill(): void;
  /** Tail of the combined stdout/stderr, for launch error messages. */
  output(): string;
}

/** Starts approved commands and knows what the host's launch boundary allows. */
export interface AppProcessLauncher {
  /** Why apps cannot be launched on this host, if they cannot; checked before asking for approval. */
  unsupportedReason(): string | undefined;
  /**
   * True when launched commands run inside the protected-shell sandbox. Chromium cannot start its
   * own sandbox there, so the launch plan turns it off (and says so in the approval).
   */
  launchesAreSandboxed(): boolean;
  /** Allowlisted base environment for launched apps. */
  baseEnvironment(): NodeJS.ProcessEnv;
  start(launch: { command: string; cwd: string; env: NodeJS.ProcessEnv }): Promise<AppProcess>;
}

/** Loopback debugging ports. */
export interface DebugPorts {
  pickFreePort(): Promise<number>;
  /** True when a CDP endpoint answers on the loopback port. */
  probeDebugEndpoint(port: number): Promise<boolean>;
}

/** Throwaway profile directories, one per isolated launch. */
export interface ProfileStore {
  create(): string;
  remove(dir: string): void;
}

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}
