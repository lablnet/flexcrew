// Runs `tests/chrome-control-smoke.ts`: the real extension, native host and bridge in the installed Google
// Chrome, headless and with a throwaway profile. The user's own Chrome, profile and settings are not touched.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const viteRequire = createRequire(createRequire(import.meta.url).resolve('electron-vite'));
const esbuild = await import(pathToFileURL(createRequire(viteRequire.resolve('vite')).resolve('esbuild')).href);
const output = resolve(root, 'out/tests/chrome-control-smoke.mjs');
mkdirSync(dirname(output), { recursive: true });
await esbuild.build({ entryPoints: [resolve(root, 'tests/chrome-control-smoke.ts')], outfile: output, bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'warning' });
const result = spawnSync(process.execPath, [output], { cwd: root, stdio: 'inherit', timeout: 60000 });
process.exit(result.status ?? 1);
