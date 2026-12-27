import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { assertPrivateCapability } from '@flexcrew/core/services/privacy/runtime.js';
import { chmodSync, existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import net, { type Server } from 'node:net';
import type { Duplex } from 'node:stream';
import path from 'node:path';
import {
  ChromeBridgeHelloSchema,
  ChromeBridgeResponseSchema,
  NativeMessageDecoder,
  encodeNativeMessage,
  getChromeBridgeSocketPath,
  getChromeBridgeTokenPath,
  type ChromeBridgeAction,
  type ChromeBridgeRequest,
} from '@flexcrew/core/services/browser/chromeBridgeProtocol.js';
import type { ChromeBridgeStatus, ChromeBridgeTab } from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserCommand, BrowserController } from '@flexcrew/core/types/datahubBrowser.js';
import {
  inspectInstalledNativeHosts,
  findChromeExtensionDir,
} from './chromeNativeHostInstaller.js';
import {
  ChromeBridgeCommands,
  type AssertUrlAllowed,
  type ChromeBridgeRequestParams,
  type ChromeBridgeRpcPort,
} from './chromeBridge/commandMapper.js';
import type { ChromeControlBridge, ChromeControlRequest } from './chromeBridge/chromeControl.js';
import { isTabsUpdateFrame, parseBridgeTabs, parseControlRequest } from './chromeBridge/tabsUpdate.js';

interface PendingRpc {
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
  /** Clears the timeout and abort listener; called exactly once when the RPC settles. */
  cleanup: () => void;
}

export interface ChromeBridgeServerOptions {
  /** Unauthenticated connections are destroyed when no valid hello arrives in time. */
  helloTimeoutMs?: number;
}

/** Long enough for a slow native host start, short enough that idle peers cannot pin sockets. */
const DEFAULT_HELLO_TIMEOUT_MS = 5_000;

/**
 * Local authenticated IPC bridge server between FlexCrew Desktop and the
 * FlexCrew Chrome Extension Native Messaging Host.
 *
 * Security:
 * - Listens on a user-private Unix socket (`0600`) or Windows named pipe.
 * - Requires a per-run random 32-byte hex auth token stored with `0600` permissions,
 *   presented in a `hello` frame within `helloTimeoutMs`; accepted with `hello_ok`.
 *
 * This class owns transport, authentication and request/response correlation.
 * Mapping agent `BrowserCommand`s onto bridge actions (and the policy around it)
 * lives in `ChromeBridgeCommands`.
 */
export class ChromeBridgeServer implements ChromeBridgeRpcPort, ChromeControlBridge {
  private server: Server | null = null;
  private client: Duplex | null = null;
  private token = '';
  private running = false;
  private connected = false;
  private extensionVersion?: string;
  private browserName?: string;
  private connectedAt?: number;
  private tabs: ChromeBridgeTab[] = [];
  private lastError?: string;
  /** Set when the agent used Chrome since the last cleanup, so idle turns send nothing. */
  private usedSinceCleanup = false;
  private readonly pending = new Map<string, PendingRpc>();
  private readonly observers = new Set<(status: ChromeBridgeStatus) => void>();
  private readonly connectedListeners = new Set<() => void>();
  private readonly controlListeners = new Set<(request: ChromeControlRequest) => void>();
  private readonly socketPath: string;
  private readonly tokenPath: string;
  private readonly helloTimeoutMs: number;
  private readonly commands = new ChromeBridgeCommands(this);

  constructor(
    socketPath = getChromeBridgeSocketPath(),
    tokenPath = getChromeBridgeTokenPath(),
    options: ChromeBridgeServerOptions = {}
  ) {
    this.socketPath = socketPath;
    this.tokenPath = tokenPath;
    this.helloTimeoutMs = options.helloTimeoutMs ?? DEFAULT_HELLO_TIMEOUT_MS;
  }

  subscribe(observer: (status: ChromeBridgeStatus) => void): () => void {
    this.observers.add(observer);
    return () => this.observers.delete(observer);
  }

  /** Called each time an extension has connected. */
  onConnected(listener: () => void): void {
    this.connectedListeners.add(listener);
  }

  /** Called when the user presses Take control or Give back control in the agent's Chrome tab. */
  onControlRequest(listener: (request: ChromeControlRequest) => void): void {
    this.controlListeners.add(listener);
  }

  /** Extensions before 0.1.2 do not know this action; the app's own bar still offers control. */
  showControl(owner: BrowserController): void {
    if (!this.connected) return;
    void this.request('set_control', { owner }, 5_000).catch(() => {});
  }

  private emit(): void {
    const snapshot = this.getStatus();
    for (const observer of this.observers) {
      try {
        observer(snapshot);
      } catch {
        // Ignore observer errors
      }
    }
  }

  getStatus(): ChromeBridgeStatus {
    const hostInfo = inspectInstalledNativeHosts();
    return {
      running: this.running,
      connected: this.connected,
      extensionVersion: this.extensionVersion,
      browserName: this.browserName,
      connectedAt: this.connectedAt,
      tabs: [...this.tabs],
      nativeHostInstalled: hostInfo.installed,
      installedBrowsers: hostInfo.browsers,
      extensionDir: findChromeExtensionDir(),
      socketPath: this.socketPath,
      lastError: this.lastError,
    };
  }

  /** Generate and persist the per-run random auth token with owner-only permissions. */
  initAuthToken(): string {
    const dir = path.dirname(this.tokenPath);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    // `mode` only applies on creation; tighten folders and files that already existed.
    chmodSync(dir, 0o700);
    this.token = randomBytes(32).toString('hex');
    writeFileSync(this.tokenPath, this.token, { encoding: 'utf8', mode: 0o600 });
    chmodSync(this.tokenPath, 0o600);
    return this.token;
  }

  start(): void {
    assertPrivateCapability('External browser automation');
    if (this.running) return;
    this.initAuthToken();

    if (process.platform !== 'win32' && existsSync(this.socketPath)) {
      try {
        unlinkSync(this.socketPath);
      } catch {
        // Ignore stale socket cleanup failure
      }
    }

    const server = net.createServer((socket) => this.attachConnection(socket));
    server.on('error', (err) => {
      this.lastError = err.message;
      this.running = false;
      this.emit();
    });

    server.listen(this.socketPath, () => {
      if (process.platform !== 'win32') {
        try {
          chmodSync(this.socketPath, 0o600);
        } catch {
          // Best-effort permission lock
        }
      }
      this.running = true;
      this.lastError = undefined;
      this.emit();
    });

    this.server = server;
  }

  stop(): void {
    this.rejectAllPending(new Error('Chrome bridge server stopped.'));
    if (this.client) {
      this.client.destroy();
      this.client = null;
    }
    if (this.server) {
      this.server.close();
      this.server = null;
    }
    if (process.platform !== 'win32' && existsSync(this.socketPath)) {
      try {
        unlinkSync(this.socketPath);
      } catch {
        // Ignore cleanup errors
      }
    }
    this.running = false;
    this.connected = false;
    this.tabs = [];
    this.emit();
  }

  private isValidToken(candidate: string): boolean {
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(this.token, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Attach an incoming authenticated transport stream (Unix socket, named pipe, or test Duplex). */
  attachConnection(socket: Duplex): void {
    const decoder = new NativeMessageDecoder();
    let authenticated = false;
    // A peer that never authenticates must not hold a connection open indefinitely.
    const helloTimer = setTimeout(() => {
      if (!authenticated) socket.destroy();
    }, this.helloTimeoutMs);

    socket.on('data', (chunk) => {
      let frames: unknown[];
      try {
        frames = decoder.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        socket.destroy();
        return;
      }

      for (const frame of frames) {
        if (!authenticated) {
          const hello = ChromeBridgeHelloSchema.safeParse(frame);
          if (!hello.success || !this.isValidToken(hello.data.token)) {
            socket.destroy();
            return;
          }
          authenticated = true;
          clearTimeout(helloTimer);
          // Tells the native host the token was accepted, so it can report "connected" to Chrome.
          socket.write(encodeNativeMessage({ type: 'hello_ok' }));
          if (this.client && this.client !== socket) {
            this.client.destroy();
          }
          this.client = socket;
          this.connected = true;
          this.extensionVersion = hello.data.extensionVersion;
          this.browserName = hello.data.browserName;
          this.connectedAt = Date.now();
          this.lastError = undefined;
          this.emit();
          for (const listener of this.connectedListeners) listener();
          void this.refreshTabs().catch(() => {});
          continue;
        }

        if (isTabsUpdateFrame(frame)) {
          const incoming = parseBridgeTabs(frame.tabs);
          if (incoming) {
            this.tabs = incoming;
            this.emit();
          }
          continue;
        }

        const controlRequest = parseControlRequest(frame);
        if (controlRequest) {
          for (const listener of this.controlListeners) listener(controlRequest);
          continue;
        }

        const response = ChromeBridgeResponseSchema.safeParse(frame);
        if (response.success) {
          const pending = this.pending.get(response.data.id);
          if (pending) {
            pending.cleanup();
            this.pending.delete(response.data.id);
            if (response.data.ok) {
              pending.resolve(response.data.data);
            } else {
              pending.reject(new Error(response.data.error || 'Chrome extension action failed.'));
            }
          }
        }
      }
    });

    socket.on('close', () => {
      clearTimeout(helloTimer);
      if (this.client === socket) {
        this.client = null;
        this.connected = false;
        this.tabs = [];
        this.rejectAllPending(new Error('Chrome extension disconnected.'));
        this.emit();
      }
    });

    socket.on('error', () => {
      // Handled by close
    });
  }

  private rejectAllPending(error: Error): void {
    for (const [id, entry] of this.pending) {
      entry.cleanup();
      entry.reject(error);
      this.pending.delete(id);
    }
  }

  /**
   * Send a typed RPC request to the connected Chrome extension. Rejects on the
   * extension's error reply, on timeout, on disconnect, or as soon as `signal`
   * aborts (the extension may still finish the action; its late reply is ignored).
   */
  request(
    action: ChromeBridgeAction,
    params: ChromeBridgeRequestParams = {},
    timeoutMs = 20_000,
    signal?: AbortSignal
  ): Promise<unknown> {
    assertPrivateCapability('External browser automation');
    if (signal?.aborted) return Promise.reject(new Error('Operation aborted'));
    if (!this.connected || !this.client || this.client.destroyed) {
      return Promise.reject(
        new Error(
          'Chrome Extension is not connected. Open Settings → Browser & network → Connected Chrome to install and connect the extension.'
        )
      );
    }

    const id = randomUUID();
    const payload: ChromeBridgeRequest = { id, action, ...params };

    return new Promise((resolve, reject) => {
      const settleWithError = (error: Error) => {
        if (!this.pending.delete(id)) return;
        cleanup();
        reject(error);
      };
      const onAbort = () => settleWithError(new Error('Operation aborted'));
      const timer = setTimeout(
        () => settleWithError(new Error(`Chrome extension timed out handling "${action}".`)),
        timeoutMs
      );
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      this.pending.set(id, { resolve, reject, cleanup });
      try {
        this.client!.write(encodeNativeMessage(payload));
      } catch (err) {
        settleWithError(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async refreshTabs(signal?: AbortSignal): Promise<ChromeBridgeTab[]> {
    const result = (await this.request('list_tabs', {}, 20_000, signal)) as
      | { tabs?: unknown }
      | undefined;
    const tabs = parseBridgeTabs(result?.tabs);
    if (tabs) {
      this.tabs = tabs;
      this.emit();
    }
    return [...this.tabs];
  }

  /**
   * Close the Chrome tabs the extension opened for the agent (never the user's own
   * tabs). Called when an agent turn completes. Best-effort: a disconnected or slow
   * extension never delays or fails the turn.
   */
  async closeAgentTabs(): Promise<void> {
    if (!this.usedSinceCleanup || !this.connected) return;
    this.usedSinceCleanup = false;
    await this.request('close_agent_tabs', {}, 5_000).catch(() => {});
  }

  /**
   * Execute a standard FlexCrew `BrowserCommand` via the connected Chrome extension.
   *
   * Agent actions only ever touch tabs in the FlexCrew tab group. `assertAllowed`
   * applies Site Permissions to the URL of the Chrome tab the action really runs
   * in (and to redirect targets after navigation); it throws to refuse. An aborted
   * `signal` rejects the in-flight bridge call immediately.
   */
  async executeCommand(
    command: BrowserCommand,
    assertAllowed: AssertUrlAllowed,
    signal?: AbortSignal
  ): Promise<unknown> {
    this.usedSinceCleanup = true;
    return this.commands.execute(command, assertAllowed, signal);
  }
}

export const chromeBridgeServer = new ChromeBridgeServer();
