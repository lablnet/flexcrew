import { getDataHubScheduleRunner, type DataHubScheduleRunner } from './datahub/scheduleRunner.js';
import { logWatchHost } from './server/logWatchRuntime.js';
import { setFlexCrewSettingsResolver } from '@flexcrew/core/config/env.js';
import { desktopSettings } from './settings/settingsService.js';
import { getHypermachine } from '@flexcrew/core/execution/hypermachine/HypermachineManager.js';
setFlexCrewSettingsResolver(key => desktopSettings.runtimeValue(key));
import { app, BrowserWindow, Tray, Menu, nativeImage } from 'electron';
import { openExternalSafe } from './safeExternal.js';
import { isApplicationPage, isPopoutPage } from './popoutPage.js';
import { agentReadiness } from './agentReadiness.js';
import { shutdownHosts } from './agentHost.js';
import { join, dirname } from 'path';
import { existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { electronApp, optimizer, is } from '@electron-toolkit/utils';
import { configureBrowserNetwork } from './browser/browserNetwork.js';
import { dataHubBrowser } from './browser/datahubBrowser.js';
import { chromeBridgeServer } from './browser/chromeBridgeServer.js';
import { trustApplicationContents } from './ipcSecurity.js';
import { setSshSecretProvider } from '@flexcrew/core/services/remote/askpass.js';
import { remotePasswords } from './remote/remoteHost.js';
import { createAgentBrowserBridge } from './browser/datahubAgentBridge.js';
import { setDataHubBrowserBridge } from '@flexcrew/core/services/datahub/browserBridge.js';
import { registerIpcHandlers } from './ipc.js';
import { registerDiagramRenderBridge } from './diagramHandlers.js';
import { desktopControlService } from './desktopControl/desktopControlService.js';
import { skillRecorder } from './skillRecorder/skillRecorderRuntime.js';
import { flexPilot, flexPilotBar, flexPilotShortcut, pilotOverlay, showFlexPilotBar, syncFlexPilotRemote, closeFlexPilotRemote, syncFlexPilotShortcut, toggleFlexPilotBar, watchFlexPilotPresence } from './flexPilot/flexPilotRuntime.js';
import { createTrayStatus } from './flexPilot/trayStatus.js';
import { shutdownAppControl } from '@flexcrew/core/services/appControl/runtime.js';
import { shutdownDevServers } from '@flexcrew/core/services/preview/runtime.js';
import { shutdownTerminals } from '@flexcrew/core/services/terminal/runtime.js';
import { shutdownTestRuns } from '@flexcrew/core/services/testing/runtime.js';
import { setDesignComparer } from '@flexcrew/core/services/design/compareBridge.js';
import { createDesktopDesignComparer } from './design/designCompareHost.js';
import { setBackgroundBrowser } from '@flexcrew/core/services/browser/background/bridge.js';
import { backgroundBrowserHost } from './browser/backgroundBrowserHost.js';
import { loadPersistedBackgroundTasks } from '@flexcrew/core/services/tasks/taskManager.js';
import { persistBackgroundWork } from '@flexcrew/core/services/agent/backgroundWorkFiles.js';
import { configureCodeIndexParseWorker, shutdownCodeIndexes } from '@flexcrew/core/services/codeIndex/runtime.js';
import { installMediaPermissionHandlers } from './voice/voicePermissions.js';
import { crewWindowManager } from './crew/crewWindow.js';
import { disposeVoiceRuntimes } from './ipc/voiceHandlers.js';
import { voicePresenceBus } from './voice/presenceBus.js';
import { configureLocalSpeechPaths } from '@flexcrew/core/services/voice/server/index.js';
import {
  focusPrimaryWindow,
  getPrimaryWebContents,
  getPrimaryWindow,
  registerPrimaryWindow,
  sendToPrimaryWindow,
  setPrimaryWindowFactory,
} from './windowRegistry.js';
import { createDeepLinkQueue, openDeepLink } from './deepLinks.js';
import { screenshotShortcut, syncScreenshotShortcut } from './capture/captureHost.js';
import { createDesktopDeepLinkDeps } from './deepLinkHost.js';
import { DEEP_LINK_SCHEME, findDeepLinkArgument } from '../shared/deepLinks.js';
import { installDesktopPrivacy, startDesktopPrivacy } from './privacy/privacyHost.js';
import { privateBrowserProxy } from './privacy/browserProxy.js';
import { privacyConfiguration } from '@flexcrew/core/services/privacy/runtime.js';

installDesktopPrivacy();
configureBrowserNetwork(app);

const __dirname = dirname(fileURLToPath(import.meta.url));
let tray: Tray | null = null;
let scheduleRuntime: DataHubScheduleRunner | undefined;
const ownsInstance = app.requestSingleInstanceLock();
if (!ownsInstance) app.quit();

// `flexcrew://` links. Links that arrive before the window exists wait in the queue.
const deepLinks = createDeepLinkQueue(raw =>
  openDeepLink(raw, createDesktopDeepLinkDeps({ focus: focusPrimaryWindow, send: sendToPrimaryWindow, window: getPrimaryWindow })),
);
/** In development the executable is Electron itself, so the app path must be passed along. */
function registerDeepLinkProtocol(): void {
  if (process.defaultApp && process.argv[1]) {
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [process.argv[1]]);
  } else {
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
  }
}
// macOS delivers links through `open-url`, also when the link launches the app.
app.on('open-url', (event, url) => {
  event.preventDefault();
  deepLinks.push(url);
});
// Windows and Linux start a second instance with the link in its arguments.
app.on('second-instance', (_event, argv) => {
  getPrimaryWindow()?.show();
  getPrimaryWindow()?.focus();
  const link = findDeepLinkArgument(argv);
  if (link) deepLinks.push(link);
});

function createTray(logoPath: string) {
  const icon = nativeImage.createFromPath(logoPath).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Flex Pilot…', click: () => void showFlexPilotBar({ aimAtScreen: true }) },
    { type: 'separator' },
    {
      label: 'Show App',
      click: () => {
        const window = getPrimaryWindow() ?? createWindow(logoPath);
        window.show();
        window.focus();
      },
    },
    {
      label: 'Toggle Desktop Crew',
      click: () => {
        crewWindowManager.toggle();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.quit();
      },
    },
  ]);
  // While a task runs the icon says what it does, since the bar closes when the user clicks elsewhere.
  const trayRef = tray;
  watchFlexPilotPresence(createTrayStatus({ setTitle: (title) => trayRef.setTitle(title), setToolTip: (tip) => trayRef.setToolTip(tip) }, process.platform));
  if (process.platform === 'linux') {
    // Linux trays do not report clicks: the menu is the only way in.
    tray.setContextMenu(contextMenu);
    return;
  }
  // Like a menu-bar app: a click opens the Flex Pilot bar under the icon, a right-click the menu.
  tray.on('click', (_event, bounds) => void toggleFlexPilotBar(bounds));
  tray.on('right-click', () => tray?.popUpContextMenu(contextMenu));
}

/** Our own bundled blank page that a popped-out pane is drawn into (`renderer/popout.html`). */
const isOurApplicationPage = (url: string): boolean => isApplicationPage(url, { bundledDir: join(__dirname, '../renderer'), devOrigin: is.dev ? process.env.ELECTRON_RENDERER_URL : undefined });
const isOurPopoutPage = (url: string): boolean => isPopoutPage(url, { bundledFile: join(__dirname, '../renderer/popout.html'), devOrigin: is.dev ? process.env.ELECTRON_RENDERER_URL : undefined });

function createWindow(logoPath: string): BrowserWindow {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#0c0c0f',
    icon: nativeImage.createFromPath(logoPath),
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });

  registerPrimaryWindow(mainWindow);
  mainWindow.on('closed', () => {
    // The Crew window would otherwise keep the app alive with no way back on Windows/Linux:
    // closing the app window closes the Crew and quits there (macOS keeps the usual dock behaviour).
    if (process.platform !== 'darwin' && !getPrimaryWindow()) {
      crewWindowManager.dispose();
      app.quit();
    }
  });
  trustApplicationContents(mainWindow.webContents);
  dataHubBrowser.attachWindow(mainWindow);
  setDataHubBrowserBridge(createAgentBrowserBridge(dataHubBrowser));
  // ssh asks for a saved password through its own helper; the secret stays in the main process.
  setSshSecretProvider((id, addressKey) => remotePasswords.get(id, addressKey));
  setBackgroundBrowser(backgroundBrowserHost);
  setDesignComparer(createDesktopDesignComparer());

  mainWindow.on('ready-to-show', () => {
    mainWindow.show();
  });

  // The application's own pages only: a navigation or redirect elsewhere (a link, a script, a 30x) is cancelled,
  // so a remote page can never load into a window that has the application's preload.
  const onlyApplicationPages = (event: { preventDefault(): void }, url: string) => { if (!isOurApplicationPage(url)) event.preventDefault(); };
  mainWindow.webContents.on('will-navigate', onlyApplicationPages);
  mainWindow.webContents.on('will-redirect', onlyApplicationPages);
  mainWindow.webContents.setWindowOpenHandler((details) => {
    // A pane popped out of the dock opens our own bundled blank page; anything else opens externally.
    if (isOurPopoutPage(details.url)) {
      return {
        action: 'allow',
        // The page only draws React content portalled in by the main window: no preload, no Node, sandboxed.
        overrideBrowserWindowOptions: {
          width: 460, height: 680, minWidth: 320, minHeight: 320, autoHideMenuBar: true, backgroundColor: '#0c0c0f',
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, preload: join(__dirname, '../preload/popout.cjs') },
        },
      };
    }
    // Only web and mail addresses go to the system; `file:`, `smb:` and app schemes do not.
    void openExternalSafe(details.url).catch(() => false);
    return { action: 'deny' };
  });
  // The pop-out window only ever shows that page: it cannot navigate or open windows, and it is not a
  // trusted renderer (the pane inside it is drawn by the main window and talks to the app from there).
  mainWindow.webContents.on('did-create-window', (child) => {
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // Only the page we opened may load; any other address, also during the first load, is cancelled.
    const onlyOurPage = (event: { preventDefault(): void }, url: string) => { if (!isOurPopoutPage(url)) event.preventDefault(); };
    child.webContents.on('will-navigate', onlyOurPage);
    child.webContents.on('will-redirect', onlyOurPage);
  });

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  return mainWindow;
}

app.setName('FlexCrew');
// Reuse browser storage (preferences and local state) from an existing installation.
const currentUserData = app.getPath('userData');
const legacyUserData = join(app.getPath('appData'), 'AgentBuild');
if (!existsSync(currentUserData) && existsSync(legacyUserData)) {
  app.setPath('userData', legacyUserData);
}

app.whenReady().then(async () => {
  if (!ownsInstance) return;
  await startDesktopPrivacy();
  electronApp.setAppUserModelId('com.flexcrew.desktop');
  installMediaPermissionHandlers();
  configureLocalSpeechPaths({ packaged: app.isPackaged, resourcesPath: process.resourcesPath, devBinRoot: join(app.getAppPath(), '..', '..', 'native', 'voice-stt', 'bin') });
  voicePresenceBus.setTargetProvider(() => [getPrimaryWebContents(), crewWindowManager.webContents]);
  registerDiagramRenderBridge();
  registerIpcHandlers(getPrimaryWindow);
  if (!privacyConfiguration().privateMode) chromeBridgeServer.start();
  // Reconcile background tasks from a previous run so still-running ones reappear.
  // What chats were still to be told, and the wake-ups they were waiting for, when the app last closed.
  // Restored before the commands of that run are settled, so a command that ended meanwhile is saved too.
  persistBackgroundWork();
  // Core is bundled into this file, so its parse worker is the entry built beside it.
  // Node worker_threads cannot read inside app.asar, so packaged builds point to app.asar.unpacked.
  const workerUrl = new URL('./codeIndexWorker.js', import.meta.url);
  configureCodeIndexParseWorker(
    app.isPackaged && workerUrl.href.includes('.asar/')
      ? new URL(workerUrl.href.replace('.asar/', '.asar.unpacked/'))
      : workerUrl,
  );
  loadPersistedBackgroundTasks();

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });

  const logoPath = join(__dirname, '../../../../assets/logo/logo.png');

  if (process.platform === 'darwin' && app.dock) {
    app.dock.setIcon(nativeImage.createFromPath(logoPath));
  }

  setPrimaryWindowFactory(() => createWindow(logoPath));
  createWindow(logoPath);
  registerDeepLinkProtocol();
  const launchLink = process.platform === 'darwin' ? undefined : findDeepLinkArgument(process.argv);
  if (launchLink) deepLinks.push(launchLink);
  // A link that launched the app waits until the window's chat has started.
  agentReadiness.whenReady(() => deepLinks.markReady());
  createTray(logoPath);
  try {
    // Shows the Crew only when enabled and not explicitly hidden by the user last time.
    crewWindowManager.syncWithPreferences();
  } catch (error) {
    console.error('Desktop Crew could not start:', error);
  }
  syncScreenshotShortcut();
  syncFlexPilotShortcut();
  void syncFlexPilotRemote();
  try {
    scheduleRuntime = getDataHubScheduleRunner();
    scheduleRuntime.start();
  } catch (error) {
    console.error('DataHub schedules could not start:', error);
  }
  logWatchHost.start();

  app.on('activate', () => {
    if (!getPrimaryWindow()) createWindow(logoPath);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
let nativeShutdownStarted = false;
/** How long quitting waits for the VM to stop before it quits anyway. */
const VM_STOP_TIMEOUT_MS = 8000;
let shutdownsDone = false;

app.on('before-quit', event => {
  // Quitting again after the VM stopped fires this event a second time: the shutdowns below run once.
  if (!shutdownsDone) {
    shutdownsDone = true;
    runShutdowns();
  }
  if (!nativeShutdownStarted && ['starting', 'running', 'error'].includes(getHypermachine().getStatus().state)) {
    event.preventDefault();
    nativeShutdownStarted = true;
    getHypermachine().cancelCommands();
    // A VM that does not stop in time must not keep the app from quitting.
    const timeout = new Promise<void>(resolve => setTimeout(resolve, VM_STOP_TIMEOUT_MS).unref?.());
    void Promise.race([getHypermachine().stop().catch(() => undefined), timeout]).finally(() => app.quit());
  }
});

function runShutdowns(): void {
  privateBrowserProxy.dispose();
  scheduleRuntime?.stop();
  logWatchHost.stop();
  chromeBridgeServer.stop();
  skillRecorder.dispose();
  // Before the desktop service: the run releases its lease through it.
  void flexPilot.dispose().catch(() => undefined);
  pilotOverlay.dispose();
  flexPilotBar.dispose();
  flexPilotShortcut.dispose();
  void closeFlexPilotRemote();
  desktopControlService.dispose();
  shutdownAppControl();
  shutdownDevServers();
  shutdownHosts();
  shutdownTerminals();
  shutdownTestRuns();
  // Browser pages (and the window that holds them out of view) must not outlive the app.
  dataHubBrowser.dispose();
  screenshotShortcut.dispose();
  disposeVoiceRuntimes();
  void shutdownCodeIndexes().catch(() => undefined);
}
