import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { tmpdir } from 'node:os';
import { inspectElectronRuntime, ensureElectronRuntime } from './ensure-electron.mjs';

const directories = [];
function fixture() {
  const directory = fs.mkdtempSync(path.join(tmpdir(), 'flexcrew-electron-'));
  directories.push(directory);
  fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ version: '39.8.10' }));
  return directory;
}
function complete(directory, version = '39.8.10') {
  const executable = 'Electron.app/Contents/MacOS/Electron';
  fs.mkdirSync(path.join(directory, 'dist', path.dirname(executable)), { recursive: true });
  fs.writeFileSync(path.join(directory, 'dist', executable), 'fixture-runtime', { mode: 0o755 });
  fs.writeFileSync(path.join(directory, 'dist', 'version'), version);
  fs.writeFileSync(path.join(directory, 'path.txt'), executable);
}
afterEach(() => {
  for (const directory of directories.splice(0))
    fs.rmSync(directory, { recursive: true, force: true });
});

test('does not mistake a partially extracted distribution for a usable Electron runtime', () => {
  const directory = fixture();
  fs.mkdirSync(path.join(directory, 'dist'));
  fs.writeFileSync(path.join(directory, 'dist', 'LICENSES.chromium.html'), 'partial');
  assert.equal(inspectElectronRuntime(directory, 'darwin').ready, false);
});

test('a complete runtime needs no installer or network access', async () => {
  const directory = fixture();
  complete(directory);
  const result = await ensureElectronRuntime(directory, { platform: 'darwin' });
  assert.equal(result.ready, true);
  assert.equal(result.repaired, false);
});

test('rejects an old runtime, an executable without execute permission, and a path marker outside dist', () => {
  const directory = fixture();
  complete(directory, '38.0.0');
  assert.equal(inspectElectronRuntime(directory, 'darwin').ready, false);
  complete(directory);
  fs.chmodSync(path.join(directory, 'dist/Electron.app/Contents/MacOS/Electron'), 0o600);
  assert.equal(inspectElectronRuntime(directory, 'darwin').ready, false);
  fs.writeFileSync(path.join(directory, 'path.txt'), '../../../other-program');
  assert.equal(inspectElectronRuntime(directory, 'darwin').ready, false);
});

test('check-only and intentional download skipping fail clearly before launching Vite', async () => {
  const directory = fixture();
  await assert.rejects(
    ensureElectronRuntime(directory, { platform: 'darwin', checkOnly: true }),
    /runtime is missing/
  );
  await assert.rejects(
    ensureElectronRuntime(directory, {
      platform: 'darwin',
      env: { ELECTRON_SKIP_BINARY_DOWNLOAD: '1' },
    }),
    /Unset ELECTRON_SKIP_BINARY_DOWNLOAD/
  );
});

test('waits for an unreferenced installer promise and verifies its published runtime', async () => {
  const directory = fixture();
  fs.writeFileSync(
    path.join(directory, 'install.js'),
    `
    const fs = require('node:fs'); const path = require('node:path');
    new Promise(resolve => { setTimeout(() => {
      const executable = 'Electron.app/Contents/MacOS/Electron';
      fs.mkdirSync(path.join(__dirname, 'dist', path.dirname(executable)), {recursive:true});
      fs.writeFileSync(path.join(__dirname, 'dist', executable), 'fixture-runtime', {mode:0o755});
      fs.writeFileSync(path.join(__dirname, 'dist/version'), '39.8.10');
      fs.writeFileSync(path.join(__dirname, 'path.txt'), executable);
      resolve();
    }, 30).unref(); });
  `
  );
  const result = await ensureElectronRuntime(directory, { platform: 'darwin', timeoutMs: 2000 });
  assert.equal(result.ready, true);
  assert.equal(result.repaired, true);
});

test('surfaces installer failures and never reports an incomplete runtime as repaired', async () => {
  const directory = fixture();
  fs.writeFileSync(path.join(directory, 'install.js'), 'process.exit(7);');
  await assert.rejects(
    ensureElectronRuntime(directory, { platform: 'darwin', timeoutMs: 2000 }),
    /exit 7/
  );
  fs.writeFileSync(path.join(directory, 'install.js'), 'process.exit(0);');
  await assert.rejects(
    ensureElectronRuntime(directory, { platform: 'darwin', timeoutMs: 2000 }),
    /without a complete runtime/
  );
});

test('honors a complete explicitly configured runtime without replacing it', async () => {
  const directory = fixture();
  complete(directory);
  const override = fixture();
  fs.cpSync(path.join(directory, 'dist'), path.join(override, 'runtime'), { recursive: true });
  fs.rmSync(path.join(directory, 'dist'), { recursive: true });
  const result = await ensureElectronRuntime(directory, {
    platform: 'darwin',
    env: { ELECTRON_OVERRIDE_DIST_PATH: path.join(override, 'runtime') },
  });
  assert.equal(result.ready, true);
  assert.equal(result.repaired, false);
  assert.equal(fs.existsSync(path.join(directory, 'dist')), false);
});

test('keeps a compatible SQLite binding and avoids needless native builds', async () => {
  const { ensureElectronSqlite } = await import('./ensure-electron.mjs');
  await ensureElectronSqlite({
    probe: async () => ({ code: 0, details: '' }),
    rebuild: async () => {
      throw new Error('Unexpected rebuild');
    },
  });
});

test('repairs a Node/Electron ABI mismatch and verifies SQLite again', async () => {
  const { ensureElectronSqlite } = await import('./ensure-electron.mjs');
  let rebuilt = false;
  let probes = 0;
  await ensureElectronSqlite({
    probe: async () => {
      probes++;
      return rebuilt
        ? { code: 0, details: '' }
        : {
            code: 1,
            details: 'NODE_MODULE_VERSION 147; Electron requires NODE_MODULE_VERSION 140',
          };
    },
    rebuild: async () => {
      rebuilt = true;
    },
  });
  assert.equal(rebuilt, true);
  assert.equal(probes, 2);
});

test('does not hide unrelated launch failures or a native repair that failed', async () => {
  const { ensureElectronSqlite } = await import('./ensure-electron.mjs');
  await assert.rejects(
    ensureElectronSqlite({
      probe: async () => ({ code: 1, details: 'Permission denied' }),
      rebuild: async () => {
        throw new Error('Unexpected rebuild');
      },
    }),
    /Could not verify SQLite/
  );
  await assert.rejects(
    ensureElectronSqlite({
      probe: async () => ({ code: 1, details: 'NODE_MODULE_VERSION mismatch' }),
      rebuild: async () => {},
    }),
    /still cannot load/
  );
});

test('a failed native rebuild restores the previous working binding', async () => {
  const { preserveNativeBinding } = await import('./ensure-electron.mjs');
  const directory = fixture();
  const binding = path.join(directory, 'build/Release/better_sqlite3.node');
  fs.mkdirSync(path.dirname(binding), { recursive: true });
  fs.writeFileSync(binding, 'working-binding');
  await assert.rejects(
    preserveNativeBinding(binding, async () => {
      fs.rmSync(path.join(directory, 'build'), { recursive: true });
      throw new Error('Headers unavailable');
    }),
    /Headers unavailable/
  );
  assert.equal(fs.readFileSync(binding, 'utf8'), 'working-binding');
});

test('a successful native rebuild retains its newly verified binding', async () => {
  const { preserveNativeBinding } = await import('./ensure-electron.mjs');
  const directory = fixture();
  const binding = path.join(directory, 'binding.node');
  fs.writeFileSync(binding, 'old');
  await preserveNativeBinding(binding, async () => {
    fs.writeFileSync(binding, 'new');
  });
  assert.equal(fs.readFileSync(binding, 'utf8'), 'new');
});

test('an old path marker cannot end repair before the new version is installed', async () => {
  const directory = fixture();
  complete(directory, '38.0.0');
  fs.writeFileSync(
    path.join(directory, 'install.js'),
    `
    const fs = require('node:fs'); const path = require('node:path');
    setTimeout(() => fs.writeFileSync(path.join(__dirname, 'dist/version'), '39.8.10'), 350).unref();
  `
  );
  const result = await ensureElectronRuntime(directory, { platform: 'darwin', timeoutMs: 2000 });
  assert.equal(result.ready, true);
  assert.equal(result.repaired, true);
});
