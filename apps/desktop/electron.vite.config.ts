import { resolve } from 'path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin({
        exclude: ['@flexcrew/core', '@flexcrew/client'],
      }),
    ],
    build: {
      rollupOptions: {
        // Native module — must not be bundled (bindings uses CJS __filename).
        external: ['better-sqlite3'],
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
      },
    },
    plugins: [react()],
  },
});