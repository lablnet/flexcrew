import type {
  AppControlLimits,
  AppLaunchPlan,
  AppLaunchRequest,
  AppSessionEndReason,
  AppSessionInfo,
} from '../../types/appControl.js';
import type { AppProcess, CdpConnector } from './ports.js';
import { AppLauncher, launchFailure, type AppLauncherDeps } from './appLauncher.js';
import { AppSession } from './AppSession.js';
import { AppControlError } from './errors.js';

export const DEFAULT_APP_CONTROL_LIMITS: AppControlLimits = {
  maxSessionsPerOwner: 2,
  maxSessions: 4,
  maxRuntimeMs: 30 * 60_000,
  launchTimeoutMs: 60_000,
  maxLogEntries: 200,
  maxLogEntryChars: 500,
  maxScreenshotBytes: 1_500_000,
  maxPageTextChars: 12_000,
  maxSnapshotChars: 30_000,
  maxEvaluateResultChars: 10_000,
  actionTimeoutMs: 10_000,
};

/** Longest launch wait a caller may ask for (cold dev-server builds can be slow). */
export const MAX_LAUNCH_TIMEOUT_MS = 180_000;
const CONNECT_TIMEOUT_MS = 15_000;

/** Observer for hosts that show controlled apps (e.g. the desktop task list). */
export interface AppSessionListener {
  started(info: AppSessionInfo): void;
  ended(info: AppSessionInfo, reason: AppSessionEndReason): void;
}

interface ManagedSession {
  session: AppSession;
  process?: AppProcess;
  profileDir?: string;
  timer: ReturnType<typeof setTimeout>;
}

export interface AppControlDeps extends AppLauncherDeps {
  connector: CdpConnector;
  limits?: Partial<AppControlLimits>;
}

/**
 * The registry of controlled apps: which chat owns each one, how many may exist, and when each
 * ends. A session can only be reached by the chat that owns it, and ends when it is closed, the app
 * exits, the debugging connection drops, the turn is stopped, or the runtime cap passes. Starting a
 * process is `AppLauncher`'s job; acting on pages is `AppSession`'s.
 */
export class AppControlManager {
  private readonly sessions = new Map<string, ManagedSession>();
  private readonly listeners = new Set<AppSessionListener>();
  private readonly stopSignals = new WeakSet<AbortSignal>();
  /** Launches that are starting; they count toward the limits so parallel calls cannot exceed them. */
  private readonly starting = new Map<string, number>();
  private readonly limits: AppControlLimits;
  private readonly launcher: AppLauncher;
  private counter = 0;

  constructor(private readonly deps: AppControlDeps) {
    this.limits = { ...DEFAULT_APP_CONTROL_LIMITS, ...deps.limits };
    this.launcher = new AppLauncher(deps);
  }

  /** Register an observer; returns the function that removes it. */
  subscribe(listener: AppSessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  list(owner: string): AppSessionInfo[] {
    return [...this.sessions.values()].map((entry) => entry.session.info).filter((info) => info.owner === owner);
  }

  /**
   * The session to act on. Sessions of other chats are indistinguishable from missing ones.
   * Without `appId`, the owner's only running app is used.
   */
  get(owner: string, appId?: string): AppSession {
    const own = [...this.sessions.values()].map((entry) => entry.session).filter((session) => session.info.owner === owner);
    if (appId) {
      const match = own.find((session) => session.info.id === appId);
      if (!match) throw new AppControlError(`No running app with app_id "${appId}". Use action "launch" first.`);
      return match;
    }
    if (!own.length) throw new AppControlError('No app is running in this chat. Use action "launch" first.');
    if (own.length > 1) {
      throw new AppControlError(`Several apps are running; pass app_id (${own.map((session) => session.info.id).join(', ')}).`);
    }
    return own[0];
  }

  private assertCapacity(owner: string): void {
    const ownerStarting = this.starting.get(owner) ?? 0;
    const totalStarting = [...this.starting.values()].reduce((sum, count) => sum + count, 0);
    if (this.list(owner).length + ownerStarting >= this.limits.maxSessionsPerOwner) {
      throw new AppControlError(
        `This chat already controls ${this.limits.maxSessionsPerOwner} apps. Close one with action "close" first.`
      );
    }
    if (this.sessions.size + totalStarting >= this.limits.maxSessions) {
      throw new AppControlError('Too many apps are being controlled. Close one first.');
    }
  }

  /** Plan a launch for approval, if the chat may start another app. See `AppLauncher.plan`. */
  async planLaunch(owner: string, request: AppLaunchRequest): Promise<AppLaunchPlan> {
    this.assertCapacity(owner);
    return this.launcher.plan(request);
  }

  /** Release what `planLaunch` reserved when the launch was denied or abandoned. */
  discardPlan(plan: AppLaunchPlan): void {
    this.launcher.discard(plan);
  }

  private reserve(owner: string): () => void {
    this.starting.set(owner, (this.starting.get(owner) ?? 0) + 1);
    return () => {
      const next = (this.starting.get(owner) ?? 1) - 1;
      if (next > 0) this.starting.set(owner, next);
      else this.starting.delete(owner);
    };
  }

  /**
   * Start an approved plan, connect to it and register the session. On any failure the process
   * tree is killed and the profile removed, so a failed launch leaves nothing behind.
   */
  async launch(
    owner: string,
    plan: AppLaunchPlan,
    options: { signal?: AbortSignal; timeoutMs?: number } = {}
  ): Promise<AppSessionInfo> {
    try {
      this.assertCapacity(owner);
    } catch (error) {
      this.launcher.discard(plan);
      throw error;
    }
    const release = this.reserve(owner);
    try {
      const process = await this.launcher.start(plan, {
        signal: options.signal,
        timeoutMs: Math.min(options.timeoutMs ?? this.limits.launchTimeoutMs, MAX_LAUNCH_TIMEOUT_MS),
      });
      try {
        const info: AppSessionInfo = {
          id: `app_${++this.counter}`,
          kind: 'launched',
          owner,
          port: plan.port,
          command: plan.command,
          pid: process.pid,
          startedAt: this.deps.clock.now(),
        };
        const session = await this.connect(info);
        if (options.signal?.aborted) {
          await session.disconnect().catch(() => undefined);
          throw new AppControlError('The launch was stopped.');
        }
        this.register(session, process, plan.profileDir);
        void process.exited.then(() => this.end(info.id, 'exited'));
        return info;
      } catch (error) {
        process.kill();
        this.launcher.discard(plan);
        throw launchFailure(error, process);
      }
    } finally {
      release();
    }
  }

  /** Connect to an app that is already running with a debugging port on this computer. */
  async attach(owner: string, port: number): Promise<AppSessionInfo> {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      throw new AppControlError('port must be a whole number between 1024 and 65535.');
    }
    this.assertCapacity(owner);
    if ([...this.sessions.values()].some((entry) => entry.session.info.port === port)) {
      throw new AppControlError(`Port ${port} is already controlled by an app_control session.`);
    }
    const release = this.reserve(owner);
    try {
      if (!(await this.deps.ports.probeDebugEndpoint(port))) {
        throw new AppControlError(`Nothing answers with a debugging endpoint on 127.0.0.1:${port}.`);
      }
      const info: AppSessionInfo = {
        id: `app_${++this.counter}`,
        kind: 'attached',
        owner,
        port,
        command: `attached to 127.0.0.1:${port}`,
        startedAt: this.deps.clock.now(),
      };
      this.register(await this.connect(info));
      return info;
    } finally {
      release();
    }
  }

  private async connect(info: AppSessionInfo): Promise<AppSession> {
    const session = new AppSession(info, this.limits, () => this.deps.clock.now(), () => {
      void this.end(info.id, 'disconnected');
    });
    session.bind(await this.deps.connector.connect(info.port, session.events, { timeoutMs: CONNECT_TIMEOUT_MS }));
    return session;
  }

  private register(session: AppSession, process?: AppProcess, profileDir?: string): void {
    const timer = setTimeout(() => void this.end(session.info.id, 'timeout'), this.limits.maxRuntimeMs);
    // The cap must not keep a CLI process alive on its own.
    (timer as { unref?: () => void }).unref?.();
    this.sessions.set(session.info.id, { session, process, profileDir, timer });
    this.notify((listener) => listener.started(session.info));
  }

  private notify(call: (listener: AppSessionListener) => void): void {
    for (const listener of this.listeners) {
      try {
        call(listener);
      } catch {
        // An observer failure must never affect session lifetime.
      }
    }
  }

  /** Remove a session from the registry and release everything except the CDP connection. Idempotent. */
  private release(id: string, reason: AppSessionEndReason): ManagedSession | undefined {
    const entry = this.sessions.get(id);
    if (!entry) return undefined;
    this.sessions.delete(id);
    clearTimeout(entry.timer);
    entry.session.markClosed();
    entry.process?.kill();
    if (entry.profileDir) this.deps.profiles.remove(entry.profileDir);
    this.notify((listener) => listener.ended(entry.session.info, reason));
    return entry;
  }

  private async end(id: string, reason: AppSessionEndReason): Promise<void> {
    const entry = this.release(id, reason);
    await entry?.session.disconnect().catch(() => undefined);
  }

  /** Close one of the owner's apps (kills a launched app; only disconnects from an attached one). */
  async close(owner: string, appId?: string): Promise<void> {
    await this.end(this.get(owner, appId).info.id, 'closed');
  }

  /** Close every app of a chat (chat deleted, turn stopped). */
  async closeOwner(owner: string, reason: AppSessionEndReason = 'closed'): Promise<void> {
    await Promise.all(this.list(owner).map((info) => this.end(info.id, reason)));
  }

  async closeAll(reason: AppSessionEndReason = 'shutdown'): Promise<void> {
    await Promise.all([...this.sessions.keys()].map((id) => this.end(id, reason)));
  }

  /** Kill every app without awaiting anything; safe inside a process `exit` handler. */
  shutdownSync(): void {
    for (const id of [...this.sessions.keys()]) this.release(id, 'shutdown');
  }

  /**
   * Tie a chat's apps to the turn's cancellation signal, so Stop kills them even when no
   * app_control call is in flight. Each signal is bound once.
   */
  bindStopSignal(owner: string, signal: AbortSignal | undefined): void {
    if (!signal || this.stopSignals.has(signal)) return;
    this.stopSignals.add(signal);
    const stop = () => void this.closeOwner(owner, 'stopped');
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  }
}
