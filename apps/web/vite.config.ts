import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Resolve workspace sources so dev reloads pick up core/client changes instead of stale dist files
// (same aliases as the desktop renderer).
const workspaceAliases = [
  { find: /^@flexcrew\/core\/(.+)\.js$/, replacement: resolve('../../packages/core/src') + '/$1.ts' },
  { find: /^@flexcrew\/client\/(.+)\.js$/, replacement: resolve('../../packages/client/src') + '/$1.ts' },
];

export default defineConfig({
  plugins: [react()],
  resolve: { alias: workspaceAliases },
  server: { port: 5173 },
});
