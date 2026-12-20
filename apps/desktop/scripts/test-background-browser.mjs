// Bundles and runs the background-browser smoke test inside real Electron.
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const viteRequire = createRequire(require.resolve('electron-vite'));
// import() needs a file URL: a bare Windows path (H:\\...) is read as a URL with an 'h:' scheme.
const esbuild = await import(pathToFileURL(createRequire(viteRequire.resolve('vite')).resolve('esbuild')).href);
const output = resolve(root, 'out/tests/background-browser-smoke.mjs');
await esbuild.build({
  entryPoints: [resolve(root, 'tests/background-browser-smoke.ts')],
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
});
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
// Set before the app starts so the test never reads or writes the user's real browser profiles or history.
env.FLEXCREW_HOME = mkdtempSync(join(tmpdir(), 'background-browser-home-'));
const result = spawnSync(require('electron'), [output], { cwd: root, env, stdio: 'inherit', timeout: 120000 });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
