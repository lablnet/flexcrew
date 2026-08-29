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
          chatImportWorker: resolve('src/main/chatImport/chatImportWorker.ts'),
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
          'node-pty',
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
          chatWindow: resolve('src/preload/chatWindow.ts'),
          capture: resolve('src/preload/capture.ts'),
        },
        // All preloads are emitted as CommonJS (`[name].cjs`). The sandboxed Desktop Crew window cannot
        // load an ES-module preload, and electron-vite supports only a single preload output, so every
        // preload shares this format (CJS preloads also work in the non-sandboxed windows).
        output: { format: 'cjs', entryFileNames: '[name].cjs', chunkFileNames: 'chunks/[name]-[hash].cjs' },
      },
    },
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    resolve: {
      alias: [...workspaceAliases, { find: '@renderer', replacement: resolve('src/renderer/src') }],
      // `@flexcrew/ui` is consumed as source and can resolve a different React version from its own
      // folder. Two copies of React in one page break every hook (a blank window), so always use
      // the desktop app's copy.
      dedupe: ['react', 'react-dom'],
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          crew: resolve('src/renderer/crew.html'),
          chatWindow: resolve('src/renderer/chatWindow.html'),
          popout: resolve('src/renderer/popout.html'),
        },
      },
    },
    plugins: [react()],
  },
});
