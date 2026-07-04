/**
 * Host-side voice services: they hold API keys, call providers and touch the filesystem, so they
 * run only in a trusted host process (Electron main today, a web server later) — never in a
 * renderer or browser. Kept out of `services/voice/index.ts`, which the renderer imports.
 *
 * Hosts supply settings and the offline ONNX worker through the ports in `ports.ts`.
 */
export * from './ports.js';
export * from './providerHttp.js';
export * from './speechToText.js';
export * from './textToSpeech.js';
export * from './openaiRealtime.js';
export * from './geminiLive.js';
export * from './callSummaryService.js';
export * from './localSpeech.js';
export * from './offlineModelStore.js';
export * from './offlineModelDownloader.js';
export * from './runTaskTool.js';
export * from './wavCodec.js';
export * from './execFileAsync.js';
