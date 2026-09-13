/**
 * Tell Monaco where its web workers are. Without this the editor worker is looked up through a
 * relative URL that does not resolve in the packaged `file://` app ("Failed to load worker
 * script"), diffs fall back to the main thread, and the errors can take the whole window down.
 * Each worker is bundled by Vite (`?worker`) and picked by the label Monaco asks for.
 */
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import CssWorker from 'monaco-editor/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker?worker';
import JsonWorker from 'monaco-editor/language/json/json.worker?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker';
import { workerKindFor } from './monacoWorkerKind.js';

const WORKERS = { json: JsonWorker, css: CssWorker, html: HtmlWorker, ts: TsWorker, editor: EditorWorker } as const;

(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker: (_id: string, label: string) => new WORKERS[workerKindFor(label)](),
};
