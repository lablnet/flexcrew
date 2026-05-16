import { AsyncLocalStorage } from 'node:async_hooks';
import type { DataHubBrowserBridge } from '../../types/datahubBrowser.js';

const context = new AsyncLocalStorage<{
  sessionName: string;
  signal?: AbortSignal;
  bridge?: DataHubBrowserBridge;
}>();
let bridge: DataHubBrowserBridge | null = null;
/** Install or remove the host-owned browser adapter without coupling core to Electron. */
export function setDataHubBrowserBridge(next: DataHubBrowserBridge | null): void {
  bridge = next;
}
/** Return the currently installed host browser adapter, if one is available. */
export function getDataHubBrowserBridge(): DataHubBrowserBridge | null {
  return bridge;
}
/** Read the chat identity and cancellation signal scoped to the current async tool call. */
export function getDataHubBrowserContext() {
  return context.getStore();
}
/** Scope browser access to one chat across asynchronous tool execution and nested calls. */
export function withDataHubBrowserContext<T>(
  sessionName: string,
  signal: AbortSignal | undefined,
  operation: () => T,
  scopedBridge?: DataHubBrowserBridge
): T {
  return context.run({ sessionName, signal, bridge: scopedBridge }, operation);
}
