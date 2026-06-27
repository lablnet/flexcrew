import { resolve } from 'path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
// Resolve workspace sources so dev reloads include core & client changes, rather than stale dist files.
const workspaceAliases = [
  {
    find: /^@flexcrew\/core\/(.+)\.js$/,
    replacement: resolve('../../packages/core/src') + '/$1.ts',
  },
  { find: /^@flexcrew\/core$/, replacement: resolve('../../packages/core/src/index.ts') },
  {
    find: /^@flexcrew\/client\/(.+)\.js$/,
    replacement: resolve('../../packages/client/src') + '/$1.ts',
  },
  { find: /^@flexcrew\/client$/, replacement: resolve('../../packages/client/src/index.ts') },
];
export default defineConfig({
  main: {
    resolve: { alias: workspaceAliases },
    plugins: [
      externalizeDepsPlugin({
        exclude: ['@flexcrew/core', '@flexcrew/client'],
      }),
    ],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          comparisonWorker: resolve('src/main/datahub/comparisonWorker.ts'),
          voiceOnnxWorker: resolve('src/main/voice/voiceOnnxWorker.ts'),
        },
        // Native / CJS-only modules — must not be bundled into ESM main output.
        external: [
          'better-sqlite3',
          'playwright-core',
          'kerberos',
          '@huggingface/transformers',
          'kokoro-js',
          'onnxruntime-node',
          'sharp',
        ],
      },
    },
  },
  preload: {
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/preload/index.ts'),
          datahubMonitor: resolve('src/preload/datahubMonitor.ts'),
          crew: resolve('src/preload/crew.ts'),
        },
        // electron-vite emits ESM (`[name].mjs`) for this "type": "module" package. The Desktop Crew
        // window is sandboxed, and sandboxed preloads cannot be ES modules, so a CommonJS copy is also
        // emitted (`crew.cjs`). crew.ts imports only `electron`, so it never depends on a shared chunk.
        output: [{ format: 'cjs', entryFileNames: '[name].cjs', chunkFileNames: 'chunks/[name]-[hash].cjs' }],
      },
    },
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    resolve: {
      alias: [...workspaceAliases, { find: '@renderer', replacement: resolve('src/renderer/src') }],
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          crew: resolve('src/renderer/crew.html'),
        },
      },
    },
    plugins: [react()],
  },
});
