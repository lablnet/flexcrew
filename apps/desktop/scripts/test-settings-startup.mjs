/** Real main-process startup with an empty home and deliberately populated environment. */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.versions.electron) {
  const { default: binary } = await import('electron');
  const home = mkdtempSync(join(tmpdir(), 'settings-startup-'));
  const entry = join(home, 'entry.cjs');
  writeFileSync(entry, `const {app}=require('electron');app.setPath('userData',${JSON.stringify(join(home,'electron'))});app.whenReady().then(()=>import(${JSON.stringify(import.meta.url)})).catch(()=>app.exit(1));`);
  const result = spawnSync(binary, [entry, ...process.argv.slice(2)], { cwd: desktop,
    env: { ...process.env, FLEXCREW_HOME: home, ANTHROPIC_API_KEY: 'ignored-startup-key', AGENTBUILD_MODEL: 'anthropic:ignored-startup-model' }, stdio: 'inherit', timeout: 45000 });
  if (result.error || result.signal) console.error(result.error ?? result.signal);
  rmSync(home, { recursive: true, force: true }); process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = await import('electron');
try {
  await import(pathToFileURL(resolve(desktop, 'out/main/index.js')).href);
  const deadline = Date.now() + 15000;
  let completed = false;
  while (Date.now() < deadline) {
    const window = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().includes('index.html'));
    if (window && !window.webContents.isLoading()) {
      const result = await window.webContents.executeJavaScript(`(async()=>{if(!window.agentApi)return null;return {settings:await window.agentApi.getSettings(),state:await window.agentApi.getState(),setup:document.body.innerText.includes('Welcome to FlexCrew')};})()`);
      if (result?.state && result.setup) {
        if (!result.settings.needsSetup || result.settings.providers.length) throw new Error('Environment configuration bypassed first-run setup');
        if (process.env.ANTHROPIC_API_KEY !== 'ignored-startup-key') throw new Error('Startup loaded a legacy environment file');
        completed = true; break;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!completed) throw new Error('First-run setup or agent initialization did not finish');
  if (process.argv.includes('--probe-ollama')) {
    const window = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().includes('index.html'));
    const result = await window.webContents.executeJavaScript('window.agentApi.detectOllama()');
    console.log('Electron Ollama detection:', JSON.stringify(result));
    if (result.state !== 'running') throw new Error('Electron could not reach the running Ollama server');
  }
  console.log('Real desktop startup passed: empty saved settings show onboarding and ignore existing environment credentials.');
  app.exit(0);
} catch (error) { console.error(error.message); app.exit(1); }
