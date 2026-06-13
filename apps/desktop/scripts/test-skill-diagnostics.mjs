/** Isolated real-desktop smoke: actual IPC, catalog selection, role policy and unavailable VM feedback. */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.versions.electron) {
  const { default: binary } = await import('electron');
  const home = mkdtempSync(join(tmpdir(), 'skill-diagnostics-ui-'));
  const entry = join(home, 'entry.cjs');
  writeFileSync(entry, `const {app}=require('electron');app.setPath('userData',${JSON.stringify(join(home, 'electron'))});app.whenReady().then(()=>import(${JSON.stringify(import.meta.url)})).catch(()=>app.exit(1));`);
  const result = spawnSync(binary, [entry], { cwd: desktop, env: { ...process.env, FLEXCREW_HOME: home }, stdio: 'inherit', timeout: 45000 });
  rmSync(home, { recursive: true, force: true });
  if (result.error || result.signal) console.error(result.error ?? result.signal);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow } = await import('electron');
try {
  const { SettingsStore } = await import(pathToFileURL(resolve(desktop, '../../packages/core/dist/services/settings/store.js')).href);
  const store = new SettingsStore();
  const settings = store.read();
  store.save({ ...settings, preferences: { ...settings.preferences, defaultMode: 'build' } }, settings.revision);
  await import(pathToFileURL(resolve(desktop, 'out/main/index.js')).href);
  let window;
  const waitFor = async (predicate, label) => {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (await predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error(`Timed out: ${label}`);
  };
  await waitFor(async () => {
    window = BrowserWindow.getAllWindows().find(candidate => candidate.webContents.getURL().includes('index.html'));
    return window && !window.webContents.isLoading() && await window.webContents.executeJavaScript('(async () => !!window.agentApi && !!(await window.agentApi.getState()))()');
  }, 'desktop initialization');
  const evaluate = code => window.webContents.executeJavaScript(code);
  await waitFor(() => evaluate(`!!Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === 'Set up later')`), 'onboarding');
  await evaluate(`Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === 'Set up later').click()`);
  await evaluate(`(document.querySelector('button[aria-label="Settings"],button[title="Settings"]') || Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === 'Customize')).click()`);
  await waitFor(() => evaluate(`!!document.querySelector('nav[aria-label="Settings sections"]')`), 'settings');
  await evaluate(`Array.from(document.querySelectorAll('nav[aria-label="Settings sections"] button')).find(button => button.textContent.trim() === 'Skills').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('nav[aria-label="Skill catalog"] button')`), 'skill catalog');
  const catalog = await evaluate('window.agentApi.skillDiagnosticCatalog()');
  assert.ok(catalog.skills.length >= 104);
  assert.ok(!JSON.stringify(catalog).includes('SKILL.md'));
  assert.equal(catalog.role, 'coding');
  await evaluate(`Array.from(document.querySelectorAll('nav[aria-label="Skill catalog"] button')).find(button => button.textContent.startsWith('docx')).click()`);
  await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="docx diagnostics"]')`), 'selected skill diagnostics');
  const inspection = await evaluate(`window.agentApi.inspectSkill('docx')`);
  assert.equal(inspection.scope, catalog.scope);
  assert.ok(inspection.report.scripts.length > 1);
  assert.equal(inspection.report.checkedAt, null);
  assert.ok(!JSON.stringify(inspection).includes('Source: builtin'));
  const checked = await evaluate(`window.agentApi.checkSkill('docx')`);
  // The smoke uses a fresh app home, with no installed private native guest transport.
  assert.equal(checked.report.status, 'blocked');
  assert.ok(checked.report.checks.some(check => check.id === 'vm' && check.status === 'blocked'));
  await assert.rejects(() => evaluate(`window.agentApi.inspectSkill('../../private')`), /no longer available/);
  await evaluate(`Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === 'Run checks').click()`);
  await waitFor(() => evaluate(`!!Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === 'Run checks' && !button.disabled)`), 'completed checks');
  assert.equal(await evaluate(`!!document.querySelector('[role="alert"]')`), false);
  await evaluate(`document.querySelector('section[aria-label="docx diagnostics"]').scrollIntoView()`);
  if (process.env.SKILL_DIAGNOSTICS_SCREENSHOT) writeFileSync(process.env.SKILL_DIAGNOSTICS_SCREENSHOT, (await window.webContents.capturePage()).toPNG());
  console.log('Skill diagnostics UI passed: real catalog IPC, private metadata, selection, role policy and VM blocker.');
  app.exit(0);
} catch (error) { console.error(error); app.exit(1); }
