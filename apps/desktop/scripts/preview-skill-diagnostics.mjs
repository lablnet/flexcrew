/** Local-only preview of the real renderer with sample results, without Electron or VM startup. */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const desktop = fileURLToPath(new URL('..', import.meta.url));
const workspace = resolve(desktop, '../..');
const server = await createServer({
  configFile: false,
  root: desktop,
  plugins: [react()],
  resolve: { alias: [{ find: /^@flexcrew\/core\/(.+)\.js$/, replacement: resolve(workspace, 'packages/core/src') + '/$1.ts' }] },
  server: { host: '127.0.0.1', port: 5178, strictPort: true, fs: { allow: [workspace] } },
});
await server.listen();
console.log('Skill diagnostics renderer fixture: http://127.0.0.1:5178/tests/skill-diagnostics.html');
console.log('Sample results only. Press Ctrl+C to stop.');
