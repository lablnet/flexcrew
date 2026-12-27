// Bundles and runs a browser smoke test (`tests/<name>.ts`, by default background-browser-smoke) inside real Electron.
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const viteRequire = createRequire(require.resolve('electron-vite'));
// import() needs a file URL: a bare Windows path (H:\...) is read as a URL with an 'h:' scheme.
const esbuild = await import(pathToFileURL(createRequire(viteRequire.resolve('vite')).resolve('esbuild')).href);
const name = process.argv[2] ?? 'background-browser-smoke';
if (!/^[\w-]+$/.test(name)) throw new Error(`Not a test name: ${name}`);
const output = resolve(root, `out/tests/${name}.mjs`);
await esbuild.build({
  entryPoints: [resolve(root, `tests/${name}.ts`)],
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
});
// The layer above the page loads its own preload from beside the bundle, as in the built app.
await esbuild.build({
  entryPoints: [resolve(root, 'src/preload/agentOverlay.ts')],
  outfile: resolve(root, 'out/preload/agentOverlay.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron'],
});
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
// Set before the app starts so the test never reads or writes the user's real browser profiles or history.
env.FLEXCREW_HOME = mkdtempSync(join(tmpdir(), 'background-browser-home-'));
const result = spawnSync(require('electron'), [output], { cwd: root, env, stdio: 'inherit', timeout: 60000 });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
