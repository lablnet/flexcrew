import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import electron from 'electron';
import { build } from 'vite';

// Run the real bundled Monaco in Chromium; a Node mock cannot reproduce its global hover factory.
const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const directory = mkdtempSync(join(tmpdir(), 'flexcrew-monaco-'));
try {
  const bundle = await build({
    root: desktop,
    configFile: false,
    logLevel: 'error',
    css: { postcss: { plugins: [] } },
    build: {
      write: false,
      minify: false,
      lib: { entry: join(desktop, 'scripts/fixtures/monaco-lifecycle.mjs'), formats: ['iife'], name: 'MonacoLifecycle' },
    },
  });
  const { output } = Array.isArray(bundle) ? bundle[0] : bundle;
  for (const item of output) {
    const path = join(directory, item.fileName);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, item.type === 'chunk' ? item.code : item.source);
  }
  const styles = output.filter(item => item.fileName.endsWith('.css')).map(item => `<link rel="stylesheet" href="./${item.fileName}">`).join('');
  const script = output.find(item => item.type === 'chunk' && item.isEntry);
  assert.ok(script, 'The lifecycle fixture must have an entry script');
  const html = join(directory, 'index.html');
  writeFileSync(html, `<!doctype html><html><head>${styles}</head><body><script src="./${script.fileName}"></script></body></html>`);
  const entry = join(directory, 'entry.cjs');
  writeFileSync(entry, `
    const { app, BrowserWindow } = require('electron');
    app.setPath('userData', ${JSON.stringify(join(directory, 'profile'))});
    app.commandLine.appendSwitch('disable-renderer-backgrounding');
    app.whenReady().then(async () => {
      const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
      try {
        await win.loadFile(${JSON.stringify(html)});
        console.log(await win.webContents.executeJavaScript('window.monacoLifecycle'));
        win.destroy();
        app.exit(0);
      } catch (error) {
        console.error(error);
        app.exit(1);
      }
    }).catch(error => { console.error(error); app.exit(1); });
  `);
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(electron, [entry], { env, encoding: 'utf8', timeout: 30_000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Monaco survives repeated diff disposal/);
  console.log(result.stdout.trim());
} finally {
  rmSync(directory, { recursive: true, force: true });
}
