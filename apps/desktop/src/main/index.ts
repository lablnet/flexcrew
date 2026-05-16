import { app, shell, BrowserWindow, Tray, Menu, nativeImage } from 'electron';
import { join, dirname } from 'path';
import { existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { electronApp, optimizer, is } from '@electron-toolkit/utils';
import { configureBrowserNetwork } from './browser/browserNetwork.js';
import { dataHubBrowser } from './browser/datahubBrowser.js';
import { trustApplicationContents } from './ipcSecurity.js';
import { setDataHubBrowserBridge } from '@flexcrew/core/services/datahub/browserBridge.js';
import { registerIpcHandlers } from './ipc.js';
import { loadPersistedBackgroundTasks } from '@flexcrew/core/tools/task/taskManager.js';

configureBrowserNetwork(app);

const __dirname = dirname(fileURLToPath(import.meta.url));
let tray: Tray | null = null;

function createTray(logoPath: string) {
  const icon = nativeImage.createFromPath(logoPath).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  const contextMenu = Menu.buildFromTemplate([
    { 
      label: 'Show App', 
      click: () => {
        const windows = BrowserWindow.getAllWindows();
        if (windows.length > 0) {
          windows[0].show();
          windows[0].focus();
        }
      }
    },
    { type: 'separator' },
    { 
      label: 'Quit', 
      click: () => {
        app.quit();
      }
    }
  ]);
  tray.setToolTip('FlexCrew');
  tray.setContextMenu(contextMenu);
}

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
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
    },
  });

  trustApplicationContents(mainWindow.webContents);
  dataHubBrowser.attachWindow(mainWindow);
  setDataHubBrowserBridge(dataHubBrowser);

  mainWindow.on('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: 'deny' };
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

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.flexcrew.desktop');
  registerIpcHandlers();
  // Reconcile background tasks from a previous run so still-running ones reappear.
  loadPersistedBackgroundTasks();

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });

  const logoPath = join(__dirname, '../../../../assets/logo/logo.png');
  
  if (process.platform === 'darwin' && app.dock) {
    app.dock.setIcon(nativeImage.createFromPath(logoPath));
  }

  createWindow(logoPath);
  createTray(logoPath);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const path = join(__dirname, '../../../../assets/logo/logo.png');
      createWindow(path);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});