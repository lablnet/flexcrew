import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const viteRequire = createRequire(require.resolve('electron-vite'));
// import() needs a file URL: a bare Windows path (H:\...) is read as a URL with an 'h:' scheme.
const esbuild = await import(pathToFileURL(createRequire(viteRequire.resolve('vite')).resolve('esbuild')).href);
const output = resolve(root, 'out/tests/datahub-browser-smoke.mjs');
await esbuild.build({
  entryPoints: [resolve(root, 'tests/datahub-browser-smoke.ts')],
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
});
await esbuild.build({
  entryPoints: [resolve(root, 'tests/datahub-browser-renderer.tsx')],
  outfile: resolve(root, 'out/tests/datahub-browser-renderer.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
});
await esbuild.build({
  entryPoints: [resolve(root, 'src/preload/index.ts')],
  outfile: resolve(root, 'out/tests/preload.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron'],
});
await esbuild.build({
  entryPoints: [resolve(root, 'src/main/datahub/comparisonWorker.ts')],
  outfile: resolve(root, 'out/tests/comparisonWorker.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
});
const assets = resolve(root, 'out/renderer/assets');
const css = readdirSync(assets).find((file) => file.endsWith('.css'));
writeFileSync(
  resolve(root, 'out/tests/datahub-browser.html'),
  `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="../renderer/assets/${css}"><style>html,body,#root{height:100%;margin:0;background:#0f0f12}</style></head><body><div id="root"></div><script src="datahub-browser-renderer.js"></script></body></html>`
);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const result = spawnSync(require('electron'), [output], {
  cwd: root,
  // The user's own settings (such as Use my Chrome) must not reach the test.
  env: { ...env, ELECTRON_ENABLE_LOGGING: '1', FLEXCREW_HOME: mkdtempSync(join(tmpdir(), 'datahub-browser-home-')) },
  stdio: 'inherit',
  timeout: 120000,
});
if (result.error) throw result.error;
if (result.status !== 0) console.error({ status: result.status, signal: result.signal });
process.exit(result.status ?? 1);
