import { resolve } from 'path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { grammarFilesToShip } from '../../packages/core/src/services/codeIndex/parsing/treeSitter/grammarFiles.js';
import { TREE_SITTER_LANGUAGES } from '../../packages/core/src/services/codeIndex/parsing/treeSitter/languages/index.js';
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
/**
 * A Content-Security-Policy for the pages we ship, added to the built pages only (the dev server needs
 * inline scripts for hot reload). Scripts may come from the app itself (and `blob:`, which the microphone
 * worklet and Monaco's workers are created from) and nowhere else, plugins and
 * `<base>` are off, and the page cannot post a form anywhere.
 */
const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "connect-src 'self' https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*",
  "frame-src 'self' about: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const contentSecurityPolicy = {
  name: 'flexcrew-page-csp',
  apply: 'build' as const,
  transformIndexHtml: {
    order: 'post' as const,
    handler: (html: string) => (html.includes('Content-Security-Policy') ? html : html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}" />`)),
  },
};

/**
 * The code index parses with tree-sitter grammars, which are WebAssembly files inside npm packages
 * that core depends on. Core is bundled into the main process, so the files are copied beside the
 * parse worker (`out/main/code-index-grammars/`), where `codeIndexWorker.ts` tells core to look.
 * A grammar package that is not installed is skipped; that language then uses the fallback parser.
 */
const codeIndexGrammars: Plugin = {
  name: 'flexcrew-code-index-grammars',
  generateBundle() {
    const grammars = Object.values(TREE_SITTER_LANGUAGES).map(language => language.grammar);
    for (const file of grammarFilesToShip(grammars, resolve('../../packages/core/package.json'))) {
      this.emitFile({ type: 'asset', fileName: `code-index-grammars/${file.name}`, source: readFileSync(file.path) });
    }
  },
};

export default defineConfig({
  main: {
    resolve: { alias: workspaceAliases },
    plugins: [
      externalizeDepsPlugin({
        exclude: ['@flexcrew/core', '@flexcrew/client'],
      }),
      codeIndexGrammars,
    ],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          comparisonWorker: resolve('src/main/datahub/comparisonWorker.ts'),
          voiceOnnxWorker: resolve('src/main/voice/voiceOnnxWorker.ts'),
          chatImportWorker: resolve('src/main/chatImport/chatImportWorker.ts'),
          codeIndexWorker: resolve('src/main/codeIndex/codeIndexWorker.ts'),
          // `flexcrew pilot` for terminals and AI agents, run by the app's own binary as Node from inside the asar.
          pilotCli: resolve('src/main/pilotCli/index.ts'),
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
          flexPilotBar: resolve('src/preload/flexPilotBar.ts'),
          capture: resolve('src/preload/capture.ts'),
          agentOverlay: resolve('src/preload/agentOverlay.ts'),
          popout: resolve('src/preload/popout.ts'),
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
          flexPilotBar: resolve('src/renderer/flexPilotBar.html'),
          popout: resolve('src/renderer/popout.html'),
        },
      },
    },
    plugins: [react(), contentSecurityPolicy],
  },
});
