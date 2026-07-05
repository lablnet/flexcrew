// Minimal Electron app driven by appControl.electron.test.ts.
const { app, BrowserWindow } = require('electron');

app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 640, height: 480, show: false, webPreferences: { backgroundThrottling: false } });
  win.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());
