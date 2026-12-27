import { recordBrowserStep,drainBrowserRecording } from './browserRecording.js';
import { applyBuilderAction,prepareBuilderTemplate } from './browserBuilderActions.js';
import { BrowserTabs,emptyBrowserState } from './browserTabs.js';
import { resolveBrowserAddress } from '@flexcrew/core/services/datahub/browserLinks.js';
import { BrowserTabActionSchema } from '@flexcrew/core/types/datahubBrowser.js';
import { BrowserTemplateBuilder } from './browserTemplateBuilder.js';
import { queueBrowserOperation } from './browserQueue.js';
import { assertExtractionRows } from '@flexcrew/core/services/datahub/templateValidation.js';
import { BrowserHandoff } from './browserHandoff.js';
import {
DataHubOperationError,
runFailureStatus,
} from '@flexcrew/core/services/datahub/operationErrors.js';
import { configureDataHubProxy,readDataHubProxyConfig } from './browserProxy.js';
import { executeBrowserInput } from './browserInput.js';
import { BrowserCommandSchema } from '@flexcrew/core/types/datahubBrowser.js';
import { registerBrowserSessionEvents } from './datahubBrowserEvents.js';
import { navigateToDocument } from './browserNavigation.js';
import { BrowserWindow,WebContentsView } from 'electron';
import { randomUUID } from 'node:crypto';
import {
executeNativeTemplates,
validateBrowserUrl,
} from '@flexcrew/core/services/datahub/nativeTemplateExecutor.js';
import {
BrowserBounds,
BrowserCommand,
BrowserControl,
BrowserDeviceMode,
BrowserDevicePresetDimensions,
DataHubBrowserBridge,
DataHubBrowserState,
} from '@flexcrew/core/types/datahubBrowser.js';
import type { TabTemplate } from '@flexcrew/core/types/datahub.js';
import { runBrowserDom } from './datahubDocument.js';
import { createBrowserPage } from './datahubPage.js';
import { captureBrowserInput } from './datahubScreenshot.js';
import type { BrowserSession } from './datahubBrowserSession.js';
import type { BrowserProfile } from '@flexcrew/core/types/browserProfiles.js';
import { browserProfileManager } from './browserProfileManager.js';
import { chromeBridgeServer } from './chromeBridgeServer.js';
import { withBrowserEngine } from './browserEngine.js';
import { BackgroundParking } from './backgroundParking.js';
import { browserUrlAllowed } from '@flexcrew/core/services/privacy/policy.js';
import { privacyConfiguration } from '@flexcrew/core/services/privacy/runtime.js';

/** Owns browser lifetime; extraction never creates or closes a second browser. */
export class DataHubBrowserService implements DataHubBrowserBridge {
  private readonly observers = new Set<(state: DataHubBrowserState) => void>();
  /** Observe browser state without granting a page access to the application IPC bridge. */
  subscribe(observer: (state: DataHubBrowserState) => void): () => void {
    this.observers.add(observer);
    return () => this.observers.delete(observer);
  }

  /**
   * With `parking`, a chat's page keeps working when the browser pane is not showing it: the page
   * is held out of view instead of being paused, and showing the pane brings the same page back.
   * Without it (scheduled-run monitors), hiding a page pauses it as before.
   */
  constructor(private readonly options: { parking?: BackgroundParking } = {}) {}

  /** Whether a chat's page exists and is being held out of view (not in the pane or a popout). */
  isBackground(name: string): boolean {
    const entry = this.entries.get(name);
    return !!entry && this.isParked(entry);
  }

  private isParked(entry: BrowserSession): boolean {
    return this.options.parking?.holds(entry.view) === true;
  }

  private readonly tabs = new BrowserTabs();
  private entries = new Map<string, BrowserSession>();
  private active: string | null = null;
  private closed = new Set<string>();
  private window: BrowserWindow | null = null;
  private bounds: BrowserBounds | null = null;
  /** Docked page temporarily hidden under an app menu or resize drag (see setOccluded). */
  private occluded = false;
  /**
   * Profile chosen for one chat from the browser pane. Chats without an entry use
   * the default profile from Settings. Kept in memory only: a restarted app reopens
   * every chat on the default profile.
   */
  private readonly profileOverrides = new Map<string, string>();

  /** The profile a chat's browser uses (its own choice, else the Settings default). */
  private profileFor(name: string): BrowserProfile {
    const override = this.profileOverrides.get(name);
    return (
      (override ? browserProfileManager.store.getProfile(override) : undefined) ??
      browserProfileManager.store.getActiveProfile()
    );
  }

  /** Attach browser views to one application window and dispose them when it closes. */
  attachWindow(window: BrowserWindow): void {
    this.window = window;
    window.on('closed', () => {
      this.dispose();
      this.window = null;
    });
  }

  /** Read a detached state snapshot, including current URL, history, and bounded recording steps. */
  state(name: string): DataHubBrowserState {
    const backendMode = browserProfileManager.store.getBackendMode();
    const entry = this.entries.get(name);
    if (!entry) {
      const profile = this.profileFor(name);
      return {
        ...emptyBrowserState(name),
        profileId: profile.id,
        profileName: profile.name,
        backendMode,
      };
    }
    const wc = entry.view.webContents;
    entry.state.url = wc.getURL() === 'about:blank' ? '' : wc.getURL();
    entry.state.title = wc.getTitle();
    entry.state.loading = wc.isLoading();
    entry.state.canGoBack = wc.navigationHistory.canGoBack();
    entry.state.canGoForward = wc.navigationHistory.canGoForward();
    entry.state.recordedTemplates = entry.steps.length
      ? [{ tab: 'main', initSteps: [...entry.steps], perPageSteps: [] }]
      : [];
    entry.state.device = entry.emulatedDevice || 'desktop';
    entry.state.emulatedWidth = entry.emulatedWidth;
    entry.state.emulatedHeight = entry.emulatedHeight;
    entry.state.poppedOut = !!entry.detachedWindow && !entry.detachedWindow.isDestroyed();
    const permission = entry.state.url
      ? browserProfileManager.store.evaluatePermission(entry.state.url).policy
      : 'allow';
    return {
      ...entry.state,
      protocolVersion: 2,
      activeTabId: entry.tabId,
      tabs: this.tabs.metadata(name),
      profileId: entry.profileId,
      profileName: entry.profileName,
      backendMode,
      sitePermission: permission,
    };
  }

  /** Send the current chat browser state only to the trusted application window. */
  private publish(name: string): void {
    const state = this.state(name);
    if (this.window && !this.window.isDestroyed())
      this.window.webContents.send('datahub:browser-state', state);
    for (const observer of this.observers) {
      try {
        observer(state);
      } catch {}
    }
  }

  /** Create a sandboxed, per-chat browser and register its lifecycle/manual-takeover events. */
  private create(name: string): BrowserSession {
    if (this.closed.has(name))
      throw new Error('The browser was closed. Reopen a URL in the pane to enable agent control.');
    if (!this.window || this.window.isDestroyed())
      throw new Error('Desktop window is unavailable.');
    const proxy = readDataHubProxyConfig();
    // Retain a bounded number of isolated chat browser sessions.
    if (this.entries.size >= 4 && !this.entries.has(name)) {
      const oldest = [...this.entries.keys()].find((key) => key !== this.active);
      if (oldest) this.close(oldest);
    }
    const { partition, profile } = browserProfileManager.partitionForSession(
      name,
      this.profileOverrides.get(name)
    );
    const view = new WebContentsView({
      webPreferences: {
        partition,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        navigateOnDragDrop: false,
        safeDialogs: true,
      },
    });
    const state = emptyBrowserState(name);
    const consoleLogs: Array<{ level: string; text: string; timestamp: number }> = [];
    view.webContents.on('console-message', (_event, level, message) => {
      const levels = ['debug', 'log', 'warn', 'error'];
      consoleLogs.push({
        level: levels[level] ?? 'log',
        text: String(message).slice(0, 1000),
        timestamp: Date.now(),
      });
      if (consoleLogs.length > 100) consoleLogs.shift();
    });
    const entry: BrowserSession = {
      tabId: randomUUID(),
      profileId: profile.id,
      profileName: profile.name,
      consoleLogs,
      view,
      networkReady: configureDataHubProxy(view.webContents, proxy, (error) => {
        entry.proxyError = error;
        this.failure(name, error);
      }),
      state: { ...state, open: true },
      steps: [],
      epoch: 0,
      interactionEpoch: 0,
      queue: Promise.resolve(),
      polling: false,
      driving: false,
      running: false,
    };
    // Surface setup failures without leaving an unhandled rejected promise before the first request.
    void entry.networkReady.catch((error: unknown) => this.failure(name, error));
    entry.handoff = new BrowserHandoff(entry, () => this.publish(name));
    entry.builder = new BrowserTemplateBuilder(entry, () => this.publish(name));
    this.entries.set(name, entry);
    this.tabs.add(name, entry);
    if (this.bounds && this.active === name) this.setBounds(name, this.bounds);
    // A page created while the pane is not showing this chat starts out of view.
    else this.options.parking?.park(view, name);
    registerBrowserSessionEvents(entry, {
      isActive: () => (this.active === name || this.isParked(entry)) && this.entries.get(name) === entry,
      pick: (x, y) => entry.builder!.pick(x, y),
      stopPicking: () => entry.builder!.stop(),
      navigated: () => entry.builder!.navigated(),
      pause: (reason) => {
        if (this.entries.get(name) === entry) this.pause(name, reason);
      },
      load: (url) =>
        this.entries.get(name) === entry
          ? this.load(entry, url)
          : Promise.reject(new Error('Select this tab before navigating.')),
      failure: (error) => {
        if (this.entries.get(name) === entry) this.failure(name, error);
      },
      drain: () => this.drain(entry),
      publish: () => this.publish(name),
      record: (step) => recordBrowserStep(entry, step),
    });
    return entry;
  }

  /** Publish an operation error without presenting a deliberate pause as a network failure. */
  private failure(name: string, error: unknown): void {
    const entry = this.entries.get(name);
    if (entry) {
      entry.state.error =
        entry.state.paused && !(error instanceof DataHubOperationError)
          ? 'Browser control paused. Click Resume to continue; the page remains open.'
          : error instanceof Error
            ? error.message
            : String(error);
      this.publish(name);
    }
  }

  private drain(entry: BrowserSession): Promise<void> {
    const name = entry.state.sessionName;
    return drainBrowserRecording(entry, () => {
      if (this.entries.get(name) === entry) this.pause(name);
    }, () => this.publish(name));
  }

  /** Attach/resize the active view and resume only pauses caused by hiding the pane. */
  setBounds(name: string, bounds: BrowserBounds | null): DataHubBrowserState {
    if (!bounds) {
      if (this.active === name) this.hide();
      return this.state(name);
    }
    // Renderer measurements can arrive after window teardown; they must not revive a session.
    if (!this.window || this.window.isDestroyed()) return this.state(name);
    if (this.active !== name) {
      this.hide();
      // A new chat's page starts visible; occlusion belonged to the previous one.
      this.occluded = false;
    }
    this.active = name;
    this.bounds = bounds;
    const entry = this.entries.get(name);
    if (entry) {
      if (entry.detachedWindow && !entry.detachedWindow.isDestroyed()) {
        // If window is detached / popped out, bounds apply inside the detached window
        return this.state(name);
      }
      const [width, height] = this.window.getContentSize();
      const x = Math.max(0, Math.min(width, Math.round(bounds.x)));
      const y = Math.max(0, Math.min(height, Math.round(bounds.y)));
      entry.view.setBounds({
        x,
        y,
        width: Math.max(0, Math.min(width - x, Math.round(bounds.width))),
        height: Math.max(0, Math.min(height - y, Math.round(bounds.height))),
      });
      const wasParked = this.isParked(entry);
      // The pane shows the same page the agent has been using out of view.
      this.options.parking?.release(entry.view);
      if (!this.window.contentView.children.includes(entry.view))
        this.window.contentView.addChildView(entry.view);
      entry.view.setVisible(!this.occluded);
      if (wasParked) this.publish(name);
      if (entry.state.paused && entry.state.pauseReason === 'hidden') {
        entry.epoch++;
        entry.state.paused = false;
        entry.state.pauseReason = undefined;
        entry.state.error = undefined;
        this.publish(name);
      }
    }
    return this.state(name);
  }

  /**
   * Temporarily hide (or show again) the docked page of the active chat without
   * detaching it, so app menus and resize drags can draw over it. Unlike hiding
   * the pane, this keeps the chat active, does not pause the agent and does not
   * resize the page.
   */
  setOccluded(name: string, occluded: boolean): void {
    if (this.active !== name) return;
    this.occluded = occluded;
    const entry = this.entries.get(name);
    if (!entry || (entry.detachedWindow && !entry.detachedWindow.isDestroyed())) return;
    if (!entry.view.webContents.isDestroyed()) entry.view.setVisible(!occluded);
  }

  /** Pop out the active browser session into an independent detached window. */
  popout(name: string): DataHubBrowserState {
    const entry = this.entries.get(name);
    if (!entry) throw new Error('Open a browser tab first.');
    if (entry.detachedWindow && !entry.detachedWindow.isDestroyed()) {
      entry.detachedWindow.focus();
      return this.state(name);
    }

    this.options.parking?.release(entry.view);
    // Remove view from main parent window
    if (this.window?.contentView.children.includes(entry.view)) {
      this.window.contentView.removeChildView(entry.view);
    }

    const initialWidth = entry.emulatedWidth || 1024;
    const initialHeight = entry.emulatedHeight || 768;

    const win = new BrowserWindow({
      width: Math.min(1600, Math.max(400, initialWidth + 20)),
      height: Math.min(1200, Math.max(400, initialHeight + 60)),
      title: `${entry.view.webContents.getTitle() || 'Browser'} — FlexCrew Popout`,
      backgroundColor: '#0f0f12',
      webPreferences: {
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
        webviewTag: false,
      },
    });

    win.contentView.addChildView(entry.view);
    const syncPopoutBounds = () => {
      if (win.isDestroyed()) return;
      const [w, h] = win.getContentSize();
      entry.view.setBounds({ x: 0, y: 0, width: w, height: h });
    };
    syncPopoutBounds();
    win.on('resize', syncPopoutBounds);

    win.on('closed', () => {
      entry.detachedWindow = null;
      // Re-dock view back into main window if main window exists and bounds exist
      if (this.window && !this.window.isDestroyed() && this.bounds && this.active === name) {
        this.setBounds(name, this.bounds);
      }
      this.publish(name);
    });

    entry.detachedWindow = win;
    entry.view.setVisible(true);
    win.show();
    this.publish(name);
    return this.state(name);
  }

  /** Re-dock the browser view back into the main application window. */
  dock(name: string): DataHubBrowserState {
    const entry = this.entries.get(name);
    if (!entry) return this.state(name);
    if (entry.detachedWindow && !entry.detachedWindow.isDestroyed()) {
      const win = entry.detachedWindow;
      entry.detachedWindow = null;
      if (win.contentView.children.includes(entry.view)) {
        win.contentView.removeChildView(entry.view);
      }
      win.close();
    }
    if (this.bounds && this.active === name) {
      this.setBounds(name, this.bounds);
    }
    this.publish(name);
    return this.state(name);
  }

  /** Emulate a device preset or custom viewport dimensions with optional touch / User-Agent. */
  setDevice(
    name: string,
    device: BrowserDeviceMode,
    customWidth?: number,
    customHeight?: number
  ): DataHubBrowserState {
    const entry = this.entries.get(name);
    if (!entry) throw new Error('Open a browser tab first.');
    const preset = BrowserDevicePresetDimensions[device] || BrowserDevicePresetDimensions.desktop;
    const width = customWidth || preset.width;
    const height = customHeight || preset.height;

    entry.emulatedDevice = device;
    entry.emulatedWidth = width;
    entry.emulatedHeight = height;

    const wc = entry.view.webContents;
    try {
      if (device === 'desktop' && !customWidth && !customHeight) {
        wc.disableDeviceEmulation();
        wc.setUserAgent('');
      } else {
        wc.enableDeviceEmulation({
          screenPosition: preset.isMobile ? 'mobile' : 'desktop',
          screenSize: { width, height },
          viewSize: { width, height },
          viewPosition: { x: 0, y: 0 },
          deviceScaleFactor: preset.isMobile ? 2 : 1,
          scale: 1,
        });
        if (preset.userAgent) {
          wc.setUserAgent(preset.userAgent);
        } else {
          wc.setUserAgent('');
        }
      }
    } catch {
      // In tests or headless environments where emulation might not be supported
    }

    if (entry.detachedWindow && !entry.detachedWindow.isDestroyed()) {
      entry.detachedWindow.setContentSize(width, height);
    }
    this.publish(name);
    return this.state(name);
  }

  /** Detach the visible view while retaining its page and any explicit manual pause. */
  hide(): void {
    if (!this.active) return;
    const name = this.active;
    const entry = this.entries.get(name);
    this.active = null;
    if (entry) {
      void entry.builder?.stop();
      const detached = !!entry.detachedWindow && !entry.detachedWindow.isDestroyed();
      if (this.options.parking && !detached) {
        // Out of view, not stopped: the agent can keep using the page, and the pane shows it again later.
        this.window?.contentView.removeChildView(entry.view);
        this.options.parking.park(entry.view, name);
        this.publish(name);
      } else {
        if (!entry.state.paused || entry.state.handoff) this.pause(name, 'hidden');
        entry.view.setVisible(false);
        this.window?.contentView.removeChildView(entry.view);
      }
    }
  }

  /** Invalidate pending/running actions and stop navigation on manual takeover or interruption. */
  pause(name: string, reason: DataHubBrowserState['pauseReason'] = 'manual'): void {
    const entry = this.entries.get(name);
    if (!entry) return;
    // Human input is expected during a login handoff; retain the waiting workflow.
    if (entry.state.handoff && reason === 'manual') return;
    if (entry.running) entry.run?.cancel();
    if (reason !== 'manual') void entry.builder?.stop();
    entry.epoch++;
    entry.capture = undefined;
    if (reason !== 'hidden') entry.interactionEpoch++;
    entry.state.paused = true;
    entry.state.pauseReason = reason;
    if (entry.state.execution?.status === 'running')
      entry.state.execution = {
        status: 'failed',
        message:
          'Extraction stopped because browser control was paused. Click Resume, then retry extraction.',
      };
    if (entry.running && !entry.view.webContents.isDestroyed()) entry.view.webContents.stop();
    this.publish(name);
  }

  /** Dispose one native tab, including timers, pending operations, and its isolated-world selection. */
  private destroyTab(name: string, entry: BrowserSession): void {
    entry.run?.cancel();
    entry.epoch++;
    void entry.builder?.stop();
    clearInterval(entry.timer);
    if (entry.detachedWindow && !entry.detachedWindow.isDestroyed()) {
      entry.detachedWindow.removeAllListeners();
      entry.detachedWindow.close();
    }
    entry.detachedWindow = null;
    this.options.parking?.release(entry.view);
    if (this.window?.contentView.children.includes(entry.view))
      this.window.contentView.removeChildView(entry.view);
    this.tabs.remove(name, entry.tabId);
    if (!entry.view.webContents.isDestroyed()) entry.view.webContents.close();
  }

  /** Close every retained tab in a chat and require explicit reopening before agent control. */
  close(name: string): void {
    if (!this.entries.has(name)) return;
    this.pause(name, 'closed');
    const entries = this.tabs.list(name);
    this.entries.delete(name);
    for (const entry of entries) this.destroyTab(name, entry);
    this.closed.add(name);
    this.publish(name);
  }

  /** Open, select, or close a native tab without transferring an in-flight operation to another page. */
  async tabAction(name: string, input: unknown): Promise<DataHubBrowserState> {
    if (this.active !== name) throw new Error('Show the DataHub browser before changing tabs.');
    const action = BrowserTabActionSchema.parse(input);
    const current = this.entries.get(name);
    if (current?.running || current?.state.handoff)
      throw new Error('Finish or cancel the current run or sign-in before changing tabs.');
    const previousBounds = this.bounds;
    if (action.action === 'new') {
      if (this.tabs.list(name).length >= 6)
        throw new Error('You can open up to 6 tabs per DataHub chat. Close a tab first.');
      const url = action.url
        ? resolveBrowserAddress(action.url, current?.view.webContents.getURL())
        : undefined;
      this.hide();
      this.active = name;
      this.closed.delete(name);
      const entry = this.create(name);
      if (previousBounds) this.setBounds(name, previousBounds);
      await entry.networkReady;
      if (this.entries.get(name) !== entry || this.active !== name)
        throw new Error('The browser tab changed while it was opening. Select it and try again.');
      if (url) await this.open(name, url);
      else await entry.view.webContents.loadURL('about:blank');
    } else {
      const target = this.tabs.get(name, action.tabId);
      if (!target) throw new Error('This browser tab was already closed.');
      if (action.action === 'select' && target === current) return this.state(name);
      if (target === current || action.action === 'select') {
        this.hide();
        this.active = name;
        const next =
          action.action === 'select'
            ? target
            : this.tabs.list(name).find((entry) => entry !== target);
        if (next) this.entries.set(name, next);
        else {
          this.entries.delete(name);
          this.closed.add(name);
        }
        if (action.action === 'close') this.destroyTab(name, target);
        if (previousBounds) this.setBounds(name, previousBounds);
      } else this.destroyTab(name, target);
    }
    this.publish(name);
    return this.state(name);
  }

  /** Release all browser views and polling timers owned by this service. */
  dispose(): void {
    try {
      for (const name of [...this.entries.keys()]) this.close(name);
    } finally {
      this.active = null;
      // The holding window must go even if a page failed to close, or it would keep the app alive.
      this.options.parking?.dispose();
    }
  }

  /** Navigate from the address bar after canceling queued automation and entering manual control. */
  async open(name: string, url: string): Promise<DataHubBrowserState> {
    url = resolveBrowserAddress(url, this.entries.get(name)?.view.webContents.getURL());
    if (this.active !== name) throw new Error('Open the DataHub browser pane first.');
    this.closed.delete(name);
    const entry = this.entries.get(name) || this.create(name);
    await entry.builder?.stop();
    this.pause(name);
    if (!entry.state.handoff) await entry.queue.catch(() => {});
    await this.load(entry, url);
    return this.state(name);
  }

  /** Apply an explicit browser UI action; Resume acknowledges user handoff to automation. */
  async control(name: string, action: BrowserControl): Promise<DataHubBrowserState> {
    if (action === 'close') {
      this.close(name);
      return this.state(name);
    }
    let entry = this.entries.get(name);
    if (!entry && action === 'resume' && this.active === name) {
      // An explicit user Run may reopen a closed/blank browser; navigation stays inside the supervised run.
      this.closed.delete(name);
      entry = this.create(name);
    }
    if (!entry) throw new Error('Open a page first.');
    if (action === 'cancel-run') {
      entry.run?.cancel();
      this.publish(name);
      return this.state(name);
    }
    if (action === 'resume' && entry.state.handoff) {
      if (this.active !== name) throw new Error('Show the browser before continuing sign-in.');
      await entry.handoff!.complete();
      this.publish(name);
      return this.state(name);
    }
    await entry.networkReady;
    if (action === 'resume') {
      await entry.builder?.stop();
      await entry.queue.catch(() => {});
      await this.drain(entry);
      entry.epoch++;
      entry.state.paused = false;
      entry.state.pauseReason = undefined;
      entry.state.error = undefined;
      if (entry.view.webContents.getURL())
        await runBrowserDom(entry.view.webContents, 'snapshot', { id: randomUUID() });
    } else if (action === 'record') {
      await this.drain(entry);
      entry.steps = [];
      entry.state.recording = true;
      if (entry.state.url) recordBrowserStep(entry, { action: 'navigate', value: entry.state.url });
      await runBrowserDom(entry.view.webContents, 'record', { enabled: true });
    } else if (action === 'stop-recording') {
      await this.drain(entry);
      entry.state.recording = false;
      await runBrowserDom(entry.view.webContents, 'record', { enabled: false });
    } else if (action === 'popout') {
      return this.popout(name);
    } else if (action === 'dock') {
      return this.dock(name);
    } else {
      this.pause(name);
      entry.view.webContents.stop();
      await entry.queue.catch(() => {});
      const wc = entry.view.webContents;
      if (action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
      if (action === 'forward' && wc.navigationHistory.canGoForward())
        wc.navigationHistory.goForward();
      if (action === 'reload') wc.reload();
    }
    this.publish(name);
    return this.state(name);
  }

  /** Apply a human-authored builder operation only to the active visible browser. */
  async builderAction(name: string, input: unknown) {
    if (this.active !== name) throw new Error('Show the DataHub browser before selecting fields.');
    const entry = this.entries.get(name);
    if (!entry) throw new Error('Open a page before building a template.');
    await applyBuilderAction(entry, input, {
      pause: () => this.pause(name),
      resume: () => this.control(name, 'resume'),
      navigate: url => this.command(name, { action: 'navigate', url }),
    });
    return this.state(name);
  }

  /** Validate the requested draft and leave the browser ready for explicit preview/save execution. */
  async builderTemplate(name: string, input: unknown) {
    if (this.active !== name)
      throw new Error('Show the DataHub browser before validating the draft.');
    const entry = this.entries.get(name);
    if (!entry || entry.running || entry.state.handoff)
      throw new Error('Finish the current operation before validating a builder draft.');
    return prepareBuilderTemplate(entry, input, () => this.control(name, 'resume'));
  }

  /** Navigate until DOM readiness and reinstall recording hooks without waiting for every resource. */
  private async load(
    entry: BrowserSession,
    url: string,
    check: () => void = () => {}
  ): Promise<void> {
    await entry.networkReady;
    check();
    entry.proxyError = undefined;
    entry.state.error = undefined;
    /** Reject proxy authentication error pages instead of treating their DOM as the destination. */
    const guard = () => {
      check();
      if (entry.proxyError) throw entry.proxyError;
    };
    await navigateToDocument(entry.view.webContents, validateBrowserUrl(url), guard);
    guard();
    const landedUrl = entry.view.webContents.getURL();
    if (landedUrl && landedUrl !== 'about:blank') {
      browserProfileManager.recordVisitIfPersistent(
        entry.profileId,
        landedUrl,
        entry.view.webContents.getTitle()
      );
    }
    await runBrowserDom(entry.view.webContents, 'record', { enabled: entry.state.recording });
    this.publish(entry.state.sessionName);
  }

  /** Serialize one chat operation and reject stale ownership, manual takeover, or aborted turns. */
  private async enqueue<T>(
    name: string,
    signal: AbortSignal | undefined,
    operation: (entry: BrowserSession, check: () => void) => Promise<T>,
    background = false
  ): Promise<T> {
    const parking = background ? this.options.parking : undefined;
    if (this.active !== name && !parking) {
      // If the browser was just requested or mounted, wait up to 2 seconds for layout bounds to sync
      const start = Date.now();
      while (this.active !== name && Date.now() - start < 2000) {
        if (signal?.aborted) throw new Error('Operation aborted');
        await new Promise((r) => setTimeout(r, 100));
      }
      if (this.active !== name) {
        throw new Error('The DataHub browser must be visible before agent control.');
      }
    }
    const entry = this.entries.get(name) || this.create(name);
    const detached = !!entry.detachedWindow && !entry.detachedWindow.isDestroyed();
    if (parking && this.active !== name && !detached && !this.isParked(entry)) parking.park(entry.view, name);
    // A parked page is only painted while its window is exposed, so each command runs inside that window.
    const run: typeof operation = (current, check) =>
      parking && this.isParked(current) ? parking.run(() => operation(current, check)) : operation(current, check);
    return queueBrowserOperation(entry, signal, run, {
      isCurrent: () => this.entries.get(name) === entry,
      isActive: () => this.active === name || this.isParked(entry),
      drain: () => this.drain(entry),
      pause: (reason) => this.pause(name, reason),
      publish: () => this.publish(name),
      failure: (error) => this.failure(name, error),
    });
  }

  /** Build the template-page port for the currently serialized browser operation. */
  private page(entry: BrowserSession, check: () => void) {
    return createBrowserPage(entry, check, {
      drain: () => this.drain(entry),
      handoff: () => entry.handoff!.inspect(),
      load: (url, guard) => this.load(entry, url, guard),
      record: (step) => recordBrowserStep(entry, step),
      publish: () => this.publish(entry.state.sessionName),
    });
  }

  /** Broadcast updated browser metadata (e.g. after switching profile or backend in Settings). */
  publishActiveState(): void {
    if (this.active) this.publish(this.active);
  }

  /**
   * Switch the profile used by one chat's browser. Other chats and the Settings
   * default are unchanged. An open browser is closed and the same page reopened on
   * the new profile's partition; a failed reopen is reported to the caller.
   */
  async switchProfile(name: string, profileId: string): Promise<DataHubBrowserState> {
    const profile = browserProfileManager.store.getProfile(profileId);
    if (!profile) throw new Error(`Browser profile not found: ${profileId}`);
    const existing = this.entries.get(name);
    if (existing?.running || existing?.state.handoff)
      throw new Error('Finish or cancel the current run or sign-in before switching profiles.');
    this.profileOverrides.set(name, profileId);
    if (existing && existing.profileId !== profileId) {
      const currentUrl = existing.view.webContents.getURL();
      this.close(name);
      this.closed.delete(name);
      if (currentUrl && currentUrl !== 'about:blank') return this.open(name, currentUrl);
    }
    this.publish(name);
    return this.state(name);
  }

  /** Close every chat browser using a profile and forget chats that chose it (before deleting it). */
  closeProfileSessions(profileId: string): void {
    for (const [name, entry] of [...this.entries]) {
      if (entry.profileId === profileId) this.close(name);
    }
    for (const [name, chosen] of [...this.profileOverrides]) {
      if (chosen === profileId) this.profileOverrides.delete(name);
    }
  }

  /**
   * Apply Site Permissions to a URL the agent is about to act on. Throws on
   * `block`; on `ask`, pauses the chat's browser and throws.
   */
  private assertAgentMayAct(name: string, url: string): void {
    if (!url) return;
    if (!browserUrlAllowed(privacyConfiguration(), url)) throw new Error('Private mode blocked this website. Change the allowed websites in Settings → Privacy.');
    const evalResult = browserProfileManager.store.evaluatePermission(url);
    if (evalResult.policy === 'block') {
      throw new Error(
        `Agent browser access to "${evalResult.matchedPattern ?? url}" is blocked by your Site Permissions (Settings → Browser & network).`
      );
    }
    if (evalResult.policy === 'ask') {
      this.pause(name, 'manual');
      throw new Error(
        `Site "${evalResult.matchedPattern ?? url}" requires explicit approval before agent actions. Change its policy to Allow in Settings → Browser & network or handle it manually.`
      );
    }
  }

  /** Execute one supported discovery action and return a fresh DOM snapshot or screenshot. */
  async command(name: string, command: BrowserCommand, signal?: AbortSignal): Promise<unknown> {
    command = BrowserCommandSchema.parse(command);

    if (browserProfileManager.store.getBackendMode() === 'chrome-extension') {
      // The bridge checks the URL of the Chrome tab each action actually runs in.
      // Forwarding the turn's signal lets Stop reject an in-flight bridge call at once.
      return withBrowserEngine(await chromeBridgeServer.executeCommand(
        command,
        (url) => this.assertAgentMayAct(name, url),
        signal
      ), 'chrome');
    }

    return withBrowserEngine(await this.runCommand(name, command, signal, false), 'built-in');
  }

  /** True while the browser pane is showing this chat's page. */
  isShowing(name: string): boolean {
    return this.active === name;
  }

  /**
   * Run a command on the chat's page without needing the browser pane: if the pane is not showing
   * this chat, the page is used out of view. Always the in-app browser, never the user's Chrome.
   */
  async backgroundCommand(name: string, command: BrowserCommand, signal?: AbortSignal): Promise<unknown> {
    command = BrowserCommandSchema.parse(command);
    // An approved agent `open` may bring back a browser the user closed earlier.
    if (command.action === 'navigate') this.closed.delete(name);
    return withBrowserEngine(await this.runCommand(name, command, signal, true), 'built-in');
  }

  private async runCommand(
    name: string,
    command: BrowserCommand,
    signal: AbortSignal | undefined,
    background: boolean
  ): Promise<unknown> {
    this.assertAgentMayAct(
      name,
      command.action === 'navigate' && command.url
        ? command.url
        : this.entries.get(name)?.view.webContents.getURL() || ''
    );

    return this.enqueue(name, signal, async (entry, check) => {
      if (command.action === 'console_logs') {
        return { entries: [...entry.consoleLogs] };
      }
      if (command.action === 'list_tabs') {
        return { tabs: this.tabs.metadata(name) };
      }
      if (command.action === 'network_requests') {
        return {
          entries: [],
          note: 'Detailed network inspection is available when using the Connected Chrome backend.',
        };
      }
      if (command.action === 'screenshot') {
        return captureBrowserInput(entry, check, this.page(entry, check).wait);
      }
      const page = this.page(entry, check);
      if (entry.view.webContents.getURL() && command.action !== 'navigate')
        await entry.handoff!.inspect();
      const locator = command.ref
        ? { ref: command.ref, snapshot_id: command.snapshot_id }
        : { type: 'css', value: command.selector };
      if (!command.action.startsWith('mouse_') && command.action !== 'snapshot')
        entry.capture = undefined;
      switch (command.action) {
        case 'mouse_move':
        case 'mouse_click':
        case 'mouse_drag':
        case 'mouse_scroll':
        case 'press_key':
        case 'type_text':
          // Electron native mouse delivery requires its owning window and page to have focus.
          // A page out of view must never pull focus to the application.
          if (!this.isParked(entry)) this.window?.focus();
          await page.wait(50);
          await executeBrowserInput(entry, command, check, page.wait);
          await entry.handoff!.inspect();
          // Return fresh visual evidence automatically; a successful dispatch is not task success.
          return {
            kind: 'visual_result',
            snapshot: await runBrowserDom(entry.view.webContents, 'snapshot', { id: randomUUID() }),
            screenshot: await captureBrowserInput(entry, check, page.wait),
          };
        case 'resize': {
          const device = command.device || 'desktop';
          this.setDevice(name, device, command.width, command.height);
          await page.wait(150);
          return {
            kind: 'visual_result',
            snapshot: await runBrowserDom(entry.view.webContents, 'snapshot', { id: randomUUID() }),
            screenshot: await captureBrowserInput(entry, check, page.wait),
          };
        }
        case 'popout': {
          if (command.poppedOut === false) {
            this.dock(name);
          } else {
            this.popout(name);
          }
          await page.wait(150);
          return {
            kind: 'visual_result',
            snapshot: await runBrowserDom(entry.view.webContents, 'snapshot', { id: randomUUID() }),
            screenshot: await captureBrowserInput(entry, check, page.wait),
          };
        }
        case 'navigate':
          await page.navigate(command.url || '');
          break;
        case 'click':
        case 'fill':
          await page.interact(command.action, locator, command.value || '', 300);
          break;
        case 'scroll':
          await page.scroll(command.pixels ?? 700);
          await page.wait(200);
          return {
            kind: 'visual_result',
            snapshot: await runBrowserDom(entry.view.webContents, 'snapshot', { id: randomUUID() }),
            screenshot: await captureBrowserInput(entry, check, page.wait),
          };
        case 'wait':
          await page.wait(command.milliseconds ?? 500);
          break;
        case 'back':
          if (entry.view.webContents.navigationHistory.canGoBack())
            entry.view.webContents.navigationHistory.goBack();
          await page.wait(300);
          break;
      }

      // navigate (redirects), click and back can all land on another site; never hand
      // the agent content from a site its Site Permissions refuse.
      this.assertAgentMayAct(name, entry.view.webContents.getURL());
      check();
      return {
        ...(await runBrowserDom(entry.view.webContents, 'snapshot', { id: randomUUID() })),
        recorded_steps: [...entry.steps],
      };
    }, background);
  }

  /** A saved template run for a chat whose pane is not showing: the same page, worked out of view. */
  backgroundExecute(name: string, templates: TabTemplate[], signal?: AbortSignal): Promise<Array<Record<string, unknown>>> {
    return this.execute(name, templates, signal, true);
  }

  /** Replay declarative templates and publish progress, record previews, and a terminal outcome. */
  async execute(
    name: string,
    templates: TabTemplate[],
    signal?: AbortSignal,
    background = false
  ): Promise<Array<Record<string, unknown>>> {
    try {
      return await this.enqueue(name, signal, async (entry, check) => {
        entry.capture = undefined;
        entry.state.preview = [];
        entry.state.execution = {
          ...entry.run!.timing(),
          status: 'running',
          message: 'Starting template…',
          step: 0,
          page: 1,
          rowCount: 0,
        };
        this.publish(name);
        const rows = await executeNativeTemplates(templates, this.page(entry, check));

        check();
        assertExtractionRows(rows);
        entry.state.preview = rows.slice(0, 20);
        entry.state.execution = {
          ...entry.state.execution,
          status: 'completed',
          message: `Extracted ${rows.length} rows`,
          rowCount: rows.length,
        };
        return rows;
      }, background);
    } catch (error) {
      const entry = this.entries.get(name);
      if (entry) {
        entry.state.execution = {
          ...entry.state.execution,
          status: runFailureStatus(error),
          message: error instanceof Error ? error.message : String(error),
        };
        this.publish(name);
      }
      throw error;
    }
  }
}

/** The application's in-app browser. Its pages keep working out of view when the pane is closed. */
export const dataHubBrowser = new DataHubBrowserService({ parking: new BackgroundParking() });
