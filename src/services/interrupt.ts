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
  return signal?.aborted === true;
}