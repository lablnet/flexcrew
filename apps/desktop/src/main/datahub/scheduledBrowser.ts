import { monitorDocument, MONITOR_HEADER_HEIGHT } from './monitorDocument.js';
import type { DataHubMonitorCompletion } from '../../shared/types/datahubMonitor.js';
import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';
import type { DataHubSchedule } from '@flexcrew/core/types/datahubSchedule.js';
import { withDataHubBrowserContext } from '@flexcrew/core/services/datahub/browserBridge.js';
import { runSavedTemplate } from '@flexcrew/core/services/datahub/templateRunService.js';
import { getStorageProvider } from '@flexcrew/core/services/storage/factory.js';
import { DataHubBrowserService } from '../browser/datahubBrowser.js';

interface MonitorWindow {
  window: BrowserWindow;
  browser: DataHubBrowserService;
  sessionName: string;
  running: boolean;
  ready: Promise<void>;
  results: boolean;
  userOpened: boolean;
  completion?: DataHubMonitorCompletion;
}
/** Own dedicated native replay windows so scheduled work never changes the user's selected browser tab. */
export class DataHubScheduledBrowser {
  private readonly windows = new Map<string, MonitorWindow>();
  private readonly listener = (event: IpcMainEvent, action: unknown) => {
    const monitor = [...this.windows.values()].find(
      (item) => item.window.webContents === event.sender
    );
    if (
      !monitor ||
      event.senderFrame !== event.sender.mainFrame ||
      !['resume', 'cancel-run', 'run', 'retry', 'results', 'page', 'close'].includes(String(action))
    )
      return;
    void this.control(monitor, String(action)).catch((error) => {
      if (!monitor.window.isDestroyed())
        event.sender.send(
          'datahub:monitor-error',
          error instanceof Error ? error.message : String(error)
        );
    });
  };
  constructor(
    private readonly preloadPath: string,
    private readonly onRun: (id: string) => Promise<unknown>
  ) {
    ipcMain.on('datahub:monitor-control', this.listener);
  }
  /** Bring a retained monitor forward for sign-in, progress inspection, or a notification click. */
  open(id: string): boolean {
    const monitor = this.windows.get(id);
    if (!monitor || monitor.window.isDestroyed()) return false;
    monitor.userOpened = true;
    if (monitor.window.isMinimized()) monitor.window.restore();
    monitor.window.show();
    monitor.window.focus();
    return true;
  }
  /** Open an idle monitor without starting extraction; reuse an in-flight or completed monitor when present. */
  async show(schedule: DataHubSchedule): Promise<void> {
    const retained = this.windows.get(schedule.id);
    const fresh = !retained || retained.window.isDestroyed();
    const monitor = fresh ? this.createMonitor(schedule) : retained!;
    await monitor.ready;
    this.fit(monitor);
    if (fresh && !monitor.running) {
      monitor.window.webContents.send('datahub:monitor-idle', schedule.name);
    }
    monitor.userOpened = true;
    if (monitor.window.isMinimized()) monitor.window.restore();
    monitor.window.show();
    monitor.window.focus();
  }
  /** Execute only fixed actions from the local toolbar; never accept arbitrary browser code. */
  private async control(monitor: MonitorWindow, action: string): Promise<void> {
    if (action === 'close') {
      monitor.window.close();
      return;
    }
    if (action === 'run' || action === 'retry') {
      if (monitor.running) return;
      const id = [...this.windows].find(([, entry]) => entry === monitor)?.[0];
      if (id) await this.onRun(id);
      return;
    }
    if (action === 'results') {
      const result = monitor.completion;
      if (monitor.running || !result?.datasetId || !result.runId)
        throw new Error('No completed run is available.');
      const view = getStorageProvider().datahub.getDatasetView!(result.datasetId, result.runId, 0, 100);
      monitor.results = true;
      this.fit(monitor);
      monitor.window.webContents.send('datahub:monitor-records', {
        rows: view.rows,
        total: view.total,
      });
      return;
    }
    if (action === 'page') {
      monitor.results = false;
      this.fit(monitor);
      monitor.window.webContents.send('datahub:monitor-page');
      return;
    }
    await monitor.browser.control(monitor.sessionName, action as 'resume' | 'cancel-run');
  }
  /** Publish the persisted comparison outcome rather than treating extraction alone as completion. */
  complete(id: string, result: DataHubMonitorCompletion, automatic: boolean): void {
    const monitor = this.windows.get(id);
    if (!monitor || monitor.window.isDestroyed()) return;
    monitor.completion = result;
    monitor.window.webContents.send('datahub:monitor-complete', result);
    if (automatic && result.status === 'success' && !result.qualityWarning && !monitor.userOpened)
      monitor.window.hide();
    else if (result.status === 'error' || result.qualityWarning) monitor.window.showInactive();
  }
  /** Keep completed monitors bounded, disposing embedded pages before the parent window teardown. */
  private createMonitor(schedule: DataHubSchedule): MonitorWindow {
    for (const [id, retained] of this.windows)
      if (this.windows.size >= 4 && !retained.running) {
        retained.browser.dispose();
        retained.window.destroy();
        this.windows.delete(id);
      }
    const window = new BrowserWindow({
      width: 1100,
      height: 800,
      minWidth: 700,
      minHeight: 450,
      show: false,
      title: `DataHub · ${schedule.name}`,
      backgroundColor: '#121216',
      webPreferences: {
        preload: this.preloadPath,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
      },
    });
    // Only this local toolbar loads a preload. The remote view remains sandboxed with no Node or IPC.
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    const browser = new DataHubBrowserService();
    browser.attachWindow(window);
    const monitor = {
      window,
      browser,
      sessionName: schedule.sessionName,
      running: false,
      ready: Promise.resolve(),
      results: false,
      userOpened: false,
    };
    this.windows.set(schedule.id, monitor);
    window.on('close', () => browser.dispose());
    window.on('resize', () => this.fit(monitor));
    window.once('closed', () => {
      if (this.windows.get(schedule.id) === monitor) this.windows.delete(schedule.id);
    });
    monitor.ready = window
      .loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(monitorDocument))
      .then(() => {});
    return monitor;
  }
  /** Size the native viewport below its fixed monitor toolbar, including retained-result windows. */
  private fit(monitor: MonitorWindow): void {
    if (monitor.window.isDestroyed()) return;
    if (monitor.results) {
      monitor.browser.setBounds(monitor.sessionName, null);
      return;
    }
    const [width, height] = monitor.window.getContentSize();
    monitor.browser.setBounds(monitor.sessionName, {
      x: 0,
      y: MONITOR_HEADER_HEIGHT,
      width,
      height: Math.max(0, height - MONITOR_HEADER_HEIGHT),
    });
  }
  /** Replay through the shared native adapter with the source chat's cookie partition and scoped cancellation. */
  async run(
    schedule: DataHubSchedule,
    signal: AbortSignal,
    onWaiting: () => void,
    automatic = false
  ) {
    const retained = this.windows.get(schedule.id);
    const fresh = !retained || retained.window.isDestroyed();
    const monitor = fresh ? this.createMonitor(schedule) : retained!;
    const { window, browser } = monitor;
    if (monitor.sessionName !== schedule.sessionName) browser.close(monitor.sessionName);
    monitor.sessionName = schedule.sessionName;
    monitor.running = true;
    monitor.results = false;
    monitor.completion = undefined;
    monitor.userOpened = false;
    let notified = false;
    const unsubscribe = browser.subscribe((state) => {
      if (state.handoff && !notified) {
        notified = true;
        window.showInactive();
        onWaiting();
      }
    });
    const aborted = () => {
      void browser.control(schedule.sessionName, 'cancel-run').catch(() => {});
    };
    signal.addEventListener('abort', aborted, { once: true });
    try {
      await monitor.ready;
      window.webContents.send('datahub:monitor-start');
      if (signal.aborted) throw new Error('Scheduled run cancelled.');
      this.fit(monitor);
      if (!automatic) window.showInactive();
      await browser.control(schedule.sessionName, 'resume');
      const result = await withDataHubBrowserContext(
        schedule.sessionName,
        signal,
        () =>
          runSavedTemplate(schedule.templateId, schedule.datasetId, {
            onStarted: (datasetId, runId) => {
              const repo = getStorageProvider().datahub.schedules;
              const current = repo.get(schedule.id);
              if (current && current.activeToken === schedule.activeToken)
                repo.put({ ...current, datasetId, lastRunId: runId });
            },
          }),
        browser
      );
      return result;
    } finally {
      monitor.running = false;
      unsubscribe();
      signal.removeEventListener('abort', aborted);
    }
  }
  /** Cancel native work and revoke the narrow monitor-control listener during application shutdown. */
  dispose(): void {
    ipcMain.removeListener('datahub:monitor-control', this.listener);
    for (const monitor of [...this.windows.values()]) {
      monitor.browser.dispose();
      monitor.window.destroy();
    }
    this.windows.clear();
  }
}
