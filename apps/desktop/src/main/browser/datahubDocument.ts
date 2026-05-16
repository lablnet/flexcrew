import type { WebContents } from 'electron';
import { domOperation } from './datahubDom.js';

/** Evaluate a fixed local script in an isolated world without waiting for slow resources. */
export async function evaluateBrowserDocument(contents: WebContents, code: string): Promise<any> {
  const debuggerApi = contents.debugger;
  if (!debuggerApi.isAttached()) debuggerApi.attach('1.3');
  const { frameTree } = await debuggerApi.sendCommand('Page.getFrameTree');
  const { executionContextId } = await debuggerApi.sendCommand('Page.createIsolatedWorld', {
    frameId: frameTree.frame.id,
    worldName: 'datahub-dom',
  });
  const response = await debuggerApi.sendCommand('Runtime.evaluate', {
    expression: code,
    contextId: executionContextId,
    awaitPromise: true,
    returnByValue: true,
  });
  if (response.exceptionDetails)
    throw new Error('Browser DOM inspection failed. Take a fresh snapshot after navigation.');
  return response.result?.value;
}

/** Execute a fixed DOM operation; remote pages cannot access Node or application IPC. */
export async function runBrowserDom(
  contents: WebContents,
  action: string,
  arg: unknown = {}
): Promise<any> {
  if (contents.isDestroyed()) throw new Error('Browser is closed.');
  if (!contents.getURL()) throw new Error('Navigate to an HTTP(S) page first.');
  const result = await evaluateBrowserDocument(contents, domOperation(action, arg));
  if (!result?.ok) throw new Error(result?.error || 'Browser operation failed.');
  return result.value;
}
