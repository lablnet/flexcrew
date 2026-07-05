import type {
  AppControlLimits,
  AppElementTarget,
  AppLogEntry,
  AppLogKind,
  AppPageInfo,
  AppScreenshot,
  AppSessionInfo,
  AppSnapshot,
} from '../../types/appControl.js';
import type { CdpClient, CdpClientEvents } from './ports.js';
import { AppControlError } from './errors.js';
import { ElementRefs } from './elementRefs.js';
import { LogBuffer } from './logBuffer.js';
import { formatScriptResult, truncateText } from './pageContent.js';

/**
 * One controlled app: routes each action to the right page of its CDP client and applies what an
 * attached (not launched) app may do. Ref staleness lives in `ElementRefs`, logs in `LogBuffer`.
 */
export class AppSession {
  private client: CdpClient | null = null;
  private readonly refs = new ElementRefs();
  private readonly logBuffer: LogBuffer;
  private closed = false;

  /** Handed to the CDP adapter; routes its events back into this session. */
  readonly events: CdpClientEvents;

  constructor(
    readonly info: AppSessionInfo,
    private readonly limits: AppControlLimits,
    now: () => number,
    onDisconnected: () => void
  ) {
    this.logBuffer = new LogBuffer({ maxEntries: limits.maxLogEntries, maxEntryChars: limits.maxLogEntryChars }, now);
    this.events = {
      onNavigated: (pageId) => this.refs.noteNavigated(pageId),
      onLog: (entry) => this.logBuffer.add(entry),
      onDisconnected,
    };
  }

  /** Attach the connected client. Called once, right after the connection is made. */
  bind(client: CdpClient): void {
    this.client = client;
  }

  /** Mark the session finished; later actions fail with a clear message. */
  markClosed(): void {
    this.closed = true;
  }

  /** Drop the CDP connection (the app keeps running unless its process is killed separately). */
  async disconnect(): Promise<void> {
    const client = this.client;
    this.client = null;
    if (client) await client.close();
  }

  private live(): CdpClient {
    if (this.closed || !this.client) {
      throw new AppControlError(`App ${this.info.id} is no longer running. Launch it again.`);
    }
    return this.client;
  }

  async listPages(): Promise<AppPageInfo[]> {
    return this.live().listPages();
  }

  /** Resolve the page to act on: the requested one, or the app's only/first page. */
  private async resolvePage(requested?: string): Promise<string> {
    const pages = await this.listPages();
    if (!pages.length) throw new AppControlError('The app has no open window yet. Wait a moment and try again.');
    if (!requested) return pages[0].id;
    if (!pages.some((page) => page.id === requested)) {
      throw new AppControlError(
        `Unknown page_id "${requested}". Open pages: ${pages.map((page) => page.id).join(', ')}.`
      );
    }
    return requested;
  }

  /** Check an element target before it reaches the adapter: a ref must be current, a role must be given. */
  private checkedTarget(pageId: string, target: AppElementTarget): AppElementTarget {
    if ('ref' in target) this.refs.assertCurrent(pageId, target.ref);
    else if (!target.role.trim()) {
      throw new AppControlError('Give a "ref" from the latest snapshot, or a "role" (with optional "name").');
    }
    return target;
  }

  async snapshot(requestedPage?: string): Promise<AppSnapshot & { pageId: string }> {
    const pageId = await this.resolvePage(requestedPage);
    const snapshot = await this.live().snapshot(pageId, { timeoutMs: this.limits.actionTimeoutMs });
    this.refs.recordSnapshot(pageId, snapshot.refs);
    return {
      ...snapshot,
      pageId,
      tree: truncateText(snapshot.tree, this.limits.maxSnapshotChars),
      text: truncateText(snapshot.text, this.limits.maxPageTextChars),
    };
  }

  async screenshot(requestedPage: string | undefined, fullPage: boolean): Promise<AppScreenshot> {
    const pageId = await this.resolvePage(requestedPage);
    return this.live().screenshot(pageId, { fullPage, maxBytes: this.limits.maxScreenshotBytes });
  }

  async click(requestedPage: string | undefined, target: AppElementTarget, options: { double: boolean; timeoutMs?: number }): Promise<void> {
    const pageId = await this.resolvePage(requestedPage);
    await this.live().click(pageId, this.checkedTarget(pageId, target), {
      double: options.double,
      timeoutMs: options.timeoutMs ?? this.limits.actionTimeoutMs,
    });
  }

  async type(
    requestedPage: string | undefined,
    target: AppElementTarget | undefined,
    text: string,
    options: { clear: boolean; timeoutMs?: number }
  ): Promise<void> {
    const pageId = await this.resolvePage(requestedPage);
    await this.live().type(pageId, target && this.checkedTarget(pageId, target), text, {
      clear: options.clear,
      timeoutMs: options.timeoutMs ?? this.limits.actionTimeoutMs,
    });
  }

  async press(requestedPage: string | undefined, target: AppElementTarget | undefined, key: string, timeoutMs?: number): Promise<void> {
    const pageId = await this.resolvePage(requestedPage);
    await this.live().press(pageId, target && this.checkedTarget(pageId, target), key, {
      timeoutMs: timeoutMs ?? this.limits.actionTimeoutMs,
    });
  }

  async select(requestedPage: string | undefined, target: AppElementTarget, values: readonly string[], timeoutMs?: number): Promise<void> {
    const pageId = await this.resolvePage(requestedPage);
    await this.live().select(pageId, this.checkedTarget(pageId, target), values, {
      timeoutMs: timeoutMs ?? this.limits.actionTimeoutMs,
    });
  }

  /**
   * Run a script in a page. Only apps this tool launched qualify: an attached app is one the user
   * was already running (possibly their own browser), and scripts there could read their accounts.
   */
  async evaluate(requestedPage: string | undefined, expression: string): Promise<string> {
    if (this.info.kind !== 'launched') {
      throw new AppControlError('evaluate is only available for apps launched by app_control, not for attached apps.');
    }
    const pageId = await this.resolvePage(requestedPage);
    return formatScriptResult(await this.live().evaluate(pageId, expression), this.limits.maxEvaluateResultChars);
  }

  async waitFor(requestedPage: string | undefined, condition: { text?: string; selector?: string }, timeoutMs?: number): Promise<void> {
    if (!condition.text && !condition.selector) throw new AppControlError('wait_for needs "text" or "selector".');
    const pageId = await this.resolvePage(requestedPage);
    await this.live().waitFor(pageId, condition, { timeoutMs: timeoutMs ?? this.limits.actionTimeoutMs });
  }

  /** Buffered console or network entries, newest last. Reading does not need a live connection. */
  logs(kind: AppLogKind, limit?: number): AppLogEntry[] {
    return this.logBuffer.recent(kind, limit);
  }

  clearLogs(kind: AppLogKind): void {
    this.logBuffer.clear(kind);
  }
}
