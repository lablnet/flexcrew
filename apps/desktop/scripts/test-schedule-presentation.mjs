import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const viteRequire = createRequire(require.resolve('electron-vite'));
// import() needs a file URL: a bare Windows path (H:\\...) is read as a URL with an 'h:' scheme.
const esbuild = await import(pathToFileURL(createRequire(viteRequire.resolve('vite')).resolve('esbuild')).href);
const output = mkdtempSync(join(tmpdir(), 'flexcrew-schedule-presentation-'));
try {
  const unit = join(output, 'format.cjs');
  await esbuild.build({
    entryPoints: [resolve(root, 'tests/schedule-format.test.ts')],
    outfile: unit,
    bundle: true,
    platform: 'node',
    format: 'cjs',
  });
  const unitResult = spawnSync(process.execPath, ['--test', unit], { stdio: 'inherit' });
  if (unitResult.status !== 0) throw new Error('Schedule formatting tests failed.');
  await esbuild.build({
    entryPoints: [resolve(root, 'tests/schedule-form-renderer.tsx')],
    outfile: join(output, 'renderer.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    jsx: 'automatic',
  });
  writeFileSync(
    join(output, 'index.html'),
    '<!doctype html><html><body><div id="root"></div><script src="renderer.js"></script></body></html>'
  );
  writeFileSync(
    join(output, 'main.cjs'),
    `
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');
app.setPath('userData', path.join(__dirname, 'user-data'));
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  window.webContents.on('console-message', details => { if (details.level === 'error') console.error('Renderer:', details.message); });
  const js = (code) => window.webContents.executeJavaScript(code);
  const wait = async (check) => {
    const deadline = Date.now() + 5000;
    while (!await check()) { assert(Date.now() < deadline, 'UI update timed out'); await new Promise(r => setTimeout(r, 20)); }
  };
  try {
    await window.loadFile(path.join(__dirname, 'index.html'));
    await wait(() => js('!!document.querySelector("[role=dialog] input")'));
    await js(\`(() => {
      const input = document.querySelector('input');
      const textarea = document.querySelector('textarea');
      const set = (node, value) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set.call(node, value); node.dispatchEvent(new Event('input', { bubbles: true })); };
      set(input, 'Morning report'); set(textarea, 'Summarize changes');
    })()\`);
    await wait(() => js(\`[...document.querySelectorAll('button')].some(b => b.textContent === 'Save schedule' && !b.disabled)\`));
    await js(\`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent === 'Save schedule'); b.click(); b.click(); })()\`);
    await wait(() => js('window.scheduleTest.calls === 1'));
    assert(await js('!!document.querySelector("[role=dialog]")'), 'Dialog remains open until save resolves');
    assert(await js('document.querySelector("fieldset").disabled'), 'Prevent editing and duplicate saves while pending');
    await js('window.scheduleTest.reject(new Error("Could not save schedule"))');
    await wait(() => js('!!document.querySelector("[role=alert]")'));
    assert.equal(await js('document.querySelector("input").value'), 'Morning report');
    assert.equal(await js('document.querySelector("textarea").value'), 'Summarize changes');
    assert.match(await js('document.querySelector("[role=alert]").textContent'), /Could not save schedule/);
    await js(\`[...document.querySelectorAll('button')].find(b => b.textContent === 'Save schedule').click()\`);
    await wait(() => js('window.scheduleTest.calls === 2'));
    await js('window.scheduleTest.resolve()');
    await wait(() => js('!document.querySelector("[role=dialog]")'));
    console.log('Schedule form: preserves failed inputs, blocks duplicate saves, and closes only after success.');
  } finally { window.destroy(); }
}).then(() => app.exit(0)).catch(error => { console.error(error); app.exit(1); });
`
  );
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [join(output, 'main.cjs')], {
    cwd: root,
    env,
    stdio: 'inherit',
    timeout: 30_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Schedule form UI test failed.');
} finally {
  rmSync(output, { recursive: true, force: true });
}
