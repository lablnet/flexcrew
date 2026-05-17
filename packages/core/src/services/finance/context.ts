import { AsyncLocalStorage } from 'node:async_hooks';
import type { FinanceWorkspace } from '../../types/finance.js';

const bindings = new Map<string, FinanceWorkspace>();
const current = new AsyncLocalStorage<FinanceWorkspace>();

/** Bind an immutable turn snapshot, never a global currently-selected workspace. */
export function bindFinanceWorkspace(session: string, workspace: FinanceWorkspace): void {
  bindings.set(session, structuredClone(workspace));
}
export function clearFinanceWorkspace(session: string): void { bindings.delete(session); }
export function withFinanceContext<T>(session: string, action: () => T): T {
  const workspace = bindings.get(session);
  if (!workspace) throw new Error('Select a saved Finance workspace before asking a question.');
  return current.run(workspace, action);
}
export function financeContext(): FinanceWorkspace {
  const workspace = current.getStore();
  if (!workspace) throw new Error('Finance tools require an active Finance turn.');
  return workspace;
}
