/**
 * Host-side voice services: they hold API keys, call providers and touch the filesystem, so they
 * run only in a trusted host process (Electron main today, a web server later) — never in a
 * renderer or browser. Kept out of `services/voice/index.ts`, which the renderer imports.
 *
 * Hosts supply settings and the offline ONNX worker through the ports in `ports.ts`.
 */
export * from './ports.js';
export * from './speechToText.js';
export * from './textToSpeech.js';
export * from './adapters/openai/realtime.js';
export * from './adapters/gemini/live.js';
export * from './callSummaryService.js';
export * from './adapters/local/localSpeech.js';
export * from './offline/offlineModelStore.js';
export * from './offline/offlineModelDownloader.js';
export * from './offline/wavCodec.js';
export * from './execFileAsync.js';
