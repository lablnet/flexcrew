import { AsyncLocalStorage } from 'node:async_hooks';
import { abortScopeRun, beginScopeRun, currentAgentScope, endScopeRun } from '../../agent/scope.js';

/**
 * The stop signal of the running turn. Inside an `AgentScope` each function acts on that scope's
 * own turn; outside any scope they use the single module-level controller (one agent per process).
 * A host that stops a chat from outside its turn uses `abortScopeRun(scope)` directly.
 */
const toolSignal = new AsyncLocalStorage<AbortSignal>();

export function withToolCancellation<T>(signal: AbortSignal, action: () => T): T {
  return toolSignal.run(signal, action);
}

export function currentToolSignal(): AbortSignal | undefined {
  return toolSignal.getStore() ?? currentAgentScope()?.runController?.signal ?? currentController?.signal;
}

let currentController: AbortController | null = null;

export function createRunSignal(): AbortSignal {
  const scope = currentAgentScope();
  if (scope) return beginScopeRun(scope);
  currentController?.abort();
  currentController = new AbortController();
  return currentController.signal;
}

export function abortRun(): void {
  const scope = currentAgentScope();
  if (scope) abortScopeRun(scope);
  else currentController?.abort();
}

export function clearRunSignal(): void {
  const scope = currentAgentScope();
  if (scope) endScopeRun(scope);
  else currentController = null;
}

export function isRunAborted(signal?: AbortSignal): boolean {
  if (signal?.aborted === true) return true;
  // Work with a stop signal of its own (a background specialist) outlives the turn that started
  // it: only that signal ends it, not a later turn of the chat being stopped.
  const own = toolSignal.getStore();
  if (own) return own.aborted;
  // A turn that owns a scoped controller is never "aborted" because some other chat was stopped.
  // A scope whose host still drives the process-wide controller falls back to it.
  const scoped = currentAgentScope()?.runController;
  return scoped ? scoped.signal.aborted : currentController?.signal.aborted === true;
}
