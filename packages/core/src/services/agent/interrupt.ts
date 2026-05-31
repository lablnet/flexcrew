import { AsyncLocalStorage } from 'node:async_hooks';

const toolSignal = new AsyncLocalStorage<AbortSignal>();

export function withToolCancellation<T>(signal: AbortSignal, action: () => T): T {
  return toolSignal.run(signal, action);
}

export function currentToolSignal(): AbortSignal | undefined {
  return toolSignal.getStore() ?? currentController?.signal;
}

let currentController: AbortController | null = null;

export function createRunSignal(): AbortSignal {
  currentController?.abort();
  currentController = new AbortController();
  return currentController.signal;
}

export function abortRun(): void {
  currentController?.abort();
}

export function clearRunSignal(): void {
  currentController = null;
}

export function isRunAborted(signal?: AbortSignal): boolean {
  return signal?.aborted === true || currentController?.signal.aborted === true;
}